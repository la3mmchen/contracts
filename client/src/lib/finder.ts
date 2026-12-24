import type { Candidate } from '@/services/finderService';
import type { MatcherStatus } from '@/services/matcherService';
import type { Tone } from '@/components/Chip';
import { t } from '@/i18n';
import { getFrequencyDisplayName } from '@/config/frequencies';
import { formatCurrency } from '@/lib/currencyFormatter';

/** The user's choice: long enough to see every yearly contract once. */
export const DEFAULT_MONTHS = 14;
const EVERYTHING = 1200;

export const MONTH_OPTIONS = [6, DEFAULT_MONTHS, 36, EVERYTHING] as const;

/** Fits after "nothing found" and "documents". */
export const describePeriod = (months: number): string => {
  if (months >= EVERYTHING) return t.finder.periodAll;
  if (months >= 24 && months % 12 === 0) return t.finder.periodYears(months / 12);
  return t.finder.periodMonths(months);
};

export const ACTIVITY_TONES: Record<Candidate['activity'], Tone> = {
  active: 'success',
  unclear: 'warning',
  terminated: 'neutral',
  old: 'neutral',
};

export const describePayment = ({ amount, currency, frequency }: Pick<Candidate, 'amount' | 'currency' | 'frequency'>): string | null => {
  const often = frequency === 'unknown' ? null : getFrequencyDisplayName(frequency).toLowerCase();
  if (amount === null) return often && t.finder.amountUnknown(often);
  return [formatCurrency(amount, currency ?? 'EUR'), often].filter(Boolean).join(' ');
};

/**
 * The finder only sees documents the matcher has already looked at. Returns
 * what is missing, or null if nothing speaks against a search.
 */
export const describeMatcherGap = (matcher?: MatcherStatus | null): string | null => {
  if (!matcher) return null;
  const { running, lastRun, counts } = matcher;
  if (running?.scope === 'backlog') {
    return t.finder.gapRunning(running.total > 0 ? t.common.progress(running.done, running.total) : undefined);
  }
  const hasResults = counts.open + counts.accepted + counts.rejected + counts.unrelated > 0;
  if (!lastRun && !hasResults) {
    return t.finder.gapNever;
  }
  if (lastRun?.scope === 'backlog' && (lastRun.error || lastRun.done < lastRun.total)) {
    return t.finder.gapUnfinished;
  }
  return null;
};
