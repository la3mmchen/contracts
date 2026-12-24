import { Usage } from '../matcher/types';

export const FINDING_CATEGORIES = [
  'insurance', 'energy', 'telecom', 'housing', 'subscription', 'membership', 'finance', 'mobility', 'education', 'service', 'other',
] as const;
export type FindingCategory = (typeof FINDING_CATEGORIES)[number];

export const FINDING_SIGNALS = ['contract', 'recurring-invoice', 'price-change', 'termination', 'other'] as const;
export type FindingSignal = (typeof FINDING_SIGNALS)[number];

export const FINDING_FREQUENCIES = ['weekly', 'monthly', 'quarterly', 'yearly', 'one-time', 'unknown'] as const;
export type FindingFrequency = (typeof FINDING_FREQUENCIES)[number];

// bank-statement: recognized and counted, its bookings are not looked at yet.
export const DOCUMENT_KINDS = ['ongoing', 'one-off', 'bank-statement', 'other'] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

/** Signs of an ongoing contract in one document. */
export interface Finding {
  provider: string;
  category: FindingCategory;
  subject: string | null;
  signal: FindingSignal;
  frequency: FindingFrequency;
  amount: number | null;
  currency: string | null;
  reference: string | null;
  reason: string;
}

export interface Extraction {
  documentId: number;
  kind?: DocumentKind;
  finding?: Finding;
  contentHash?: string;
  version?: number;
  model?: string;
  at?: string;
  failure?: { message: string; at: string; attempts: number };
}

export interface Decision {
  status: 'dismissed' | 'ended';
  at: string;
  provider: string;
  documentIds: number[];
  lastSeen: string;
}

export interface FinderRunRequest {
  scope: 'new' | 'failed' | 'outdated';
  months?: number; // scope 'new': only documents dated within the last n months
  model?: string;
}

export interface FinderRunSummary extends FinderRunRequest {
  startedAt: string;
  finishedAt?: string;
  total: number;
  done: number;
  found: number; // documents that point to an ongoing contract
  failed: number;
  costUsd: number | null;
  error?: string;
}

export interface FinderState {
  activeRun?: FinderRunRequest;
  lastRun?: FinderRunSummary;
  usage: Usage & { costUsd: number };
  decisions: Record<string, Decision>;
}

export interface CandidateDocument {
  documentId: number;
  title: string;
  created: string;
  correspondent: string | null;
  subject: string | null;
  signal: FindingSignal;
  amount: number | null;
  currency: string | null;
  reference: string | null;
  reason: string;
}

/** A contract that probably exists but is not in the app. */
export interface Candidate {
  id: string;
  provider: string;
  category: FindingCategory;
  status: 'open' | 'dismissed' | 'ended';
  // active: seen in the last 18 months, unclear: in the last 36, old: before that
  activity: 'active' | 'unclear' | 'old' | 'terminated';
  // weak: a single document without a clear sign of a contract
  strength: 'strong' | 'weak';
  subjects: string[]; // more than one: possibly several contracts
  references: string[];
  firstSeen: string;
  lastSeen: string;
  frequency: FindingFrequency;
  amount: number | null;
  currency: string | null;
  // Contracts with the same company: maybe the document belongs there.
  similarContractIds: string[];
  documents: CandidateDocument[];
}
