import { Usage } from '../matcher/types';
import { Contract, ContractTerms, Direction, DocumentRole } from '../types/contract';

/** Something a household usually has a contract for. */
export interface Need {
  id: string;
  label: string;
  group: string;
  scope: 'person' | 'household';
  // Only "essential" and "recommended" count as a gap when nothing covers them.
  importance: 'essential' | 'recommended' | 'optional';
  hint?: string; // helps the AI to tell similar needs apart
}

export const PERSON_TYPES = ['adult', 'child', 'pet'] as const;

export interface Person {
  name: string;
  shared: boolean; // e.g. "family": contracts of this "person" cover everyone
  type?: (typeof PERSON_TYPES)[number]; // decides what can be a gap, not set: adult
}

/** What one document says about its contract. */
export interface Facts {
  termEnd: string | null;
  noticeValue: number | null;
  noticeUnit: 'days' | 'weeks' | 'months' | null;
  noticeTo: ContractTerms['noticeTo'] | null;
  renewalMonths: number | null;
  termsQuote: string | null;
  amount: number | null;
  previousAmount: number | null;
  currency: string | null;
  frequency: Contract['frequency'] | null;
  validFrom: string | null;
  amountQuote: string | null;
  ended: boolean;
  endsOn: string | null;
  endedQuote: string | null;
}

export interface DocumentFacts {
  contractId: string;
  documentId: number;
  title: string;
  created: string;
  role: DocumentRole;
  contentHash?: string; // of the matcher's record; changed text is read again
  version?: number;
  model?: string;
  facts?: Facts;
  // Quotes that are not in the document word for word: look closely.
  unverified?: ('terms' | 'price' | 'ended')[];
  failure?: { message: string; at: string; attempts: number };
}

export type ProposalKind = 'terms' | 'price' | 'ended';

export interface Proposal {
  id: string;
  kind: ProposalKind;
  contractId: string;
  documentId: number;
  documentTitle: string;
  documentDate: string;
  linkConfirmed: boolean; // false: accepting also links the document
  quote: string | null;
  quoteFound: boolean;
  current: Partial<Contract>;
  proposed: Partial<Contract>;
  // kind "price": monthly difference of the amount. For income, more is good.
  monthlyChange?: number;
  previousAmount?: number | null; // old price according to the document
  validFrom?: string | null;
}

export interface Assignment {
  needs: string[];
  coversEveryone: boolean;
  direction: Direction;
  version: number;
  basis: string; // hash of what the AI saw
}

export interface OverviewRunRequest {
  scope: 'new' | 'failed' | 'outdated';
  model?: string;
}

export interface OverviewRunSummary extends OverviewRunRequest {
  startedAt: string;
  finishedAt?: string;
  total: number; // documents
  done: number;
  failed: number;
  costUsd: number | null;
  error?: string;
}

export type CellMark = 'not-needed' | 'elsewhere';

export interface OverviewState {
  needs?: Need[]; // replaces the default list
  people?: Person[];
  marks: Record<string, CellMark>; // key: need|person
  dismissed: Record<string, string>; // attention id → date
  assignments: Record<string, Assignment>; // AI suggestions by contract
  needsForMissing: Record<string, string[]>; // the same for entries of the contract finder
  facts: Record<string, DocumentFacts>; // key: contract|document
  decisions: Record<string, { status: 'accepted' | 'rejected'; at: string }>; // key: contract|document|kind
  activeRun?: OverviewRunRequest;
  lastRun?: OverviewRunSummary;
  usage: Usage & { costUsd: number };
}
