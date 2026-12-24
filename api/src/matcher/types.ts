import { Contract, DocumentRole } from '../types/contract';

export interface MatchDocument {
  id: number;
  title: string;
  created: string;
  correspondent: string | null;
  documentType: string | null;
  content: string;
}

export type MatchKind = 'link' | 'new-contract' | 'unrelated';

// Why a person has to look closely. Flagged matches are left out of bulk accepts.
export type MatchCheck = 'number-and-ai-disagree' | 'two-contracts-possible' | 'differs-from-link';

export interface MatchResult {
  kind: MatchKind;
  contractId?: string; // internal id (UUID), set for kind 'link'
  role?: DocumentRole;
  source: 'rule' | 'ai'; // rule: a number matched and the AI agreed
  confidence: number; // 0..1, as claimed by the model; not reliable
  reason: string;
  check?: MatchCheck;
  alternativeContractId?: string;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export type RecordStatus = 'open' | 'accepted' | 'rejected' | 'unrelated';

export interface HistoryEntry {
  at: string;
  event: 'matched' | 'accepted' | 'rejected' | 'reopened';
  kind?: MatchKind;
  contractId?: string;
  model?: string;
  reason?: string;
}

/** Everything the matcher knows about one document. One file per document. */
export interface MatchRecord {
  documentId: number;
  document: Omit<MatchDocument, 'id' | 'content'>;
  // New id for every result, so a decision never hits a newer, unseen result.
  suggestionId?: string;
  status?: RecordStatus;
  result?: MatchResult;
  proposedFields?: Partial<Contract>;
  model?: string;
  matcherVersion?: number;
  matchedAt?: string;
  modified?: string; // Paperless' modification date when last looked at
  contentHash?: string;
  rejectedContractIds: string[];
  rejectedNewContract?: boolean;
  failure?: { message: string; at: string; attempts: number };
  history: HistoryEntry[];
}

export const RUN_SCOPES = ['new', 'backlog', 'failed', 'outdated', 'contract', 'document'] as const;
export type RunScope = (typeof RUN_SCOPES)[number];

export interface RunRequest {
  scope: RunScope;
  documentId?: number;
  contractId?: string;
  model?: string;
}

export interface RunSummary extends RunRequest {
  startedAt: string;
  finishedAt?: string;
  total: number;
  done: number;
  link: number;
  newContract: number;
  unrelated: number;
  check: number;
  failed: number;
  costUsd: number | null; // null: price of the model unknown
  error?: string;
}
