import { createHash, randomUUID } from 'crypto';
import { contractService } from '../services/contractService';
import { Contract, DocumentRole } from '../types/contract';
import { contractTag } from './evaluate';
import { MATCHER_VERSION } from './match';
import { costUsd, MistralAccessError } from './mistral';
import { ListedDocument, PaperlessSource } from './paperlessSource';
import { guessRole } from './rules';
import { MatchStore } from './store';
import { MatchDocument, MatchRecord, MatchResult, RunRequest, RunSummary, Usage } from './types';

/** An expected refusal; `status` is the HTTP status for it. */
export class MatcherError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export interface MatcherOptions {
  store: MatchStore;
  source: Pick<PaperlessSource, 'listDocuments' | 'listTags' | 'getDocument' | 'reset'> | null;
  match: ((doc: MatchDocument, contracts: Contract[], model: string) => Promise<{ result: MatchResult; usage: Usage }>) | null;
  model: string;
  auto: boolean;
  intervalMinutes: number;
  requiredTag?: string; // only documents with this Paperless tag, e.g. "ai-processed"
}

const MAX_ATTEMPTS = 5; // per document, for automatic runs
const MAX_FAILURES_IN_A_ROW = 5;
const HISTORY_LIMIT = 50;

// Ids only. Titles, names and text must never end up in the log.
const log = (message: string) => console.log(`[matcher] ${message}`);
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const now = () => new Date().toISOString();

/** Does the document mention the contract's company? Cheap, no AI involved. */
function mentionsCompany(record: MatchRecord, contract: Contract): boolean {
  const text = `${record.document.title} ${record.document.correspondent ?? ''}`.toLowerCase();
  const words = (contract.company ?? '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 4);
  return words.some((word) => text.includes(word));
}

export class Matcher {
  private running: { summary: RunSummary; stop: boolean; finished: Promise<void> } | null = null;
  private starting = false;
  private timer?: NodeJS.Timeout;
  private startError?: string;
  // Decisions and new results are applied one after the other.
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: MatcherOptions) {}

  private get store() {
    return this.options.store;
  }

  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async ready(): Promise<void> {
    try {
      await this.store.load();
      this.startError = undefined;
    } catch (error) {
      this.startError = `Matcher data folder: ${messageOf(error)}`;
      throw new MatcherError(503, 'Matcher data folder is not usable');
    }
  }

  // ---- Lifecycle ----

  async startup(): Promise<void> {
    if (!this.options.source || !this.options.match) return;
    try {
      await this.ready();
      if (this.options.auto && !this.store.state.autoSince) await this.store.saveState({ autoSince: now() });
      const unfinished = this.store.state.activeRun;
      if (unfinished) {
        log(`resuming ${unfinished.scope} run after restart`);
        await this.start(unfinished);
      }
    } catch (error) {
      this.startError ??= messageOf(error);
      log(`not started: ${messageOf(error)}`);
    }
    if (this.options.auto) {
      const tick = async () => {
        if (this.running || this.starting) return;
        await this.start({ scope: 'new' }).catch((error) => log(`automatic run not started: ${messageOf(error)}`));
      };
      await tick();
      this.timer = setInterval(() => void tick(), this.options.intervalMinutes * 60_000);
    }
  }

  async shutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.stop();
  }

  async status() {
    const configured = Boolean(this.options.source && this.options.match);
    await this.ready().catch(() => undefined);
    const records = this.store.all();
    const count = (status: string) => records.filter((record) => record.status === status).length;
    const failures = records.filter((record) => record.failure);
    return {
      configured,
      automatic: configured && this.options.auto,
      intervalMinutes: this.options.intervalMinutes,
      model: this.options.model,
      error: this.startError ?? this.store.state.lastRun?.error ?? null,
      running: this.running ? { ...this.running.summary } : null,
      lastRun: this.store.state.lastRun ?? null,
      counts: {
        open: count('open'),
        flagged: records.filter((record) => record.status === 'open' && record.result?.check).length,
        accepted: count('accepted'),
        rejected: count('rejected'),
        unrelated: count('unrelated'),
        failed: failures.length,
      },
      usage: this.store.state.usage,
      failures: failures.map((record) => ({ documentId: record.documentId, ...record.failure! })),
    };
  }

  // ---- Runs ----

  /** Start a run in the background. Resolves once it is running. */
  async start(request: RunRequest): Promise<RunSummary> {
    const { source, match } = this.options;
    if (!source || !match) throw new MatcherError(503, 'Matcher is not configured');
    if (this.running || this.starting) throw new MatcherError(409, 'A run is already active');
    this.starting = true;
    try {
      await this.ready();
      const resumable = request.scope === 'backlog' || request.scope === 'outdated';
      // Fix the model, so a resumed run does not switch to another one.
      const run: RunRequest = { ...request, model: request.model ?? this.options.model };
      if (resumable) await this.store.saveState({ activeRun: run });
      const summary: RunSummary = {
        ...run, startedAt: now(), total: 0, done: 0, link: 0, newContract: 0, unrelated: 0, check: 0, failed: 0, costUsd: 0,
      };
      const current = { summary, stop: false, finished: Promise.resolve() };
      this.running = current;
      current.finished = this.execute(current, resumable).catch((error) => log(`run aborted: ${messageOf(error)}`));
      return { ...summary };
    } finally {
      this.starting = false;
    }
  }

  async stop(): Promise<void> {
    if (!this.running) return;
    this.running.stop = true;
    await this.running.finished;
  }

  /** Resolves when no run is active. */
  async idle(): Promise<void> {
    await this.running?.finished;
  }

  private async execute(current: { summary: RunSummary; stop: boolean }, resumable: boolean): Promise<void> {
    const { summary } = current;
    let interrupted = false;
    try {
      this.options.source!.reset();
      const ids = await this.select(summary);
      summary.total = ids.length;
      if (ids.length > 0) log(`${summary.scope} run started: ${ids.length} documents, ${summary.model}`);

      let failuresInARow = 0;
      for (const { id, modified } of ids) {
        if (current.stop) {
          interrupted = true;
          break;
        }
        try {
          await this.processDocument(id, modified, summary);
          failuresInARow = 0;
        } catch (error) {
          if (error instanceof MistralAccessError) throw error;
          summary.failed++;
          await this.recordFailure(id, messageOf(error));
          log(`doc ${id} → failed: ${messageOf(error)}`);
          if (++failuresInARow >= MAX_FAILURES_IN_A_ROW) {
            throw new Error(`Stopped after ${failuresInARow} failures in a row: ${messageOf(error)}`);
          }
        }
        summary.done++;
      }
    } catch (error) {
      summary.error = messageOf(error);
    } finally {
      summary.finishedAt = now();
      try {
        // A stopped or failed backlog is started again by hand, not on restart.
        await this.store.saveState({ lastRun: summary, ...(resumable && { activeRun: undefined }) });
      } finally {
        this.running = null;
      }
      if (summary.total > 0 || summary.error) {
        const cost = summary.costUsd === null ? 'cost unknown' : `$${summary.costUsd.toFixed(3)}`;
        log(
          `${summary.scope} run ${summary.error ? 'failed' : interrupted ? 'stopped' : 'done'}: ` +
          `${summary.link} link, ${summary.newContract} new, ${summary.unrelated} unrelated, ` +
          `${summary.check} to check, ${summary.failed} failed, ${cost}${summary.error ? ` (${summary.error})` : ''}`
        );
      }
    }
  }

  private async loadContracts(): Promise<Contract[]> {
    const contracts = await contractService.getAllContracts();
    // An empty list usually means a read error, and would make everything "unrelated".
    if (contracts.length === 0) throw new Error('No contracts found');
    return contracts;
  }

  private async select(run: RunRequest): Promise<{ id: number; modified?: string }[]> {
    if (run.scope === 'document') return [{ id: run.documentId! }];

    const [contracts, listed] = await Promise.all([this.loadContracts(), this.options.source!.listDocuments()]);
    const linkedTo = new Map<number, string[]>();
    for (const contract of contracts) {
      for (const link of contract.documents ?? []) {
        linkedTo.set(link.documentId, [...(linkedTo.get(link.documentId) ?? []), contract.id]);
      }
    }
    let requiredTagId: number | undefined;
    if (this.options.requiredTag) {
      const tags = await this.options.source!.listTags();
      requiredTagId = tags.find((tag) => tag.name.toLowerCase() === this.options.requiredTag!.toLowerCase())?.id;
      if (requiredTagId === undefined) throw new Error('The tag in MATCHER_REQUIRED_TAG does not exist in Paperless');
    }
    const isReady = (doc: ListedDocument) => requiredTagId === undefined || doc.tags.includes(requiredTagId);
    const contractIds = new Set(contracts.map((contract) => contract.id));
    const autoSince = this.store.state.autoSince;

    return listed.filter((doc) => {
      const record = this.store.get(doc.id);
      const result = record?.result;
      switch (run.scope) {
        case 'backlog':
          return isReady(doc) && !result && !linkedTo.has(doc.id);
        case 'failed':
          return Boolean(record?.failure);
        case 'outdated':
          return Boolean(result) && (record!.model !== run.model || record!.matcherVersion !== MATCHER_VERSION);
        case 'contract':
          return (
            result?.contractId === run.contractId ||
            result?.alternativeContractId === run.contractId ||
            Boolean(linkedTo.get(doc.id)?.includes(run.contractId!))
          );
        default: // new
          if (record?.failure) return record.failure.attempts < MAX_ATTEMPTS;
          if (!result) {
            const isNew = autoSince !== undefined && new Date(doc.added) >= new Date(autoSince);
            return isNew && isReady(doc) && !linkedTo.has(doc.id);
          }
          if (record!.modified !== doc.modified) return true;
          if (record!.status === 'open' && result.contractId && !contractIds.has(result.contractId)) return true;
          return (
            record!.status === 'unrelated' &&
            contracts.some((contract) => contract.createdAt > record!.matchedAt! && mentionsCompany(record!, contract))
          );
      }
    });
  }

  private async processDocument(id: number, modified: string | undefined, summary: RunSummary): Promise<void> {
    const before = this.store.get(id);
    const doc = await this.options.source!.getDocument(id);
    const contentHash = createHash('sha256').update(doc.content).digest('hex');
    const { content: _content, id: _id, ...document } = doc;
    const contracts = await this.loadContracts();

    // Modified in Paperless, but the text is the same (e.g. a new tag): no AI needed.
    if (summary.scope === 'new' && before?.result && !before.failure && before.contentHash === contentHash) {
      const contractGone =
        before.status === 'open' && before.result.contractId && !contracts.some((c) => c.id === before.result!.contractId);
      if (before.modified !== modified && !contractGone) {
        await this.exclusive(() => this.store.save({ ...this.store.get(id)!, document, modified }));
        return;
      }
    }

    const rejected = new Set(before?.rejectedContractIds ?? []);
    const candidates = contracts.filter((contract) => !rejected.has(contract.id));
    if (candidates.length === 0) throw new Error('No contracts left to match');
    const { result: raw, usage } = await this.options.match!(doc, candidates, summary.model!);
    await this.addUsage(summary, usage);

    await this.exclusive(async () => {
      const latest = this.store.get(id);
      // Someone decided while the AI was thinking: their decision wins.
      if (latest?.suggestionId !== before?.suggestionId || latest?.status !== before?.status) {
        log(`doc ${id} → skipped, decided meanwhile`);
        return;
      }
      const current = await contractService.getAllContracts();
      const linked = current.filter((c) => c.documents?.some((link) => link.documentId === id)).map((c) => c.id);
      const agrees = raw.kind === 'link' && linked.includes(raw.contractId!);

      let result = raw;
      let status: MatchRecord['status'];
      if (linked.length > 0) {
        // Confirmed links are never changed here. A different result is shown for review.
        if (!agrees) result = { ...raw, check: 'differs-from-link' };
        status = agrees ? 'accepted' : 'open';
      } else if (raw.kind === 'unrelated') {
        status = 'unrelated';
      } else if (raw.kind === 'new-contract' && latest?.rejectedNewContract) {
        status = 'rejected';
      } else {
        status = 'open';
      }

      const at = now();
      const { failure: _failure, proposedFields: _proposed, ...kept } = latest ?? ({} as Partial<MatchRecord>);
      await this.store.save({
        ...kept,
        documentId: id,
        document,
        suggestionId: randomUUID(),
        status,
        result,
        ...(result.kind === 'new-contract' && {
          proposedFields: { name: document.title, ...(document.correspondent && { company: document.correspondent }) },
        }),
        model: summary.model,
        matcherVersion: MATCHER_VERSION,
        matchedAt: at,
        modified: modified ?? latest?.modified,
        contentHash,
        rejectedContractIds: latest?.rejectedContractIds ?? [],
        history: [
          ...(latest?.history ?? []),
          { at, event: 'matched' as const, kind: result.kind, contractId: result.contractId, model: summary.model, reason: result.reason },
        ].slice(-HISTORY_LIMIT),
      });

      if (result.kind === 'link') summary.link++;
      else if (result.kind === 'new-contract') summary.newContract++;
      else summary.unrelated++;
      if (result.check) summary.check++;
      const target = result.contractId ? ` contract ${result.contractId.slice(0, 8)}` : '';
      log(`doc ${id} → ${result.kind}${target} (${result.check ?? (result.source === 'rule' ? 'number + AI agree' : 'AI')})`);
    });
  }

  private async addUsage(summary: RunSummary, usage: Usage): Promise<void> {
    const cost = costUsd(summary.model!, usage);
    summary.costUsd = cost === null || summary.costUsd === null ? null : summary.costUsd + cost;
    const total = this.store.state.usage;
    await this.store.saveState({
      usage: {
        inputTokens: total.inputTokens + usage.inputTokens,
        outputTokens: total.outputTokens + usage.outputTokens,
        costUsd: total.costUsd + (cost ?? 0),
      },
    });
  }

  private recordFailure(id: number, message: string): Promise<void> {
    return this.exclusive(async () => {
      const record: MatchRecord = this.store.get(id) ?? {
        documentId: id,
        document: { title: `Document ${id}`, created: '', correspondent: null, documentType: null },
        rejectedContractIds: [],
        history: [],
      };
      const attempts = (record.failure?.attempts ?? 0) + 1;
      await this.store.save({ ...record, failure: { message, at: now(), attempts } });
    });
  }

  // ---- Decisions ----

  async list(status: NonNullable<MatchRecord['status']>): Promise<MatchRecord[]> {
    await this.ready();
    return this.store
      .all()
      .filter((record) => record.status === status && record.result)
      .sort((a, b) => b.matchedAt!.localeCompare(a.matchedAt!) || b.documentId - a.documentId);
  }

  async getRecord(documentId: number): Promise<MatchRecord> {
    await this.ready();
    const record = this.store.get(documentId);
    if (!record) throw new MatcherError(404, 'This document has not been processed');
    return record;
  }

  private find(suggestionId: string, expected: 'open' | 'rejected'): MatchRecord & { result: MatchResult } {
    const record = this.store.findBySuggestion(suggestionId);
    if (!record?.result) throw new MatcherError(404, 'Suggestion not found, it may have been replaced by a newer one');
    if (record.status !== expected) throw new MatcherError(409, `Suggestion is ${record.status}`);
    return record as MatchRecord & { result: MatchResult };
  }

  private decide(
    record: MatchRecord,
    event: 'accepted' | 'rejected' | 'reopened',
    changes: Partial<MatchRecord>,
    contractId = record.result?.contractId
  ): Promise<void> {
    const entry = { at: now(), event, kind: record.result?.kind, contractId };
    return this.store.save({ ...record, ...changes, history: [...record.history, entry].slice(-HISTORY_LIMIT) });
  }

  async accept(
    suggestionId: string,
    options: { contractId?: string; role?: DocumentRole; fields?: string[] } = {}
  ): Promise<{ record: MatchRecord; contract: Contract | null }> {
    await this.ready();
    return this.exclusive(async () => {
      const record = this.find(suggestionId, 'open');
      const { result, documentId } = record;
      if (result.kind === 'unrelated' && !options.contractId) {
        await this.decide(record, 'accepted', { status: 'accepted' });
        return { record: this.store.get(documentId)!, contract: null };
      }

      const proposed = (record.proposedFields ?? {}) as Record<string, unknown>;
      const unknown = (options.fields ?? []).filter((field) => !Object.keys(proposed).includes(field));
      if (unknown.length > 0) throw new MatcherError(400, `Not a proposed field: ${unknown.join(', ')}`);
      const pick = (fields: string[]) => Object.fromEntries(fields.map((field) => [field, proposed[field]]));

      let contractId = options.contractId ?? result.contractId;
      if (contractId) {
        if (!(await contractService.getContractById(contractId))) {
          throw new MatcherError(409, 'The contract no longer exists');
        }
        if (options.fields?.length) await contractService.updateContract(contractId, pick(options.fields));
      } else {
        const fields = pick(options.fields ?? Object.keys(proposed)) as Partial<Contract>;
        const created = await contractService.createContract({
          ...fields,
          name: fields.name || record.document.title,
          contractId: `paperless-${documentId}`,
          draft: true,
          needsMoreInfo: true,
        });
        if (!created.created) throw new MatcherError(409, 'A contract with this name or id already exists');
        contractId = created.contract.id;
      }

      const role = options.role ?? result.role ?? guessRole(record.document);
      const source = contractId === result.contractId ? result.source : 'manual';
      if (!(await contractService.linkDocument(contractId, documentId, role, source))) {
        throw new MatcherError(409, 'The contract no longer exists');
      }
      await this.decide(record, 'accepted', { status: 'accepted' }, contractId);
      return { record: this.store.get(documentId)!, contract: await contractService.getContractById(contractId) };
    });
  }

  /** Accept several links as they are. Everything that needs a closer look is skipped. */
  async acceptMany(ids: string[]): Promise<{ accepted: string[]; skipped: { id: string; reason: string }[] }> {
    await this.ready();
    const accepted: string[] = [];
    const skipped: { id: string; reason: string }[] = [];
    for (const id of new Set(ids)) {
      try {
        const result = this.find(id, 'open').result;
        if (result.check) throw new MatcherError(409, 'Needs to be checked individually');
        if (result.kind !== 'link') throw new MatcherError(409, 'Only links can be accepted together');
        await this.accept(id);
        accepted.push(id);
      } catch (error) {
        if (!(error instanceof MatcherError)) throw error;
        skipped.push({ id, reason: error.message });
      }
    }
    return { accepted, skipped };
  }

  async reject(suggestionId: string): Promise<MatchRecord> {
    await this.ready();
    return this.exclusive(async () => {
      const record = this.find(suggestionId, 'open');
      const { kind, contractId } = record.result;
      await this.decide(record, 'rejected', {
        status: 'rejected',
        ...(contractId && { rejectedContractIds: [...new Set([...record.rejectedContractIds, contractId])] }),
        ...(kind === 'new-contract' && { rejectedNewContract: true }),
      });
      return this.store.get(record.documentId)!;
    });
  }

  async reopen(suggestionId: string): Promise<MatchRecord> {
    await this.ready();
    return this.exclusive(async () => {
      const record = this.find(suggestionId, 'rejected');
      await this.decide(record, 'reopened', {
        status: 'open',
        rejectedContractIds: record.rejectedContractIds.filter((id) => id !== record.result.contractId),
        rejectedNewContract: false,
      });
      return this.store.get(record.documentId)!;
    });
  }

  /** The document got its contract somewhere else, e.g. in the contract finder. */
  async settle(documentId: number, contractId: string): Promise<void> {
    await this.ready();
    await this.exclusive(async () => {
      const record = this.store.get(documentId);
      if (record?.result && record.status !== 'accepted') {
        await this.decide(record, 'accepted', { status: 'accepted' }, contractId);
      }
    });
  }

  // ---- Contract tags ----

  /** Turn the contract tags in Paperless into stored links. No AI involved. */
  async importTags(dryRun: boolean) {
    const { source } = this.options;
    if (!source) throw new MatcherError(503, 'Paperless is not configured');
    source.reset();
    const [contracts, tags, documents] = await Promise.all([
      contractService.getAllContracts(),
      source.listTags(),
      source.listDocuments(),
    ]);
    const perContract: { contractId: string; name: string; tag: string; newLinks: number }[] = [];
    let links = 0;
    for (const contract of contracts) {
      const tag = tags.find((entry) => entry.name.toLowerCase() === contractTag(contract));
      if (!tag) continue;
      const linked = new Set((contract.documents ?? []).map((link) => link.documentId));
      const missing = documents.filter((doc) => doc.tags.includes(tag.id) && !linked.has(doc.id));
      if (missing.length === 0) continue;
      if (!dryRun) {
        for (const doc of missing) await contractService.linkDocument(contract.id, doc.id, guessRole(doc), 'manual');
      }
      perContract.push({ contractId: contract.id, name: contract.name, tag: tag.name, newLinks: missing.length });
      links += missing.length;
    }
    if (!dryRun) log(`tag import: ${links} links on ${perContract.length} contracts`);
    return { dryRun, links, contracts: perContract };
  }
}
