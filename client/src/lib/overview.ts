import type { Contract, ContractTerms } from '@/types/contract';
import type { AttentionItem, CoverageCell, Deadline, NeedRow, Person } from '@/services/overviewService';
import type { MatcherStatus } from '@/services/matcherService';
import type { ContractFilters } from '@/types/contract';
import { serializeFilters } from '@/lib/contractFilters';
import { daysUntil, describeDaysUntil, formatDate } from '@/lib/dates';
import { t } from '@/i18n';

/** Not "/contracts": the app takes an address with "/contracts/" for its folder on GitHub Pages. */
export const LIST_PATH = '/all-contracts';
/** The page with money, coverage and deadlines. The start page is the overview now. */
export const INSIGHTS_PATH = '/insights';

export const listLink = (filters: Partial<ContractFilters>) => ({
  pathname: LIST_PATH,
  search: serializeFilters({ status: 'active', sortBy: 'updatedAt', sortOrder: 'desc', ...filters }).toString(),
});

export const samePerson = (a?: string | null, b?: string | null) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

export const describeCell = (need: NeedRow, cell: CoverageCell): string => {
  const texts = t.coverage.describe;
  if (cell.status === 'gap') return need.importance === 'essential' ? texts.gapEssential : texts.gapRecommended;
  return texts[cell.status];
};

export const describeNotice = (terms?: ContractTerms): string | null => {
  if (terms?.noticeValue === undefined || !terms.noticeUnit) return null;
  const period = terms.noticeValue === 0 ? t.terms.noPeriod : t.terms.period(terms.noticeValue, terms.noticeUnit);
  return [period, terms.noticeTo && t.terms.targets[terms.noticeTo]].filter(Boolean).join(' ');
};

export const describeRenewal = (terms?: ContractTerms): string | null => {
  if (terms?.renewalMonths === undefined) return null;
  return terms.renewalMonths === 0 ? t.terms.noRenewal : t.terms.renews(terms.renewalMonths);
};

/** What the next chance to cancel is, in plain words. */
export const describeDeadline = (deadline: Deadline, terms?: ContractTerms): { title: string; detail: string | null; urgent: boolean } => {
  if (deadline.anyTime) {
    const period = describeNotice(terms && { ...terms, noticeTo: undefined });
    const target = terms?.noticeTo && terms.noticeTo !== 'any-time' ? t.terms.targets[terms.noticeTo] : undefined;
    return { title: t.deadlines.anyTime, detail: period && t.deadlines.noticePeriod(period, target), urgent: false };
  }
  if (deadline.overdue || !deadline.cancelBy) {
    return {
      title: t.deadlines.overdue(formatDate(deadline.endsOn)),
      detail: t.deadlines.overdueText,
      urgent: false,
    };
  }
  const days = daysUntil(deadline.cancelBy) ?? 0;
  return {
    title: t.deadlines.cancelBy(formatDate(deadline.cancelBy)),
    detail: t.deadlines.thenEnds(describeDaysUntil(days), formatDate(deadline.endsOn)),
    urgent: days <= 90,
  };
};

export const GROUPED_TYPES = ['terms', 'no-documents', 'incomplete'] as const;
export type GroupedType = (typeof GROUPED_TYPES)[number];

export const isGrouped = (item: AttentionItem): boolean => (GROUPED_TYPES as readonly string[]).includes(item.type);

/** Second line of an entry. The first one is the name of the contract. */
export const describeAttention = (item: AttentionItem): string =>
  t.attention.describe[item.type](formatDate(item.date), describeDaysUntil(daysUntil(item.date) ?? 0));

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
    return t.analysis.gapRunning;
  }
  if (!lastRun && counts.open + counts.accepted + counts.rejected + counts.unrelated === 0) {
    return t.analysis.gapNever;
  }
  return null;
};

export const slugify = (label: string, taken: string[]): string => {
  const base =
    label
      .toLowerCase()
      .replace(/ß/g, 'ss')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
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
  if (!isCount(terms.noticeValue) || !isCount(terms.renewalMonths)) return t.terms.wholeNumbers;
  if ((terms.noticeValue === undefined) !== (terms.noticeUnit === undefined)) return t.terms.numberAndUnit;
  return null;
};

export const hasTerms = (contract: Pick<Contract, 'terms'>) => Object.keys(contract.terms ?? {}).length > 0;
