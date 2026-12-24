import type { Contract, ContractTerms } from '@/types/contract';
import type { AttentionItem, CoverageCell, Deadline, Need, NeedRow, Person } from '@/services/overviewService';
import type { MatcherStatus } from '@/services/matcherService';
import type { ContractFilters } from '@/types/contract';
import { serializeFilters } from '@/lib/contractFilters';
import { daysUntil, describeDaysUntil, formatDate } from '@/lib/dates';
import { plural } from '@/lib/matching';

/** Not "/contracts": the app takes an address with "/contracts/" for its folder on GitHub Pages. */
export const LIST_PATH = '/all-contracts';

export const listLink = (filters: Partial<ContractFilters>) => ({
  pathname: LIST_PATH,
  search: serializeFilters({ status: 'active', sortBy: 'updatedAt', sortOrder: 'desc', ...filters }).toString(),
});

export const samePerson = (a?: string | null, b?: string | null) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

export const IMPORTANCE_LABELS: Record<Need['importance'], string> = {
  essential: 'Essential',
  recommended: 'Recommended',
  optional: 'Optional',
};

export const CELL_LABELS: Record<CoverageCell['status'], string> = {
  covered: 'Covered',
  shared: 'Shared',
  'to-confirm': 'To confirm',
  elsewhere: 'Elsewhere',
  'not-needed': 'Not needed',
  gap: 'Gap',
  none: 'None',
};

export const describeCell = (need: NeedRow, cell: CoverageCell): string => {
  switch (cell.status) {
    case 'covered':
      return 'Covered by a contract.';
    case 'shared':
      return 'Covered by a contract of someone else, or one for everyone.';
    case 'to-confirm':
      return 'A contract probably covers this. It is still a draft, or nobody has confirmed yet what it covers.';
    case 'elsewhere':
      return 'You marked this as covered elsewhere, without a contract in this app.';
    case 'not-needed':
      return 'You marked this as not needed.';
    case 'gap':
      return `No contract covers this, and it is ${need.importance === 'essential' ? 'essential' : 'recommended'}.`;
    default:
      return 'No contract covers this. It is optional.';
  }
};

const UNIT_LABELS: Record<NonNullable<ContractTerms['noticeUnit']>, string> = { days: 'day', weeks: 'week', months: 'month' };

export const NOTICE_TARGET_LABELS: Record<NonNullable<ContractTerms['noticeTo']>, string> = {
  'term-end': 'to the end of the term',
  'month-end': 'to the end of a month',
  'quarter-end': 'to the end of a quarter',
  'year-end': 'to the end of the year',
  'any-time': 'at any time',
};

export const describeNotice = (terms?: ContractTerms): string | null => {
  if (terms?.noticeValue === undefined || !terms.noticeUnit) return null;
  const period = terms.noticeValue === 0 ? 'None' : plural(terms.noticeValue, UNIT_LABELS[terms.noticeUnit]);
  return [period, terms.noticeTo && NOTICE_TARGET_LABELS[terms.noticeTo]].filter(Boolean).join(' ');
};

export const describeRenewal = (terms?: ContractTerms): string | null => {
  if (terms?.renewalMonths === undefined) return null;
  return terms.renewalMonths === 0 ? 'Runs on without a new fixed term' : `Renews for ${plural(terms.renewalMonths, 'month')}`;
};

/** What the next chance to cancel is, in plain words. */
export const describeDeadline = (deadline: Deadline, terms?: ContractTerms): { title: string; detail: string | null; urgent: boolean } => {
  if (deadline.anyTime) {
    const period = describeNotice(terms && { ...terms, noticeTo: undefined });
    const target = terms?.noticeTo && terms.noticeTo !== 'any-time' ? `, ${NOTICE_TARGET_LABELS[terms.noticeTo]}` : '';
    return { title: 'No fixed term, can be cancelled any time', detail: period && `Notice period: ${period.toLowerCase()}${target}`, urgent: false };
  }
  if (deadline.overdue || !deadline.cancelBy) {
    return {
      title: `The known term ended on ${formatDate(deadline.endsOn)}`,
      detail: 'Nobody noted how it was renewed. Check the contract.',
      urgent: false,
    };
  }
  const days = daysUntil(deadline.cancelBy) ?? 0;
  return {
    title: `Cancel by ${formatDate(deadline.cancelBy)}`,
    detail: `${describeDaysUntil(days)}, then it ends on ${formatDate(deadline.endsOn)}`,
    urgent: days <= 90,
  };
};

export const GROUPED_TYPES = ['terms', 'no-documents', 'incomplete'] as const;
export type GroupedType = (typeof GROUPED_TYPES)[number];

export const isGrouped = (item: AttentionItem): boolean => (GROUPED_TYPES as readonly string[]).includes(item.type);

export const GROUP_TITLES: Record<GroupedType, (count: number) => string> = {
  terms: (n) => `Notice periods or terms found for ${plural(n, 'contract')}`,
  'no-documents': (n) => `${plural(n, 'active contract')} without any document`,
  incomplete: (n) => `${plural(n, 'contract')} still incomplete`,
};

/** Second line of an entry. The first one is the name of the contract. */
export const describeAttention = (item: AttentionItem): string => {
  const date = formatDate(item.date);
  switch (item.type) {
    case 'missing-contracts':
      return 'Found in your documents, but not in the app yet.';
    case 'cancel-soon':
      return `Last day to cancel: ${date} (${describeDaysUntil(daysUntil(item.date) ?? 0)}).`;
    case 'price':
      return `A document from ${date} names another price.`;
    case 'ended':
      return `A document from ${date} says that this contract ends.`;
    case 'terms':
      return `A document from ${date} names a term or notice period.`;
    case 'mail-after-end':
      return `This contract has ended, but a document arrived on ${date}.`;
    case 'silent':
      return `No document since ${date}. Is it still running?`;
    case 'no-documents':
      return 'No document belongs to this contract yet.';
    case 'incomplete':
      return 'A draft, or marked as “needs more information”.';
  }
};

export const isSharedPerson = (people: Person[], name?: string | null) =>
  !name?.trim() || people.some((p) => p.shared && samePerson(p.name, name));

/** Everyone who can be covered besides the owner of a contract. */
export const otherPeople = (people: Person[], owner?: string | null): string[] =>
  people.filter((p) => !p.shared && !samePerson(p.name, owner)).map((p) => p.name);

/** The analysis only reads documents the matcher has assigned to a contract. */
export const describeMatcherGap = (matcher?: MatcherStatus | null): string | null => {
  if (!matcher) return null;
  const { running, lastRun, counts } = matcher;
  if (running?.scope === 'backlog') {
    return 'The matcher is still working on the backlog. It goes from old to new, so the newest documents, which matter most here, come last. Better wait until it has finished.';
  }
  if (!lastRun && counts.open + counts.accepted + counts.rejected + counts.unrelated === 0) {
    return 'The matcher has never run. Without its results, only documents you linked yourself are read.';
  }
  return null;
};

export const slugify = (label: string, taken: string[]): string => {
  const base =
    label
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50)
      .replace(/-+$/, '') || 'need';
  let id = base;
  for (let i = 2; taken.includes(id); i++) id = `${base}-${i}`;
  return id;
};

/** Leaves out what is not filled in. */
export const cleanTerms = (terms: ContractTerms): ContractTerms =>
  Object.fromEntries(Object.entries(terms).filter(([, value]) => value !== undefined && value !== '')) as ContractTerms;

const isCount = (value?: number) => value === undefined || (Number.isInteger(value) && value >= 0 && value <= 400);

export const checkTerms = (terms: ContractTerms): string | null => {
  if (!isCount(terms.noticeValue) || !isCount(terms.renewalMonths)) return 'Use whole numbers from 0 to 400.';
  if ((terms.noticeValue === undefined) !== (terms.noticeUnit === undefined)) return 'A notice period needs a number and a unit.';
  return null;
};

export const hasTerms = (contract: Pick<Contract, 'terms'>) => Object.keys(contract.terms ?? {}).length > 0;
