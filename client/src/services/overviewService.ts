import type { Contract } from '@/types/contract';
import { ApiError, apiRequest, postJson } from './api';
import { demoOverview } from './demoOverview';
import type { MatchFailure } from './matcherService';
import { smartApi } from './smartApi';

/*
 * The start page: what needs attention, what contracts cost and bring in, who
 * is covered for what, and when contracts can be cancelled.
 */

export type Direction = NonNullable<Contract['direction']>;

export interface Need {
  id: string;
  label: string;
  group: string;
  scope: 'person' | 'household';
  importance: 'essential' | 'recommended' | 'optional';
  /** Helps the AI to tell similar needs apart. */
  hint?: string;
}

export type PersonType = 'adult' | 'child' | 'pet';

export interface Person {
  name: string;
  /** For example "family": contracts of this "person" cover everyone. */
  shared: boolean;
  /** Decides what can be a gap. Not set: adult. */
  type?: PersonType;
}

export interface Proposal {
  id: string;
  kind: 'terms' | 'price' | 'ended';
  contractId: string;
  documentId: number;
  documentTitle: string;
  documentDate: string;
  /** false: accepting also links the document. */
  linkConfirmed: boolean;
  quote: string | null;
  /** false: the quote is not in the document word for word. */
  quoteFound: boolean;
  current: Partial<Contract>;
  proposed: Partial<Contract>;
  previousAmount?: number | null;
  validFrom?: string | null;
  paperlessUrl: string;
}

export interface AttentionItem {
  id: string;
  type:
    | 'missing-contracts'
    | 'cancel-soon'
    | 'price'
    | 'ended'
    | 'terms'
    | 'mail-after-end'
    | 'silent'
    | 'no-documents'
    | 'incomplete';
  priority: 1 | 2 | 3;
  contractId?: string;
  contractName?: string;
  count?: number;
  date?: string;
  documentId?: number;
  paperlessUrl?: string;
  proposal?: Proposal;
}

export type CellMark = 'not-needed' | 'elsewhere';

export interface CoverageCell {
  /** null: the household. */
  person: string | null;
  status: 'covered' | 'shared' | 'to-confirm' | CellMark | 'gap' | 'none';
  contractIds: string[];
}

export interface NeedRow extends Need {
  cells: CoverageCell[];
  missingCandidateIds: string[];
}

export interface MoneySplit {
  name: string | null;
  currency: string;
  expenses: number;
  income: number;
}

export interface Assignment {
  contractId: string;
  contractName: string;
  person: string | null;
  /** false: not looked at yet, so the values below mean nothing. */
  analysed: boolean;
  needs: string[];
  /** Only a hint: saving it takes the names in `coveredPersons`. */
  coversEveryone: boolean;
  direction: Direction;
}

export interface Deadline {
  contractId: string;
  contractName: string;
  cancelBy: string | null;
  endsOn: string | null;
  anyTime: boolean;
  overdue: boolean;
}

export interface AnalysisRun {
  scope: 'new' | 'failed' | 'outdated';
  model?: string;
  startedAt: string;
  finishedAt?: string;
  total: number;
  done: number;
  failed: number;
  costUsd: number | null;
  error?: string;
}

export interface Analysis {
  configured: boolean;
  model: string;
  error: string | null;
  running: AnalysisRun | null;
  lastRun: AnalysisRun | null;
  pending: number;
  usage: { inputTokens: number; outputTokens: number; costUsd: number };
  failures: (MatchFailure & { contractId: string })[];
}

export interface Overview {
  /** Most important first. */
  attention: AttentionItem[];
  dismissed: AttentionItem[];
  money: {
    totals: { currency: string; expenses: number; income: number; net: number }[];
    byCategory: MoneySplit[];
    byPerson: MoneySplit[];
    contracts: { contractId: string; currency: string; monthly: number; direction: Direction; category: string; person: string | null }[];
    withoutAmount: string[];
  };
  coverage: {
    people: Person[];
    needs: NeedRow[];
    covered: number;
    toConfirm: number;
    gaps: number;
    otherContractIds: string[];
  };
  assignments: Assignment[];
  deadlines: Deadline[];
  analysis: Analysis;
}

/** Values corrected before accepting. Only fields of the proposal are allowed. */
export type Correction = Partial<Pick<Contract, 'amount' | 'currency' | 'frequency' | 'terms' | 'endDate' | 'status'>>;

export interface Classification {
  contractId: string;
  needs: string[];
  coveredPersons?: string[];
  direction?: Direction;
}

export interface OverviewSettings {
  /** null restores the default list. */
  needs?: Need[] | null;
  people?: Person[];
}

const send = (path: string, body: unknown = {}, method = 'POST') =>
  apiRequest(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const overviewService = {
  /** null: a server without the overview. */
  async get(): Promise<Overview | null> {
    if (await smartApi.isDemoMode()) return demoOverview.get();
    try {
      return await (await apiRequest('/overview')).json();
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  },

  async startRun(scope: AnalysisRun['scope']): Promise<void> {
    if (await smartApi.isDemoMode()) demoOverview.start(scope);
    else await send('/overview/runs', { scope });
  },

  /** Resolves once the current document is finished and the run has ended. */
  async stopRun(): Promise<void> {
    if (await smartApi.isDemoMode()) demoOverview.stop();
    else await send('/overview/runs/stop');
  },

  async accept(id: string, correction: Correction = {}): Promise<Contract> {
    if (await smartApi.isDemoMode()) return demoOverview.accept(id, correction);
    return (await postJson<{ contract: Contract }>(`/overview/proposals/${id}/accept`, correction)).contract;
  },

  async reject(id: string): Promise<void> {
    if (await smartApi.isDemoMode()) demoOverview.reject(id);
    else await send(`/overview/proposals/${id}/reject`);
  },

  async dismiss(id: string, dismissed: boolean): Promise<void> {
    if (await smartApi.isDemoMode()) demoOverview.dismiss(id, dismissed);
    else await send(`/overview/attention/${id}/dismiss`, { dismissed });
  },

  async classify(items: Classification[]): Promise<{ saved: string[]; missing: string[] }> {
    if (await smartApi.isDemoMode()) return demoOverview.classify(items);
    return postJson('/overview/classify', { items });
  },

  async mark(needId: string, person: string | null, mark: CellMark | null): Promise<void> {
    if (await smartApi.isDemoMode()) demoOverview.mark(needId, person, mark);
    else await send('/overview/marks', { needId, person, mark });
  },

  async configure(settings: OverviewSettings): Promise<void> {
    if (await smartApi.isDemoMode()) demoOverview.configure(settings);
    else await send('/overview/settings', settings, 'PUT');
  },
};
