import fs from 'fs/promises';
import path from 'path';
import { Matcher, MatcherError } from '../matcher/matcher';
import { costUsd, MistralAccessError } from '../matcher/mistral';
import { PaperlessSource } from '../matcher/paperlessSource';
import { guessRole } from '../matcher/rules';
import { MatchDocument, MatchRecord, Usage } from '../matcher/types';
import { contractService } from '../services/contractService';
import { Contract, DocumentRole } from '../types/contract';
import { buildCandidates } from './candidates';
import { FINDER_VERSION } from './extract';
import {
  Candidate, DocumentKind, Extraction, FinderRunRequest, FinderRunSummary, FinderState, Finding, FindingSignal,
} from './types';

export interface FinderOptions {
  dir: string;
  matcher: Pick<Matcher, 'list' | 'settle'>;
  source: Pick<PaperlessSource, 'getDocument' | 'reset'> | null;
  extract: ((doc: MatchDocument, model: string) => Promise<{ kind: DocumentKind; finding?: Finding; usage: Usage }>) | null;
  model: string;
  months: number; // default age limit for documents
  auto: boolean;
  intervalMinutes: number;
}

const MONTH = 30.44 * 24 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_FAILURES_IN_A_ROW = 5;

// Ids only. Provider names and titles must never end up in the log.
const log = (message: string) => console.log(`[finder] ${message}`);
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const now = () => new Date().toISOString();

const ROLES: Partial<Record<FindingSignal, DocumentRole>> = {
  contract: 'contract',
  'recurring-invoice': 'invoice',
  'price-change': 'price-change',
  termination: 'cancellation',
};

/** Finds contracts that are not in the app yet, in documents without a contract. */
export class Finder {
  private readonly extractions = new Map<number, Extraction>();
  private state: FinderState = { usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 }, decisions: {} };
  private loading?: Promise<void>;
  private writes: Promise<unknown> = Promise.resolve();
  private queue: Promise<unknown> = Promise.resolve();
  private running: { summary: FinderRunSummary; stop: boolean; finished: Promise<void> } | null = null;
  private starting = false;
  private timer?: NodeJS.Timeout;
  private startError?: string;

  constructor(private readonly options: FinderOptions) {}

  // ---- Storage ----

  private ready(): Promise<void> {
    this.loading ??= this.load().then(
      () => { this.startError = undefined; },
      (error) => {
        this.loading = undefined;
        this.startError = `Finder data folder: ${messageOf(error)}`;
        throw new MatcherError(503, 'Finder data folder is not usable');
      }
    );
    return this.loading;
  }

  private async load(): Promise<void> {
    const dir = path.join(this.options.dir, 'documents');
    await fs.mkdir(dir, { recursive: true });
    for (const file of await fs.readdir(dir)) {
      if (!/^\d+\.json$/.test(file)) continue;
      const extraction = JSON.parse(await fs.readFile(path.join(dir, file), 'utf8')) as Extraction;
      this.extractions.set(extraction.documentId, extraction);
    }
    try {
      this.state = JSON.parse(await fs.readFile(path.join(this.options.dir, 'state.json'), 'utf8'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  private write(file: string, data: unknown): Promise<void> {
    const target = path.join(this.options.dir, file);
    const json = JSON.stringify(data, null, 2);
    const run = this.writes.then(async () => {
      await fs.writeFile(`${target}.tmp`, json, { mode: 0o600 });
      await fs.rename(`${target}.tmp`, target);
    });
    this.writes = run.catch(() => undefined);
    return run;
  }

  private async save(extraction: Extraction): Promise<void> {
    await this.write(`documents/${extraction.documentId}.json`, extraction);
    this.extractions.set(extraction.documentId, extraction);
  }

  private async saveState(changes: Partial<FinderState>): Promise<void> {
    this.state = { ...this.state, ...changes };
    await this.write('state.json', this.state);
  }

  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Documents the matcher found no contract for. */
  private async withoutContract(contracts: Contract[]): Promise<Map<number, MatchRecord>> {
    const { matcher } = this.options;
    const [unrelated, open, accepted] = await Promise.all([
      matcher.list('unrelated'), matcher.list('open'), matcher.list('accepted'),
    ]);
    const linked = new Set(contracts.flatMap((contract) => (contract.documents ?? []).map((link) => link.documentId)));
    // Accepted ones only show up here if their link or contract was removed again.
    const records = [...unrelated, ...accepted, ...open.filter((record) => record.result?.kind === 'new-contract')];
    return new Map(records.filter((r) => !linked.has(r.documentId)).map((r) => [r.documentId, r]));
  }

  // ---- Runs ----

  async startup(): Promise<void> {
    if (!this.options.source || !this.options.extract) return;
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

  async start(request: FinderRunRequest): Promise<FinderRunSummary> {
    if (!this.options.source || !this.options.extract) throw new MatcherError(503, 'Finder is not configured');
    if (this.running || this.starting) throw new MatcherError(409, 'A run is already active');
    this.starting = true;
    try {
      await this.ready();
      const run = {
        ...request,
        model: request.model ?? this.options.model,
        months: request.months ?? this.months(),
      };
      await this.saveState({ activeRun: run });
      const summary: FinderRunSummary = { ...run, startedAt: now(), total: 0, done: 0, found: 0, failed: 0, costUsd: 0 };
      const current = { summary, stop: false, finished: Promise.resolve() };
      this.running = current;
      current.finished = this.execute(current).catch((error) => log(`run aborted: ${messageOf(error)}`));
      return { ...summary };
    } finally {
      this.starting = false;
    }
  }

  // Without a choice, use the same age limit as the last run.
  private months(): number {
    return this.state.lastRun?.months ?? this.options.months;
  }

  private select(run: FinderRunRequest, records: Map<number, MatchRecord>): MatchRecord[] {
    const oldest = Date.now() - (run.months ?? this.months()) * MONTH;
    return [...records.values()].filter((record) => {
      const extraction = this.extractions.get(record.documentId);
      if (run.scope === 'failed') return Boolean(extraction?.failure);
      if (run.scope === 'outdated') {
        return Boolean(extraction?.kind) && (extraction!.version !== FINDER_VERSION || extraction!.model !== run.model);
      }
      if (new Date(record.document.created).getTime() < oldest) return false;
      if (extraction?.failure) return extraction.failure.attempts < MAX_ATTEMPTS;
      return !extraction?.kind || extraction.contentHash !== record.contentHash;
    });
  }

  private async execute(current: { summary: FinderRunSummary; stop: boolean }): Promise<void> {
    const { summary } = current;
    try {
      this.options.source!.reset();
      const records = this.select(summary, await this.withoutContract(await contractService.getAllContracts()));
      summary.total = records.length;
      if (records.length > 0) log(`${summary.scope} run started: ${records.length} documents, ${summary.model}`);
      let failuresInARow = 0;
      for (const { documentId, contentHash } of records) {
        if (current.stop) break;
        try {
          const doc = await this.options.source!.getDocument(documentId);
          const { kind, finding, usage } = await this.options.extract!(doc, summary.model!);
          await this.addUsage(summary, usage);
          await this.save({ documentId, kind, finding, contentHash, version: FINDER_VERSION, model: summary.model, at: now() });
          if (finding) summary.found++;
          failuresInARow = 0;
        } catch (error) {
          if (error instanceof MistralAccessError) throw error;
          summary.failed++;
          const before = this.extractions.get(documentId) ?? { documentId };
          const attempts = (before.failure?.attempts ?? 0) + 1;
          await this.save({ ...before, failure: { message: messageOf(error), at: now(), attempts } });
          log(`doc ${documentId} → failed: ${messageOf(error)}`);
          if (++failuresInARow >= MAX_FAILURES_IN_A_ROW) {
            throw new Error(`Stopped after ${failuresInARow} failures in a row: ${messageOf(error)}`);
          }
        }
        summary.done++;
        if (summary.done % 100 === 0) log(`${summary.done} of ${summary.total}`);
      }
    } catch (error) {
      summary.error = messageOf(error);
    } finally {
      summary.finishedAt = now();
      try {
        await this.saveState({ lastRun: summary, activeRun: undefined });
      } finally {
        this.running = null;
      }
      if (summary.total > 0 || summary.error) {
        const cost = summary.costUsd === null ? 'cost unknown' : `$${summary.costUsd.toFixed(3)}`;
        log(
          `${summary.scope} run ended: ${summary.done} of ${summary.total} done, ${summary.found} with signs of a contract, ` +
          `${summary.failed} failed, ${cost}${summary.error ? ` (${summary.error})` : ''}`
        );
      }
    }
  }

  private async addUsage(summary: FinderRunSummary, usage: Usage): Promise<void> {
    const cost = costUsd(summary.model!, usage);
    summary.costUsd = cost === null || summary.costUsd === null ? null : summary.costUsd + cost;
    const total = this.state.usage;
    await this.saveState({
      usage: {
        inputTokens: total.inputTokens + usage.inputTokens,
        outputTokens: total.outputTokens + usage.outputTokens,
        costUsd: total.costUsd + (cost ?? 0),
      },
    });
  }

  // ---- Reading ----

  async status() {
    const configured = Boolean(this.options.source && this.options.extract);
    const usable = await this.ready().then(() => true, () => false);
    // The matcher shares the disk; if it cannot be read, say so instead of "nothing found".
    const contracts = await contractService.getAllContracts();
    const records = usable ? await this.withoutContract(contracts) : new Map<number, MatchRecord>();
    const current = [...this.extractions.values()].filter((extraction) => records.has(extraction.documentId));
    const failures = current.filter((extraction) => extraction.failure);
    const open = (usable ? await this.list('open') : []);
    return {
      configured,
      model: this.options.model,
      months: usable ? this.months() : this.options.months,
      error: this.startError ?? this.state.lastRun?.error ?? null,
      running: this.running ? { ...this.running.summary } : null,
      lastRun: this.state.lastRun ?? null,
      counts: {
        pending: this.select({ scope: 'new', model: this.options.model }, records).length,
        bankStatements: current.filter((extraction) => extraction.kind === 'bank-statement').length,
        open: open.length,
        active: open.filter((candidate) => candidate.activity === 'active').length,
        failed: failures.length,
      },
      usage: this.state.usage,
      failures: failures.map((extraction) => ({ documentId: extraction.documentId, ...extraction.failure! })),
    };
  }

  private async candidates(): Promise<Candidate[]> {
    await this.ready();
    const contracts = await contractService.getAllContracts();
    return buildCandidates(
      [...this.extractions.values()], await this.withoutContract(contracts), contracts, this.state.decisions
    );
  }

  async list(status: Candidate['status']): Promise<Candidate[]> {
    return (await this.candidates()).filter((candidate) => candidate.status === status);
  }

  private async find(id: string): Promise<Candidate> {
    const candidate = (await this.candidates()).find((entry) => entry.id === id);
    if (!candidate) throw new MatcherError(404, 'This entry no longer exists');
    return candidate;
  }

  // ---- Decisions ----

  // Only documents the user saw and picked are linked.
  private pick(candidate: Candidate, documentIds: number[]) {
    const wanted = new Set(documentIds);
    const picked = candidate.documents.filter((doc) => wanted.has(doc.documentId));
    if (picked.length !== wanted.size) throw new MatcherError(409, 'The documents of this entry have changed');
    return picked;
  }

  private async linkAll(contractId: string, documents: Candidate['documents']): Promise<Contract> {
    for (const doc of documents) {
      const role = ROLES[doc.signal] ?? guessRole({ title: doc.title, documentType: null });
      if (!(await contractService.linkDocument(contractId, doc.documentId, role, 'manual'))) {
        throw new MatcherError(409, 'The contract no longer exists');
      }
      await this.options.matcher.settle(doc.documentId, contractId);
    }
    return (await contractService.getContractById(contractId))!;
  }

  /** Create a draft contract from an entry and link the picked documents. */
  async createContract(
    id: string,
    input: { documentIds: number[]; name?: string; company?: string; category?: string }
  ): Promise<Contract> {
    return this.exclusive(async () => {
      const candidate = await this.find(id);
      const documents = this.pick(candidate, input.documentIds);
      const newest = documents[0];
      const amount = documents.find((doc) => doc.amount !== null);
      const subject = documents.find((doc) => doc.subject)?.subject;
      const { contract, created } = await contractService.createContract({
        contractId: `finder-${newest.documentId}`,
        name: input.name?.trim() || [candidate.provider, subject].filter(Boolean).join(' '),
        company: input.company?.trim() || candidate.provider,
        category: input.category as Contract['category'] | undefined,
        startDate: documents[documents.length - 1].created || undefined,
        amount: amount?.amount ?? undefined,
        currency: amount?.currency ?? undefined,
        frequency: candidate.frequency === 'unknown' ? undefined : candidate.frequency,
        reference: documents.find((doc) => doc.reference)?.reference ?? undefined,
        draft: true,
        needsMoreInfo: true,
      });
      if (!created) throw new MatcherError(409, 'A contract with this name and company already exists. Link the documents to it, or use another name.');
      log(`entry ${id} → new contract ${contract.id.slice(0, 8)}, ${documents.length} documents`);
      return this.linkAll(contract.id, documents);
    });
  }

  async linkToContract(id: string, contractId: string, documentIds: number[]): Promise<Contract> {
    return this.exclusive(async () => {
      const documents = this.pick(await this.find(id), documentIds);
      if (!(await contractService.getContractById(contractId))) throw new MatcherError(409, 'The contract no longer exists');
      log(`entry ${id} → contract ${contractId.slice(0, 8)}, ${documents.length} documents`);
      return this.linkAll(contractId, documents);
    });
  }

  async decide(id: string, status: 'dismissed' | 'ended' | 'open'): Promise<Candidate> {
    return this.exclusive(async () => {
      const candidate = await this.find(id);
      const { [id]: _previous, ...others } = this.state.decisions;
      await this.saveState({
        decisions: status === 'open' ? others : {
          ...others,
          [id]: {
            status, at: now(), provider: candidate.provider, lastSeen: candidate.lastSeen,
            documentIds: candidate.documents.map((doc) => doc.documentId),
          },
        },
      });
      return { ...candidate, status };
    });
  }
}
