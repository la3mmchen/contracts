import type { Contract } from '@/types/contract';
import { ApiError, apiRequest, postJson } from './api';
import { demoMatcher } from './demoMatcher';
import type { Suggestion, SuggestionStatus } from './reviewService';
import { smartApi } from './smartApi';

/*
 * Runs and state of the matcher, the part of the server that creates the
 * suggestions. See reviewService for the suggestions themselves.
 */

export type RunScope = 'new' | 'backlog' | 'failed' | 'outdated' | 'contract' | 'document';

export interface RunRequest {
  scope: RunScope;
  documentId?: number;
  contractId?: string;
}

export interface RunSummary extends RunRequest {
  model?: string;
  startedAt: string;
  finishedAt?: string;
  total: number;
  done: number;
  link: number;
  newContract: number;
  unrelated: number;
  check: number;
  failed: number;
  /** null: the price of the model is not known. */
  costUsd: number | null;
  error?: string;
}

export interface MatchFailure {
  documentId: number;
  message: string;
  at: string;
  attempts: number;
}

export interface MatcherStatus {
  configured: boolean;
  automatic: boolean;
  intervalMinutes: number;
  model: string;
  error: string | null;
  running: RunSummary | null;
  lastRun: RunSummary | null;
  counts: Record<'open' | 'flagged' | 'accepted' | 'rejected' | 'unrelated' | 'failed', number>;
  usage: { inputTokens: number; outputTokens: number; costUsd: number };
  failures: MatchFailure[];
}

export interface HistoryEntry {
  at: string;
  event: 'matched' | 'accepted' | 'rejected' | 'reopened';
  kind?: Suggestion['kind'];
  contractId?: string;
  model?: string;
  reason?: string;
}

/** What the matcher knows about one document. Failed documents may have no result yet. */
export interface MatchRecord {
  documentId: number;
  document: { title: string; created: string; correspondent: string | null; documentType: string | null };
  status?: SuggestionStatus;
  failure?: Omit<MatchFailure, 'documentId'>;
  history: HistoryEntry[];
}

export interface TagImport {
  dryRun: boolean;
  links: number;
  contracts: { contractId: Contract['id']; name: string; tag: string; newLinks: number }[];
}

/** null when the server does not know the endpoint or the document. */
const nullIfMissing = async <T>(path: string): Promise<T | null> => {
  try {
    return (await (await apiRequest(path)).json()) as T;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
};

export const matcherService = {
  /** null: a server without the matcher. */
  async getStatus(): Promise<MatcherStatus | null> {
    if (await smartApi.isDemoMode()) return demoMatcher.status();
    return nullIfMissing<MatcherStatus>('/matcher/status');
  },

  async startRun(request: RunRequest): Promise<void> {
    if (await smartApi.isDemoMode()) demoMatcher.start(request);
    else await postJson('/matcher/runs', request);
  },

  /** Resolves once the current document is finished and the run has ended. */
  async stopRun(): Promise<void> {
    if (await smartApi.isDemoMode()) demoMatcher.stop();
    else await postJson('/matcher/runs/stop');
  },

  /** With dryRun nothing is changed; the answer shows what would be linked. */
  async importTags(dryRun: boolean): Promise<TagImport> {
    if (await smartApi.isDemoMode()) return demoMatcher.importTags(dryRun);
    return postJson<TagImport>('/matcher/import-tags', { dryRun });
  },

  /** null: the document has not been processed. */
  async getRecord(documentId: number): Promise<MatchRecord | null> {
    if (await smartApi.isDemoMode()) return demoMatcher.record(documentId);
    return nullIfMissing<MatchRecord>(`/matcher/documents/${documentId}`);
  },
};
