import type { Contract } from '@/types/contract';
import { ApiError, apiRequest, postJson } from './api';
import { demoFinder } from './demoFinder';
import type { MatchFailure } from './matcherService';
import { smartApi } from './smartApi';

/*
 * The contract finder: suspected contracts that are not in the app yet, built
 * from documents the matcher found no contract for.
 */

export type FindingCategory =
  | 'insurance'
  | 'energy'
  | 'telecom'
  | 'housing'
  | 'subscription'
  | 'membership'
  | 'finance'
  | 'mobility'
  | 'education'
  | 'service'
  | 'other';

export interface CandidateDocument {
  documentId: number;
  title: string;
  created: string;
  correspondent: string | null;
  subject: string | null;
  signal: 'contract' | 'recurring-invoice' | 'price-change' | 'termination' | 'other';
  amount: number | null;
  currency: string | null;
  reference: string | null;
  reason: string;
  paperlessUrl: string;
}

export type CandidateStatus = 'open' | 'dismissed' | 'ended';

export interface Candidate {
  /** Stays the same for a provider and category, also when documents come or go. */
  id: string;
  provider: string;
  category: FindingCategory;
  status: CandidateStatus;
  /** active: seen in the last 18 months, unclear: in the last 36, old: before that. */
  activity: 'active' | 'unclear' | 'old' | 'terminated';
  /** weak: a single document without a clear sign of a contract. */
  strength: 'strong' | 'weak';
  /** More than one can mean several contracts. */
  subjects: string[];
  references: string[];
  firstSeen: string;
  lastSeen: string;
  frequency: 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'one-time' | 'unknown';
  amount: number | null;
  currency: string | null;
  similarContractIds: string[];
  /** Newest first. */
  documents: CandidateDocument[];
}

export interface FinderRunRequest {
  scope: 'new' | 'failed' | 'outdated';
  /** Always sent: the server's own default is too short for yearly contracts. */
  months: number;
}

export interface FinderRunSummary extends Omit<FinderRunRequest, 'months'> {
  months?: number;
  model?: string;
  startedAt: string;
  finishedAt?: string;
  total: number;
  done: number;
  /** Documents that point to an ongoing contract. */
  found: number;
  failed: number;
  costUsd: number | null;
  error?: string;
}

export interface FinderStatus {
  configured: boolean;
  model: string;
  /** Age limit of the last run, which `counts.pending` is based on. */
  months: number;
  error: string | null;
  running: FinderRunSummary | null;
  lastRun: FinderRunSummary | null;
  counts: Record<'pending' | 'bankStatements' | 'open' | 'active' | 'failed', number>;
  usage: { inputTokens: number; outputTokens: number; costUsd: number };
  failures: MatchFailure[];
}

export interface NewContractInput {
  documentIds: number[];
  name: string;
  company: string;
  category?: string;
}

const candidatePath = (id: string) => `/finder/candidates/${encodeURIComponent(id)}`;

export const finderService = {
  /** null: a server without the finder. */
  async getStatus(): Promise<FinderStatus | null> {
    if (await smartApi.isDemoMode()) return demoFinder.status();
    try {
      return await (await apiRequest('/finder/status')).json();
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  },

  /** In the order of the server, the most relevant first. */
  async getCandidates(status: CandidateStatus): Promise<Candidate[]> {
    if (await smartApi.isDemoMode()) return demoFinder.list(status);
    const { candidates } = (await (await apiRequest(`/finder/candidates?status=${status}`)).json()) as { candidates: Candidate[] };
    return candidates;
  },

  async startRun(request: FinderRunRequest): Promise<void> {
    if (await smartApi.isDemoMode()) demoFinder.start(request);
    else await postJson('/finder/runs', request);
  },

  /** Resolves once the current document is finished and the run has ended. */
  async stopRun(): Promise<void> {
    if (await smartApi.isDemoMode()) demoFinder.stop();
    else await postJson('/finder/runs/stop');
  },

  /** Creates a draft and links the documents to it. */
  async createContract(id: string, input: NewContractInput): Promise<Contract> {
    if (await smartApi.isDemoMode()) return demoFinder.createContract(id, input);
    return (await postJson<{ contract: Contract }>(`${candidatePath(id)}/create`, input)).contract;
  },

  async linkToContract(id: string, contractId: string, documentIds: number[]): Promise<Contract> {
    if (await smartApi.isDemoMode()) return demoFinder.linkToContract(id, contractId, documentIds);
    return (await postJson<{ contract: Contract }>(`${candidatePath(id)}/link`, { contractId, documentIds })).contract;
  },

  /** Puts a whole entry aside, or back on the list. */
  async setStatus(id: string, status: CandidateStatus): Promise<void> {
    if (await smartApi.isDemoMode()) demoFinder.setStatus(id, status);
    else await postJson(`${candidatePath(id)}/status`, { status });
  },
};
