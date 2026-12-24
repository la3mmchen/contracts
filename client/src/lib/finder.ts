import type { Candidate, CandidateDocument, FindingCategory } from '@/services/finderService';
import type { MatcherStatus } from '@/services/matcherService';
import type { Tone } from '@/components/Chip';
import { getFrequencyDisplayName } from '@/config/frequencies';
import { formatCurrency } from '@/lib/currencyFormatter';

/** The user's choice: long enough to see every yearly contract once. */
export const DEFAULT_MONTHS = 14;
const EVERYTHING = 1200;

export const MONTH_OPTIONS: { months: number; label: string; hint: string }[] = [
  { months: 6, label: 'Last 6 months', hint: 'Misses most yearly contracts.' },
  { months: DEFAULT_MONTHS, label: 'Last 14 months', hint: 'Includes contracts with one letter or invoice a year.' },
  { months: 36, label: 'Last 3 years', hint: 'Also shows contracts that may have ended.' },
  { months: EVERYTHING, label: 'Everything', hint: 'Every document without a contract. Takes longest and costs most.' },
];

/** Fits after "nothing found" and "documents". */
export const describePeriod = (months: number): string => {
  if (months >= EVERYTHING) return 'in all documents, whatever their date';
  if (months >= 24 && months % 12 === 0) return `in documents from the last ${months / 12} years`;
  return `in documents from the last ${months === 1 ? 'month' : `${months} months`}`;
};

/** The finder's own rough categories. They are not the app's categories. */
export const FINDING_LABELS: Record<FindingCategory, string> = {
  insurance: 'Insurance',
  energy: 'Energy',
  telecom: 'Phone and internet',
  housing: 'Housing',
  subscription: 'Subscription',
  membership: 'Membership',
  finance: 'Finance',
  mobility: 'Mobility',
  education: 'Education',
  service: 'Service',
  other: 'Other',
};

export const ACTIVITY: Record<Candidate['activity'], { label: string; hint: string; tone: Tone }> = {
  active: { label: 'Probably still active', hint: 'The last document is less than 18 months old', tone: 'success' },
  unclear: { label: 'Unclear if active', hint: 'The last document is 18 to 36 months old', tone: 'warning' },
  terminated: { label: 'Ended', hint: 'The last document is a cancellation', tone: 'neutral' },
  old: { label: 'Old', hint: 'The last document is more than 3 years old', tone: 'neutral' },
};

export const SIGNAL_LABELS: Record<CandidateDocument['signal'], string | null> = {
  contract: 'Contract',
  'recurring-invoice': 'Recurring invoice',
  'price-change': 'Price change',
  termination: 'Cancellation',
  other: null,
};

export const describePayment = ({ amount, currency, frequency }: Pick<Candidate, 'amount' | 'currency' | 'frequency'>): string | null => {
  const often = frequency === 'unknown' ? null : getFrequencyDisplayName(frequency).toLowerCase();
  if (amount === null) return often && `Paid ${often}, amount unknown`;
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
    const progress = running.total > 0 ? ` (${running.done.toLocaleString('en')} of ${running.total.toLocaleString('en')})` : '';
    return `The matcher is still working on the backlog${progress}, from the oldest document to the newest. Wait until it has finished: recent documents come last, so a search now would miss them.`;
  }
  const hasResults = counts.open + counts.accepted + counts.rejected + counts.unrelated > 0;
  if (!lastRun && !hasResults) {
    return 'The matcher has never run. The finder only looks at documents the matcher found no contract for, so match the backlog in Review first.';
  }
  if (lastRun?.scope === 'backlog' && (lastRun.error || lastRun.done < lastRun.total)) {
    return 'The last backlog run of the matcher did not finish. Its newest documents are missing, so finish the backlog in Review first.';
  }
  return null;
};
