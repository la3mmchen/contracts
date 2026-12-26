import type { Contract } from '@/types/contract';
import type { Candidate, FindingCategory } from '@/services/finderService';
import type { Assignment, Deadline, NeedRow, Overview, Person, Proposal } from '@/services/overviewService';
import { t } from '@/i18n';
import { getCategoryDisplayName } from '@/config/categories';
import { daysUntil } from '@/lib/dates';
import { isSharedPerson, samePerson } from '@/lib/overview';

/*
 * The household folder: one list of everything, by area of life. All of it is
 * derived from the overview and the finder, the server knows nothing about it.
 */

/** The folder with this contract open. */
export const folderLink = (contractId: string) => ({ pathname: '/', search: new URLSearchParams({ contract: contractId }).toString() });

/** Several contracts of one person are normal here, so they are never called double. */
const SEVERAL_ARE_NORMAL = ['retirement', 'life', 'supplementary-health', 'mobile', 'transit', 'car-insurance', 'housing', 'water'];

export interface Double {
  /** Stays the same as long as the same contracts are involved. */
  key: string;
  need: NeedRow;
  contractIds: string[];
  /** Who is covered more than once. Empty: the household. */
  persons: string[];
}

const needsOf = (contract: Contract, assignments: Assignment[]): string[] | null => {
  if (contract.needs) return contract.needs;
  const suggestion = assignments.find((a) => a.contractId === contract.id);
  return suggestion?.analysed ? suggestion.needs : null;
};

/** Parts of one package: linked to each other, or a combined contract next to another one of the same provider. */
const belongTogether = (a: Contract, b: Contract, isCombined: (c: Contract) => boolean) =>
  !!a.connections?.includes(b.contractId) ||
  !!b.connections?.includes(a.contractId) ||
  (samePerson(a.company, b.company) && (isCombined(a) || isCombined(b)));

/** Two or more active contracts for the same need and the same person. A suspicion, not a fact. */
export const findDoubles = ({ coverage, assignments }: Pick<Overview, 'coverage' | 'assignments'>, contracts: Contract[]): Double[] => {
  const active = new Map(contracts.filter((c) => c.status === 'active' && c.direction !== 'income').map((c) => [c.id, c]));
  const isCombined = (c: Contract) => (needsOf(c, assignments)?.length ?? 0) > 1;
  const found = new Map<string, Double>();
  for (const need of coverage.needs) {
    if (SEVERAL_ARE_NORMAL.includes(need.id)) continue;
    for (const { person, contractIds } of need.cells) {
      const hits = contractIds.flatMap((id) => active.get(id) ?? []);
      const ids = hits.filter((a) => hits.some((b) => a !== b && !belongTogether(a, b, isCombined))).map((c) => c.id).sort();
      if (ids.length < 2) continue;
      const key = [need.id, ...ids].join('|');
      const entry = found.get(key) ?? { key, need, contractIds: ids, persons: [] };
      if (person) entry.persons.push(person);
      found.set(key, entry);
    }
  }
  return [...found.values()];
};

/** Why a contract may be over. */
export type EndedHint = 'end-date' | 'silent';

export interface ContractLine {
  kind: 'contract';
  key: string;
  contract: Contract;
  title: string;
  subtitle: string;
  persons: string;
  double?: Double;
  deadline?: Deadline;
  proposals: Proposal[];
  ended?: EndedHint;
  /** The note of the server that nothing has arrived for a long time. */
  silentId?: string;
}

export interface NeedLine {
  kind: 'gap' | 'elsewhere';
  key: string;
  need: NeedRow;
  persons: string[];
}

export interface FoundLine {
  kind: 'found';
  key: string;
  candidate: Candidate;
  /** Known only if the server sees a fitting need. */
  need?: NeedRow;
}

export type Line = ContractLine | NeedLine | FoundLine;

export interface Area {
  name: string;
  lines: Line[];
}

export interface Folder {
  areas: Area[];
  ended: Contract[];
  notNeeded: { need: NeedRow; person: string | null }[];
}

const describePersons = (contract: Contract, people: Person[], coversEveryone: boolean): string => {
  const own = contract.familyMember?.trim();
  if (own && isSharedPerson(people, own)) return own;
  const covered = contract.coveredPersons ?? [];
  const names = [own, ...covered].filter((name): name is string => !!name);
  const single = people.filter((p) => !p.shared && p.type !== 'pet');
  const everyone = single.length > 1 && single.every((p) => names.some((name) => samePerson(name, p.name)));
  return coversEveryone || everyone || covered.some((name) => isSharedPerson(people, name)) ? t.folder.everyone : names.join(', ');
};

/** One need of an area is enough to find its name, whatever the language. */
const AREA_OF: Partial<Record<FindingCategory, string[]>> = {
  insurance: ['liability', 'health', 'contents'],
  energy: ['electricity', 'heating'],
  housing: ['housing', 'electricity'],
  telecom: ['internet', 'mobile'],
  mobility: ['car-insurance', 'transit'],
};

/** Only clear cases. The rest can wait on the page for missing contracts. */
const isWorthAsking = (c: Candidate) => c.strength === 'strong' && c.activity === 'active' && c.documents.length > 0;

export const buildFolder = (data: Overview, contracts: Contract[], candidates: Candidate[], acceptedDoubles: string[]): Folder => {
  const { coverage, assignments, deadlines, attention } = data;
  const areas = new Map<string, Line[]>(coverage.needs.map((need) => [need.group, []]));
  const others: Line[] = [];
  const unsorted: Line[] = [];
  const notNeeded: Folder['notNeeded'] = [];
  const active = contracts.filter((c) => c.status === 'active').sort((a, b) => a.name.localeCompare(b.name));
  const doubles = findDoubles(data, contracts).filter((d) => !acceptedDoubles.includes(d.key));

  const toLine = (contract: Contract, need?: NeedRow): ContractLine => {
    const proposals = attention.flatMap((item) => (item.contractId === contract.id && item.proposal ? [item.proposal] : []));
    const silentId = attention.find((item) => item.contractId === contract.id && item.type === 'silent')?.id;
    const isPast = (daysUntil(contract.endDate) ?? 0) < 0;
    const assignment = assignments.find((a) => a.contractId === contract.id);
    return {
      kind: 'contract',
      key: `${need?.id ?? ''}|${contract.id}`,
      contract,
      title: need?.label ?? contract.name,
      subtitle: contract.company,
      persons: describePersons(contract, coverage.people, !!assignment?.coversEveryone),
      double: doubles.find((d) => d.need.id === need?.id && d.contractIds.includes(contract.id)),
      deadline: deadlines.find((d) => d.contractId === contract.id && !d.overdue),
      proposals,
      ended: proposals.some((p) => p.kind === 'ended') ? undefined : isPast ? 'end-date' : silentId ? 'silent' : undefined,
      silentId,
    };
  };

  for (const need of coverage.needs) {
    const lines = areas.get(need.group)!;
    lines.push(...active.filter((c) => needsOf(c, assignments)?.includes(need.id)).map((c) => toLine(c, need)));
    const personsWith = (status: 'gap' | 'elsewhere') => need.cells.filter((c) => c.status === status);
    for (const kind of ['elsewhere', 'gap'] as const) {
      const cells = personsWith(kind);
      if (cells.length > 0) lines.push({ kind, key: `${kind}|${need.id}`, need, persons: cells.flatMap((c) => c.person ?? []) });
    }
    notNeeded.push(...need.cells.filter((c) => c.status === 'not-needed').map(({ person }) => ({ need, person })));
  }

  for (const contract of active) {
    const needs = needsOf(contract, assignments);
    if (needs?.some((id) => coverage.needs.some((n) => n.id === id))) continue;
    if (needs?.length === 0) others.push({ ...toLine(contract), subtitle: [getCategoryDisplayName(contract.category), contract.company].filter(Boolean).join(' · ') });
    else unsorted.push(toLine(contract));
  }

  for (const candidate of candidates.filter(isWorthAsking)) {
    const need = coverage.needs.find((n) => n.missingCandidateIds.includes(candidate.id));
    const group = need?.group ?? coverage.needs.find((n) => AREA_OF[candidate.category]?.includes(n.id))?.group;
    (group ? areas.get(group)! : others).push({ kind: 'found', key: candidate.id, candidate, need });
  }

  return {
    areas: [
      ...[...areas].map(([name, lines]) => ({ name, lines })),
      { name: t.folder.others, lines: others },
      { name: t.folder.unsorted, lines: unsorted },
    ].filter((area) => area.lines.length > 0),
    ended: contracts.filter((c) => c.status !== 'active').sort((a, b) => a.name.localeCompare(b.name)),
    notNeeded,
  };
};

export type FolderFilter = 'all' | 'double' | 'gap' | 'cancel';

export const isCancellable = (line: Line) => line.kind === 'contract' && !!line.deadline && (line.deadline.anyTime || !!line.deadline.cancelBy);

export const matchesFilter = (line: Line, filter: FolderFilter): boolean => {
  if (filter === 'all') return true;
  if (filter === 'gap') return line.kind === 'gap';
  return line.kind === 'contract' && (filter === 'double' ? !!line.double : isCancellable(line));
};

/** Contracts count once, even if they stand in two places. */
export const countLines = (areas: Area[], filter: FolderFilter): number => {
  const lines = areas.flatMap((a) => a.lines).filter((l) => matchesFilter(l, filter) && (filter === 'gap' || l.kind === 'contract'));
  return new Set(lines.map((l) => (l.kind === 'contract' ? l.contract.id : l.key))).size;
};

const contractWords = (c: Contract) => [c.name, c.company, c.familyMember, c.reference, c.contractId, getCategoryDisplayName(c.category), ...(c.tags ?? [])];

const includesAll = (words: (string | null | undefined)[], search: string) => {
  const text = words.filter(Boolean).join(' ').toLowerCase();
  return search.toLowerCase().split(/\s+/).every((word) => text.includes(word));
};

export const matchesContract = (contract: Contract, search: string) => includesAll(contractWords(contract), search);

export const matchesSearch = (line: Line, area: string, search: string): boolean => {
  if (line.kind === 'contract') return includesAll([area, line.title, line.persons, ...contractWords(line.contract)], search);
  if (line.kind === 'found') return includesAll([area, line.candidate.provider, ...line.candidate.subjects], search);
  return includesAll([area, line.need.label, ...line.persons], search);
};

const STORAGE_KEY = 'folder-accepted-doubles';

/** Kept in this browser, because the server has no place for it yet. */
export const loadAcceptedDoubles = (): string[] => {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter((key): key is string => typeof key === 'string') : [];
  } catch {
    return [];
  }
};

export const saveAcceptedDoubles = (keys: string[]) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(keys));
  } catch {
    // Without storage the answer lasts until the page is closed.
  }
};
