import type { RunScope } from '@/services/matcherService';
import type { Suggestion } from '@/services/reviewService';

export const documentTitle = (s: Pick<Suggestion, 'document' | 'documentId'>) => s.document?.title ?? `Document ${s.documentId}`;

/** What the match is based on. The model's own confidence says nothing, so it is not used. */
export const getEvidence = (s: Pick<Suggestion, 'source' | 'check'>): { label: string; hint: string; tone: 'success' | 'neutral' | 'warning' } => {
  if (s.check) return { label: CHECK_LABELS[s.check], hint: 'You have to decide this one yourself', tone: 'warning' };
  if (s.source === 'rule') {
    return { label: 'Number + AI', hint: 'A contract or customer number was found, and the AI agrees', tone: 'success' };
  }
  return { label: 'AI only', hint: 'No contract or customer number was found. Look at the reason.', tone: 'neutral' };
};

const CHECK_LABELS: Record<NonNullable<Suggestion['check']>, string> = {
  'number-and-ai-disagree': 'Number and AI disagree',
  'two-contracts-possible': 'Two contracts possible',
  'differs-from-link': 'Differs from your link',
};

export const explainCheck = (s: Suggestion): string | null => {
  switch (s.check) {
    case 'number-and-ai-disagree':
      return s.alternativeContractId
        ? 'A number in the document belongs to one contract, but the AI picked another one.'
        : 'A number in the document belongs to this contract, but the AI does not think the document does.';
    case 'two-contracts-possible':
      return 'Two contracts fit, and nothing in the document decides between them.';
    case 'differs-from-link':
      if (s.kind === 'unrelated') {
        return 'You linked this document, but the matcher now says it has nothing to do with a contract. Your link stays, whatever you choose here.';
      }
      return 'This document is already linked, but the matcher now says something else. Your link stays. Accepting adds another link, so remove the old one on its contract page if it was wrong.';
    default:
      return null;
  }
};

/** The server's reason for leaving something out, in words that fit the page. */
export const explainRefusal = (message: string): string => {
  if (message.startsWith('Suggestion not found')) return 'Replaced by a newer result.';
  if (message === 'Suggestion is accepted') return 'Already accepted.';
  if (message === 'Suggestion is rejected') return 'Already rejected.';
  if (message === 'Needs to be checked individually') return 'Has to be checked on its own.';
  return /[.!?]$/.test(message) ? message : `${message}.`;
};

export const SCOPE_LABELS: Record<RunScope, string> = {
  new: 'New documents',
  backlog: 'Backlog',
  failed: 'Failed documents',
  outdated: 'Outdated results',
  contract: 'One contract',
  document: 'One document',
};

export const formatCost = (usd: number | null): string => {
  if (usd === null) return 'cost unknown';
  if (usd === 0) return '$0';
  return usd < 0.01 ? 'under $0.01' : `about $${usd.toFixed(2)}`;
};

export const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString('en')} ${count === 1 ? one : many}`;
