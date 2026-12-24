import fs from 'fs/promises';
import path from 'path';
import { Finder } from '../finder/finder';
import { Language } from '../language';
import { Matcher, MatcherError } from '../matcher/matcher';
import { costUsd, MistralAccessError } from '../matcher/mistral';
import { PaperlessSource } from '../matcher/paperlessSource';
import { MatchDocument, Usage } from '../matcher/types';
import { contractService } from '../services/contractService';
import { Contract, Direction } from '../types/contract';
import { AssignmentAnswer, AssignmentItem, OVERVIEW_VERSION } from './ask';
import { DEFAULT_NEEDS, localizeNeeds, markKey } from './needs';
import { buildOverview, ContractDocument, contractDocuments } from './overview';
import { decisionKey, shortHash } from './proposals';
import { CellMark, DocumentFacts, Facts, Need, OverviewRunRequest, OverviewRunSummary, OverviewState, Person, Proposal } from './types';

export interface OverviewOptions {
  dir: string;
  language?: Language;
  matcher: Pick<Matcher, 'list' | 'getRecord' | 'accept'>;
  finder: Pick<Finder, 'list'>;
  source: Pick<PaperlessSource, 'getDocument' | 'reset'> | null;
  assign: ((items: AssignmentItem[], needs: Need[], model: string) => Promise<{ results: (AssignmentAnswer | null)[]; usage: Usage }>) | null;
  read: ((doc: MatchDocument, contract: Contract, model: string) =>
    Promise<{ facts: Facts; unverified: NonNullable<DocumentFacts['unverified']>; usage: Usage }>) | null;
  model: string;
  auto: boolean;
  intervalMinutes: number;
}

const MAX_ATTEMPTS = 5;
const MAX_FAILURES_IN_A_ROW = 5;
const ASSIGN_BATCH = 40;
// The newest documents per contract that are worth reading.
const PER_ROLE: Partial<Record<ContractDocument['role'], number>> = { contract: 3, 'price-change': 2, invoice: 1, cancellation: 1 };

// Ids only. Names, titles and quotes must never end up in the log.
const log = (message: string) => console.log(`[overview] ${message}`);
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const now = () => new Date().toISOString();
const factKey = (doc: Pick<ContractDocument, 'contractId' | 'documentId'>) => `${doc.contractId}|${doc.documentId}`;

/** Start page: what needs attention, what it costs, who is covered for what. */
export class Overview {
  private state: OverviewState = {
    marks: {}, dismissed: {}, assignments: {}, needsForMissing: {}, facts: {}, decisions: {},
    usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
  };
  private loading?: Promise<void>;
  private writes: Promise<unknown> = Promise.resolve();
  private queue: Promise<unknown> = Promise.resolve();
  private running: { summary: OverviewRunSummary; stop: boolean; finished: Promise<void> } | null = null;
  private starting = false;
  private timer?: NodeJS.Timeout;
  private startError?: string;

  constructor(private readonly options: OverviewOptions) {}

  // ---- Storage ----

  private get file() {
    return path.join(this.options.dir, 'state.json');
  }

  private ready(): Promise<void> {
    this.loading ??= (async () => {
      await fs.mkdir(this.options.dir, { recursive: true });
      try {
        this.state = { ...this.state, ...JSON.parse(await fs.readFile(this.file, 'utf8')) };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
    })().then(
      () => { this.startError = undefined; },
      (error) => {
        this.loading = undefined;
        this.startError = `Overview data folder: ${messageOf(error)}`;
        throw new MatcherError(503, 'Overview data folder is not usable');
      }
    );
    return this.loading;
  }

  // The state in memory only changes once it is on disk.
  private update(change: (state: OverviewState) => Partial<OverviewState>): Promise<void> {
    const run = this.writes.then(async () => {
      const next = { ...this.state, ...change(this.state) };
      await fs.writeFile(`${this.file}.tmp`, JSON.stringify(next, null, 1), { mode: 0o600 });
      await fs.rename(`${this.file}.tmp`, this.file);
      this.state = next;
    });
    this.writes = run.catch(() => undefined);
    return run;
  }

  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private get needs(): Need[] {
    return localizeNeeds(this.state.needs ?? DEFAULT_NEEDS, this.options.language ?? 'en');
  }

  private async collect() {
    await this.ready();
    const contracts = await contractService.getAllContracts();
    const [open, accepted, candidates] = await Promise.all([
      this.options.matcher.list('open'), this.options.matcher.list('accepted'), this.options.finder.list('open'),
    ]);
    return { contracts, documents: contractDocuments(contracts, open, accepted), candidates };
  }

  // ---- Runs ----

  async startup(): Promise<void> {
    if (!this.options.source || !this.options.read) return;
    try {
      await this.ready();
      if (this.state.activeRun) {
        log('resuming run after restart');
        await this.start(this.state.activeRun);
      }
    } catch (error) {
      log(`not started: ${messageOf(error)}`);
    }
    if (this.options.auto) {
      this.timer = setInterval(() => {
        // Without a first run by hand nothing happens: it costs money.
        if (this.running || this.starting || !this.state.lastRun) return;
        this.start({ scope: 'new' }).catch((error) => log(`automatic run not started: ${messageOf(error)}`));
      }, this.options.intervalMinutes * 60_000);
    }
  }

  async shutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.stop();
  }

  async stop(): Promise<void> {
    if (!this.running) return;
    this.running.stop = true;
    await this.running.finished;
  }

  async idle(): Promise<void> {
    await this.running?.finished;
  }

  async start(request: OverviewRunRequest): Promise<OverviewRunSummary> {
    if (!this.options.source || !this.options.read || !this.options.assign) throw new MatcherError(503, 'Overview analysis is not configured');
    if (this.running || this.starting) throw new MatcherError(409, 'A run is already active');
    this.starting = true;
    try {
      await this.ready();
      const run = { ...request, model: request.model ?? this.options.model };
      await this.update(() => ({ activeRun: run }));
      const summary: OverviewRunSummary = { ...run, startedAt: now(), total: 0, done: 0, failed: 0, costUsd: 0 };
      const current = { summary, stop: false, finished: Promise.resolve() };
      this.running = current;
      current.finished = this.execute(current).catch((error) => log(`run aborted: ${messageOf(error)}`));
      return { ...summary };
    } finally {
      this.starting = false;
    }
  }

  private select(run: OverviewRunRequest, contracts: Contract[], documents: Map<string, ContractDocument[]>): ContractDocument[] {
    const active = contracts.filter((contract) => contract.status === 'active');
    return active.flatMap((contract) => {
      const used: Partial<Record<ContractDocument['role'], number>> = {};
      return (documents.get(contract.id) ?? []).filter((doc) => {
        const position = (used[doc.role] = (used[doc.role] ?? 0) + 1);
        if (position > (PER_ROLE[doc.role] ?? 0)) return false;
        const known = this.state.facts[factKey(doc)];
        if (run.scope === 'failed') return Boolean(known?.failure);
        if (run.scope === 'outdated') return Boolean(known?.facts) && (known.version !== OVERVIEW_VERSION || known.model !== run.model);
        if (known?.failure) return known.failure.attempts < MAX_ATTEMPTS;
        return !known?.facts || known.contentHash !== doc.contentHash;
      });
    });
  }

  private async execute(current: { summary: OverviewRunSummary; stop: boolean }): Promise<void> {
    const { summary } = current;
    try {
      this.options.source!.reset();
      const { contracts, documents } = await this.collect();
      const selected = this.select(summary, contracts, documents);
      summary.total = selected.length;
      if (summary.scope !== 'failed') await this.assignAll(summary);
      if (selected.length > 0) log(`${summary.scope} run started: ${selected.length} documents, ${summary.model}`);
      const byId = new Map(contracts.map((contract) => [contract.id, contract]));
      let failuresInARow = 0;
      for (const entry of selected) {
        if (current.stop) break;
        const key = factKey(entry);
        const { contractId, documentId, role, contentHash } = entry;
        try {
          const doc = await this.options.source!.getDocument(documentId);
          const { facts, unverified, usage } = await this.options.read!(doc, byId.get(contractId)!, summary.model!);
          await this.addUsage(summary, usage);
          const read: DocumentFacts = {
            contractId, documentId, role, contentHash, facts, unverified,
            title: doc.title, created: doc.created.slice(0, 10), version: OVERVIEW_VERSION, model: summary.model,
          };
          await this.update((state) => ({ facts: { ...state.facts, [key]: read } }));
          failuresInARow = 0;
        } catch (error) {
          if (error instanceof MistralAccessError) throw error;
          summary.failed++;
          await this.update((state) => {
            const before = state.facts[key] ?? { contractId, documentId, role, title: entry.title, created: entry.created };
            const failure = { message: messageOf(error), at: now(), attempts: (before.failure?.attempts ?? 0) + 1 };
            return { facts: { ...state.facts, [key]: { ...before, failure } } };
          });
          log(`doc ${documentId} → failed: ${messageOf(error)}`);
          if (++failuresInARow >= MAX_FAILURES_IN_A_ROW) {
            throw new Error(`Stopped after ${failuresInARow} failures in a row: ${messageOf(error)}`);
          }
        }
        summary.done++;
        if (summary.done % 50 === 0) log(`${summary.done} of ${summary.total}`);
      }
    } catch (error) {
      summary.error = messageOf(error);
    } finally {
      summary.finishedAt = now();
      try {
        await this.update(() => ({ lastRun: summary, activeRun: undefined }));
      } finally {
        this.running = null;
      }
      if (summary.total > 0 || summary.error) {
        const cost = summary.costUsd === null ? 'cost unknown' : `$${summary.costUsd.toFixed(3)}`;
        log(`${summary.scope} run ended: ${summary.done} of ${summary.total} done, ${summary.failed} failed, ${cost}${summary.error ? ` (${summary.error})` : ''}`);
      }
    }
  }

  /** Suggest needs for contracts nobody confirmed yet, and for missing contracts. */
  private async assignAll(summary: OverviewRunSummary): Promise<void> {
    const { contracts, candidates } = await this.collect();
    // Always asked in English, so another language gives the same answers and asks nothing again.
    const needs = localizeNeeds(this.needs, 'en');
    const needsHash = JSON.stringify(needs.map(({ id, label, hint }) => [id, label, hint]));
    const basisOf = (item: AssignmentItem) => shortHash(`${needsHash}|${summary.model}|${item.name}|${item.company}|${item.category}`);
    const todo = contracts
      .filter((contract) => contract.status === 'active' && contract.needs === undefined)
      .map((contract) => ({ id: contract.id, item: { name: contract.name, company: contract.company, category: contract.category as string } }))
      .filter(({ id, item }) => {
        const known = this.state.assignments[id];
        return known?.basis !== basisOf(item) || known.version !== OVERVIEW_VERSION;
      });
    for (let i = 0; i < todo.length; i += ASSIGN_BATCH) {
      const batch = todo.slice(i, i + ASSIGN_BATCH);
      const { results, usage } = await this.options.assign!(batch.map((entry) => entry.item), needs, summary.model!);
      await this.addUsage(summary, usage);
      const found = Object.fromEntries(batch.flatMap(({ id, item }, index) =>
        results[index] ? [[id, { ...results[index]!, version: OVERVIEW_VERSION, basis: basisOf(item) }]] : []
      ));
      await this.update((state) => ({ assignments: { ...state.assignments, ...found } }));
    }
    const missing = candidates.filter((candidate) => !this.state.needsForMissing[candidate.id] || summary.scope === 'outdated');
    for (let i = 0; i < missing.length; i += ASSIGN_BATCH) {
      const batch = missing.slice(i, i + ASSIGN_BATCH);
      const items = batch.map((c) => ({ name: c.subjects.join(', ') || c.provider, company: c.provider, category: c.category as string }));
      const { results, usage } = await this.options.assign!(items, needs, summary.model!);
      await this.addUsage(summary, usage);
      const found = Object.fromEntries(batch.flatMap((c, index) => (results[index] ? [[c.id, results[index]!.needs]] : [])));
      await this.update((state) => ({ needsForMissing: { ...state.needsForMissing, ...found } }));
    }
  }

  private async addUsage(summary: OverviewRunSummary, usage: Usage): Promise<void> {
    const cost = costUsd(summary.model!, usage);
    summary.costUsd = cost === null || summary.costUsd === null ? null : summary.costUsd + cost;
    await this.update(({ usage: total }) => ({
      usage: {
        inputTokens: total.inputTokens + usage.inputTokens,
        outputTokens: total.outputTokens + usage.outputTokens,
        costUsd: total.costUsd + (cost ?? 0),
      },
    }));
  }

  // ---- Reading ----

  async get() {
    const { contracts, documents, candidates } = await this.collect();
    const result = buildOverview({ contracts, documents, candidates, needs: this.needs, state: this.state, today: now().slice(0, 10) });
    const failures = Object.values(this.state.facts).filter((entry) => entry.failure);
    return {
      ...result,
      analysis: {
        configured: Boolean(this.options.source && this.options.read && this.options.assign),
        model: this.options.model,
        error: this.startError ?? this.state.lastRun?.error ?? null,
        running: this.running ? { ...this.running.summary } : null,
        lastRun: this.state.lastRun ?? null,
        pending: this.select({ scope: 'new', model: this.options.model }, contracts, documents).length,
        usage: this.state.usage,
        failures: failures.map(({ documentId, contractId, failure }) => ({ documentId, contractId, ...failure! })),
      },
    };
  }

  // ---- Decisions ----

  private async findProposal(id: string): Promise<Proposal> {
    const proposal = (await this.get()).proposals.find((entry) => entry.id === id);
    if (!proposal) throw new MatcherError(404, 'This suggestion no longer exists');
    return proposal;
  }

  private decide({ contractId, documentId, kind }: Proposal, status: 'accepted' | 'rejected') {
    const key = decisionKey(contractId, documentId, kind);
    return this.update((state) => ({ decisions: { ...state.decisions, [key]: { status, at: now() } } }));
  }

  /** Apply a suggestion, optionally corrected, and link its document. */
  async accept(id: string, corrected?: Partial<Contract>): Promise<Contract> {
    return this.exclusive(async () => {
      const proposal = await this.findProposal(id);
      const { contractId, documentId, kind } = proposal;
      const wrong = Object.keys(corrected ?? {}).filter((field) => !Object.keys(proposal.proposed).includes(field) && !(kind === 'ended' && field === 'endDate'));
      if (wrong.length > 0) throw new MatcherError(400, `Not part of this suggestion: ${wrong.join(', ')}`);
      if (!proposal.linkConfirmed) {
        const record = await this.options.matcher.getRecord(documentId);
        if (record.status === 'open' && record.suggestionId) await this.options.matcher.accept(record.suggestionId, { contractId });
      }
      const contract = await contractService.updateContract(contractId, { ...proposal.proposed, ...corrected });
      if (!contract) throw new MatcherError(409, 'The contract no longer exists');
      await this.decide(proposal, 'accepted');
      log(`${kind} for contract ${contractId.slice(0, 8)} accepted, doc ${documentId}`);
      return contract;
    });
  }

  async reject(id: string): Promise<void> {
    return this.exclusive(async () => this.decide(await this.findProposal(id), 'rejected'));
  }

  /** Confirm what contracts cover and whether they cost or bring money. */
  async classify(
    items: { contractId: string; needs: string[]; coveredPersons?: string[]; direction?: Direction }[]
  ): Promise<{ saved: string[]; missing: string[] }> {
    await this.ready();
    const known = new Set(this.needs.map((need) => need.id));
    const unknown = items.flatMap((item) => item.needs).filter((id) => !known.has(id));
    if (unknown.length > 0) throw new MatcherError(400, `Unknown need: ${[...new Set(unknown)].join(', ')}`);
    const saved: string[] = [];
    const missing: string[] = [];
    for (const { contractId, ...changes } of items) {
      const done = await contractService.classify(contractId, {
        needs: [...new Set(changes.needs)],
        ...(changes.coveredPersons && { coveredPersons: changes.coveredPersons }),
        ...(changes.direction && { direction: changes.direction }),
      });
      (done ? saved : missing).push(contractId);
    }
    return { saved, missing };
  }

  async mark(needId: string, person: string | null, mark: CellMark | null): Promise<void> {
    await this.ready();
    const need = this.needs.find((entry) => entry.id === needId);
    if (!need) throw new MatcherError(404, 'Unknown need');
    if ((need.scope === 'household') !== (person === null)) throw new MatcherError(400, 'Person does not fit this need');
    const key = markKey(needId, person);
    await this.update(({ marks: { [key]: _previous, ...others } }) => ({ marks: mark ? { ...others, [key]: mark } : others }));
  }

  async dismiss(id: string, dismissed: boolean): Promise<void> {
    await this.ready();
    await this.update(({ dismissed: { [id]: _previous, ...others } }) => ({ dismissed: dismissed ? { ...others, [id]: now() } : others }));
  }

  async configure(settings: { needs?: Need[] | null; people?: Person[] }): Promise<void> {
    await this.ready();
    await this.update(() => ({
      ...(settings.needs !== undefined && { needs: settings.needs ?? undefined }),
      ...(settings.people && { people: settings.people }),
    }));
  }
}
