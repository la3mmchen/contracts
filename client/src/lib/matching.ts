import { t } from '@/i18n';
import { errorText } from '@/i18n/errors';
import type { Suggestion } from '@/services/reviewService';

export const documentTitle = (s: Pick<Suggestion, 'document' | 'documentId'>) => s.document?.title ?? t.common.document(s.documentId);

/** What the match is based on. The model's own confidence says nothing, so it is not used. */
export const getEvidence = (s: Pick<Suggestion, 'source' | 'check'>): { label: string; hint: string; tone: 'success' | 'neutral' | 'warning' } => {
  if (s.check) return { label: t.suggestion.checks[s.check], hint: t.suggestion.checkHint, tone: 'warning' };
  if (s.source === 'rule') return { label: t.suggestion.byRule, hint: t.suggestion.byRuleHint, tone: 'success' };
  return { label: t.suggestion.byAi, hint: t.suggestion.byAiHint, tone: 'neutral' };
};

export const explainCheck = (s: Suggestion): string | null => {
  const { explain } = t.suggestion;
  switch (s.check) {
    case 'number-and-ai-disagree':
      return s.alternativeContractId ? explain.disagreeOther : explain.disagreeNone;
    case 'two-contracts-possible':
      return explain.two;
    case 'differs-from-link':
      return s.kind === 'unrelated' ? explain.differsUnrelated : explain.differs;
    default:
      return null;
  }
};

/** The server's reason for leaving something out, in words that fit the page. */
export const explainRefusal = (message: string): string => {
  const { refusals } = t.suggestion;
  if (message.startsWith('Suggestion not found')) return refusals.replaced;
  if (message === 'Suggestion is accepted') return refusals.accepted;
  if (message === 'Suggestion is rejected') return refusals.rejected;
  if (message === 'Needs to be checked individually') return refusals.individually;
  const text = errorText(message);
  return /[.!?]$/.test(text) ? text : `${text}.`;
};

/** How a run ended. */
export const getRunEnd = (run: { error?: string | null; done: number; total: number }): 'failed' | 'stopped' | 'empty' | 'finished' => {
  if (run.error) return 'failed';
  if (run.done < run.total) return 'stopped';
  return run.total === 0 ? 'empty' : 'finished';
};

export const formatCost = (usd: number | null): string => {
  if (usd === null) return t.runs.costUnknown;
  if (usd === 0) return t.runs.noCost;
  return usd < 0.01 ? t.runs.underACent : t.runs.cost(usd);
};
