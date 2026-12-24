import { ApiError } from './api';
import { demoBacklog, demoFailed, demoLinks, demoSuggestions, upsertDemoLink } from './demoDocuments';
import type { HistoryEntry, MatcherStatus, MatchRecord, RunRequest, RunSummary, TagImport } from './matcherService';
import type { Suggestion } from './reviewService';

// A pretend matcher for demo mode. Nothing leaves the browser.
const MODEL = 'demo-model';
const STEP_MS = 700;
const COST_PER_DOCUMENT = 0.001;
const FAILURE = { message: 'Mistral API error: 429', at: '2026-12-16T05:01:00.000Z', attempts: 2 };

const events: Record<number, HistoryEntry[]> = {};
let running: RunSummary | null = null;
let timer: ReturnType<typeof setInterval> | undefined;
let results = 0;
const usage = { inputTokens: 24000, outputTokens: 1300, costUsd: 0.012 };
let lastRun: RunSummary | null = {
  scope: 'new',
  model: MODEL,
  startedAt: '2026-12-16T05:00:00.000Z',
  finishedAt: '2026-12-16T05:01:00.000Z',
  total: 12,
  done: 12,
  link: 9,
  newContract: 1,
  unrelated: 1,
  check: 3,
  failed: 1,
  costUsd: 0.012,
};

const matchedEntry = (s: Suggestion): HistoryEntry => ({
  at: s.createdAt,
  event: 'matched',
  kind: s.kind,
  contractId: s.contractId,
  model: MODEL,
  reason: s.reason,
});

const historyOf = (s: Suggestion) => (events[s.documentId] ??= [matchedEntry(s)]);

export const recordDemoEvent = (s: Suggestion, event: 'accepted' | 'rejected' | 'reopened', contractId = s.contractId) => {
  historyOf(s).push({ at: new Date().toISOString(), event, kind: s.kind, contractId });
};

const finish = () => {
  clearInterval(timer);
  if (running) lastRun = { ...running, finishedAt: new Date().toISOString() };
  running = null;
};

/** The next result for a document replaces the one before, under a new id. */
const store = (next: Suggestion) => {
  const old = demoSuggestions.findIndex((s) => s.documentId === next.documentId);
  if (old >= 0) {
    historyOf(demoSuggestions[old]);
    demoSuggestions.splice(old, 1);
  }
  const result = { ...next, id: `demo-r${++results}`, createdAt: new Date().toISOString() };
  (events[next.documentId] ??= []).push(matchedEntry(result));
  demoSuggestions.unshift(result);
};

const removeFrom = (list: Suggestion[], documentId: number) => {
  const index = list.findIndex((s) => s.documentId === documentId);
  if (index >= 0) list.splice(index, 1);
};

const select = ({ scope, documentId, contractId }: RunRequest): Suggestion[] => {
  switch (scope) {
    case 'backlog':
      return [...demoBacklog];
    case 'failed':
      return [...demoFailed];
    case 'document':
      return [...demoSuggestions, ...demoBacklog, ...demoFailed].filter((s) => s.documentId === documentId);
    case 'contract':
      return demoSuggestions.filter((s) => s.contractId === contractId || s.alternativeContractId === contractId);
    default:
      return [];
  }
};

export const demoMatcher = {
  status(): MatcherStatus {
    const count = (status: Suggestion['status']) => demoSuggestions.filter((s) => s.status === status).length;
    return {
      configured: true,
      automatic: true,
      intervalMinutes: 60,
      model: MODEL,
      error: null,
      running: running && { ...running },
      lastRun,
      counts: {
        open: count('open'),
        flagged: demoSuggestions.filter((s) => s.status === 'open' && s.check).length,
        accepted: count('accepted'),
        rejected: count('rejected'),
        unrelated: count('unrelated'),
        failed: demoFailed.length,
      },
      usage: { ...usage },
      failures: demoFailed.map((s) => ({ documentId: s.documentId, ...FAILURE })),
    };
  },

  start(request: RunRequest): void {
    if (running) throw new ApiError(409, 'A run is already active');
    const todo = select(request);
    const run: RunSummary = {
      ...request,
      model: MODEL,
      startedAt: new Date().toISOString(),
      total: todo.length,
      done: 0,
      link: 0,
      newContract: 0,
      unrelated: 0,
      check: 0,
      failed: 0,
      costUsd: 0,
    };
    running = run;
    timer = setInterval(() => {
      const next = todo[run.done];
      if (!next) return finish();
      // Like the server: what somebody decided stays decided.
      const current = demoSuggestions.find((s) => s.documentId === next.documentId);
      if (!current || current.status === 'open' || current.status === 'unrelated') store(next);
      removeFrom(demoBacklog, next.documentId);
      removeFrom(demoFailed, next.documentId);
      if (next.kind === 'link') run.link++;
      else if (next.kind === 'new-contract') run.newContract++;
      else run.unrelated++;
      if (next.check) run.check++;
      run.costUsd = (run.costUsd ?? 0) + COST_PER_DOCUMENT;
      usage.costUsd += COST_PER_DOCUMENT;
      run.done++;
      if (run.done === todo.length) finish();
    }, STEP_MS);
  },

  stop: finish,

  importTags(dryRun: boolean): TagImport {
    const linked = new Set((demoLinks['demo-netflix'] ?? []).map((l) => l.documentId));
    const titles = { 1001: 'Netflix Subscription Confirmation', 1002: 'Netflix Price Change Notice' };
    const missing = Object.entries(titles).filter(([id]) => !linked.has(Number(id)));
    if (!dryRun) {
      for (const [id, title] of missing) {
        upsertDemoLink('demo-netflix', {
          documentId: Number(id),
          role: 'other',
          source: 'manual',
          linkedAt: new Date().toISOString(),
          state: 'ok',
          document: {
            id: Number(id),
            title,
            created: '2024-01-01',
            correspondent: 'Netflix, Inc.',
            documentType: 'Notice',
            paperlessUrl: '#demo',
            downloadUrl: '#demo',
          },
        });
      }
    }
    const contracts =
      missing.length > 0 ? [{ contractId: 'demo-netflix', name: 'Netflix Premium', tag: 'c:demo-net', newLinks: missing.length }] : [];
    return { dryRun, links: missing.length, contracts };
  },

  record(documentId: number): MatchRecord | null {
    const suggestion = demoSuggestions.find((s) => s.documentId === documentId);
    const failed = demoFailed.find((s) => s.documentId === documentId);
    const known = suggestion ?? failed;
    if (!known?.document) return null;
    const { title, created, correspondent, documentType } = known.document;
    return {
      documentId,
      document: { title, created, correspondent, documentType },
      status: suggestion?.status,
      failure: failed && FAILURE,
      history: suggestion ? [...historyOf(suggestion)] : [],
    };
  },
};
