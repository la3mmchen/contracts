import { Contract, ContractFilters } from '@/types/contract';
import { t } from '@/i18n';
import { getCategories, getCategoryDisplayName } from '@/config/categories';
import { getStatusDisplayName } from '@/config/statuses';
import { getFrequencyDisplayName } from '@/config/frequencies';
import { isValidCategory } from '@/lib/utils';

export type GroupBy = 'category' | 'person' | 'updated';

const DEFAULT_FILTERS: ContractFilters = { status: 'active', sortBy: 'updatedAt', sortOrder: 'desc' };

const STRING_KEYS = ['status', 'category', 'familyMember', 'company', 'frequency', 'connectedTo', 'sortBy', 'sortOrder'] as const;
const BOOLEAN_KEYS = ['needsMoreInfo', 'pinned', 'draft', 'optimizable', 'hasAdditionalFields', 'hasConnections'] as const;

/** The URL is the only place filters live. No parameters at all means the default view. */
export const parseFilters = (params: URLSearchParams): ContractFilters => {
  if ([...params.keys()].length === 0) return { ...DEFAULT_FILTERS };

  const filters: Record<string, unknown> = { sortBy: 'updatedAt', sortOrder: 'desc' };
  for (const key of STRING_KEYS) {
    const value = params.get(key);
    if (value && value !== 'all') filters[key] = value;
  }
  for (const key of BOOLEAN_KEYS) {
    const value = params.get(key);
    if (value !== null) filters[key] = value === 'true';
  }
  const tags = params.get('tags');
  if (tags) filters.tags = tags.split(',').filter(Boolean);
  const search = params.get('search');
  if (search) filters.searchTerm = search;
  return filters as ContractFilters;
};

export const serializeFilters = (filters: ContractFilters): URLSearchParams => {
  const params = new URLSearchParams();
  for (const key of STRING_KEYS) {
    const value = filters[key];
    if (value) params.set(key, value);
  }
  for (const key of BOOLEAN_KEYS) {
    const value = filters[key];
    if (value !== undefined) params.set(key, String(value));
  }
  if (filters.tags?.length) params.set('tags', filters.tags.join(','));
  if (filters.searchTerm) params.set('search', filters.searchTerm);
  return params;
};

/** Keeps the sort order and drops everything that narrows the list. */
export const clearedFilters = (filters: ContractFilters): ContractFilters => ({
  sortBy: filters.sortBy ?? 'updatedAt',
  sortOrder: filters.sortOrder ?? 'desc',
});

export interface ActiveFilter {
  key: keyof ContractFilters;
  label: string;
}

export const getActiveFilters = (f: ContractFilters): ActiveFilter[] => {
  const list: ActiveFilter[] = [];
  const add = (key: keyof ContractFilters, label: string) => list.push({ key, label });
  const yesNo = (key: keyof ContractFilters, value: boolean | undefined, yes: string, no: string) => {
    if (value !== undefined) add(key, value ? yes : no);
  };
  if (f.searchTerm) add('searchTerm', t.formats.quoted(f.searchTerm));
  if (f.status) add('status', getStatusDisplayName(f.status));
  if (f.category) add('category', getCategoryDisplayName(f.category));
  if (f.familyMember) add('familyMember', f.familyMember);
  if (f.company) add('company', f.company);
  if (f.frequency) add('frequency', getFrequencyDisplayName(f.frequency));
  if (f.tags?.length) add('tags', f.tags.map((t) => `#${t}`).join(' '));
  yesNo('needsMoreInfo', f.needsMoreInfo, t.filter.needsAttention, t.filter.complete);
  yesNo('draft', f.draft, t.filter.draft, t.filter.notDraft);
  yesNo('pinned', f.pinned, t.filter.pinned, t.filter.notPinned);
  yesNo('optimizable', f.optimizable, t.filter.optimize, t.filter.notOptimize);
  yesNo('hasAdditionalFields', f.hasAdditionalFields, t.filter.hasCustomFields, t.filter.noCustomFields);
  yesNo('hasConnections', f.hasConnections, t.filter.hasConnections, t.filter.noConnections);
  if (f.connectedTo) add('connectedTo', t.filter.connectedToNamed(f.connectedTo));
  return list;
};

const matchesSearch = (c: Contract, term: string): boolean =>
  [
    c.name,
    c.company,
    c.contractId,
    c.reference,
    c.description,
    c.notes,
    c.familyMember,
    // Effective Paperless tag: custom tag, or the default c:<short-uuid>
    c.paperlessTag?.trim() || `c:${c.id.substring(0, 8)}`,
    ...(c.tags ?? []),
  ].some((value) => value?.toLowerCase().includes(term));

const time = (value?: string) => (value ? new Date(value).getTime() || 0 : 0);

const compareBy = (sortBy: ContractFilters['sortBy'], a: Contract, b: Contract): number => {
  switch (sortBy) {
    case 'name':
      return a.name.localeCompare(b.name);
    case 'amount':
      return (a.amount ?? 0) - (b.amount ?? 0);
    case 'company':
      return (a.company || '').localeCompare(b.company || '');
    case 'reference':
      return (a.reference || '').localeCompare(b.reference || '');
    case 'createdAt':
    case 'updatedAt':
    case 'endDate':
      return time(a[sortBy]) - time(b[sortBy]);
    default:
      return 0;
  }
};

export const filterContracts = (contracts: Contract[], f: ContractFilters): Contract[] => {
  const term = f.searchTerm?.trim().toLowerCase();
  const target = f.connectedTo ? contracts.find((c) => c.contractId === f.connectedTo) : undefined;

  const result = contracts.filter((c) => {
    if (term && !matchesSearch(c, term)) return false;
    if (f.status && c.status !== f.status) return false;
    if (f.category && c.category !== f.category) return false;
    if (f.familyMember && c.familyMember?.trim() !== f.familyMember) return false;
    if (f.company && c.company?.trim() !== f.company) return false;
    if (f.frequency && c.frequency !== f.frequency) return false;
    if (f.tags?.length && !c.tags?.some((tag) => f.tags!.includes(tag))) return false;
    // "Needs attention" also covers drafts; "complete" excludes both.
    if (f.needsMoreInfo !== undefined && !!(c.needsMoreInfo || c.draft) !== f.needsMoreInfo) return false;
    if (f.pinned !== undefined && !!c.pinned !== f.pinned) return false;
    if (f.draft !== undefined && !!c.draft !== f.draft) return false;
    if (f.optimizable !== undefined && !!c.optimizable !== f.optimizable) return false;
    if (f.hasAdditionalFields !== undefined && Object.keys(c.customFields ?? {}).length > 0 !== f.hasAdditionalFields) return false;
    if (f.hasConnections !== undefined && (c.connections?.length ?? 0) > 0 !== f.hasConnections) return false;
    if (f.connectedTo && !c.connections?.includes(f.connectedTo) && !target?.connections?.includes(c.contractId)) return false;
    return true;
  });

  const direction = f.sortOrder === 'asc' ? 1 : -1;
  // Pinned first, then contracts whose category no longer exists, then the chosen order.
  return result.sort(
    (a, b) =>
      Number(!!b.pinned) - Number(!!a.pinned) ||
      Number(isValidCategory(a.category)) - Number(isValidCategory(b.category)) ||
      direction * compareBy(f.sortBy, a, b),
  );
};

export interface ContractGroup {
  key: string;
  label: string;
  contracts: Contract[];
}

const UNCATEGORIZED = '__uncategorized__';
const UNASSIGNED = '__unassigned__';
const UPDATED_UNKNOWN = 'updated:unknown';
const UPDATED_BUCKETS = [
  { key: 'updated:this-month', maxMonths: 1 },
  { key: 'updated:last-month', maxMonths: 2 },
  { key: 'updated:2-3-months', maxMonths: 4 },
  { key: 'updated:4-6-months', maxMonths: 7 },
  { key: 'updated:6-12-months', maxMonths: 13 },
  { key: 'updated:over-a-year', maxMonths: Infinity },
] as const;

const groupKey = (c: Contract, groupBy: GroupBy): string => {
  if (groupBy === 'person') return c.familyMember?.trim() || UNASSIGNED;
  if (groupBy === 'category') return isValidCategory(c.category) ? c.category : UNCATEGORIZED;
  const updated = time(c.updatedAt);
  if (!updated) return UPDATED_UNKNOWN;
  const months = (Date.now() - updated) / (1000 * 60 * 60 * 24 * 30.44);
  return UPDATED_BUCKETS.find((b) => months < b.maxMonths)!.key;
};

const groupLabel = (key: string, groupBy: GroupBy): string => {
  if (key === UNASSIGNED) return t.list.groups.unassigned;
  if (key === UNCATEGORIZED) return t.list.groups.uncategorized;
  if (key === UPDATED_UNKNOWN) return t.list.groups.unknown;
  if (groupBy === 'updated') return t.list.groups[key as (typeof UPDATED_BUCKETS)[number]['key']];
  return groupBy === 'person' ? key : getCategoryDisplayName(key);
};

export const groupContracts = (contracts: Contract[], groupBy: GroupBy): ContractGroup[] => {
  const groups = new Map<string, Contract[]>();
  for (const c of contracts) {
    const key = groupKey(c, groupBy);
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }

  const order = groupBy === 'category' ? [...getCategories()] : UPDATED_BUCKETS.map((b): string => b.key);
  const rank = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length);
  return [...groups]
    .sort(([a], [b]) =>
      groupBy === 'person'
        ? Number(a === UNASSIGNED) - Number(b === UNASSIGNED) || a.localeCompare(b)
        : rank(a) - rank(b),
    )
    .map(([key, items]) => ({ key, label: groupLabel(key, groupBy), contracts: items }));
};
