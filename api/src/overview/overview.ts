import { Candidate } from '../finder/types';
import { MatchRecord } from '../matcher/types';
import { Contract, Direction, DocumentRole } from '../types/contract';
import { nextDeadline } from './deadlines';
import { canBeGap, listPeople, markKey, samePerson } from './needs';
import { buildProposals, monthlyAmount, shortHash } from './proposals';
import { CellMark, DocumentFacts, Need, OverviewState, Person, Proposal } from './types';

/** A document that belongs to a contract: linked, or an unflagged suggestion. */
export interface ContractDocument {
  contractId: string;
  documentId: number;
  role: DocumentRole;
  title: string;
  created: string; // YYYY-MM-DD, '' if unknown
  linked: boolean;
  contentHash?: string;
}

export interface AttentionItem {
  id: string;
  type:
    | 'missing-contracts' // the contract finder found some
    | 'cancel-soon' // last chance to cancel is near
    | 'price' | 'ended' | 'terms' // see `proposal`
    | 'mail-after-end' // ended contract still gets mail
    | 'silent' // active, but no mail for 18 months
    | 'no-documents' // active, without any document
    | 'incomplete'; // draft or marked as "needs more info"
  priority: 1 | 2 | 3;
  contractId?: string;
  contractName?: string;
  count?: number;
  date?: string;
  documentId?: number;
  proposal?: Proposal;
}

export type CellStatus =
  | 'covered' // own contract
  | 'shared' // covered by a contract of someone else or of everyone
  | 'to-confirm' // only a suggestion or a draft covers it
  | 'elsewhere' | 'not-needed' // set by a person
  | 'gap'
  | 'none'; // nothing there, but optional

export interface CoverageCell {
  person: string | null; // null: the household
  status: CellStatus;
  contractIds: string[];
}

const DAY = 864e5;
const CANCEL_SOON_DAYS = 90;
const daysBefore = (today: string, days: number) => new Date(Date.parse(today) - days * DAY).toISOString().slice(0, 10);

/** Everything known to belong to a contract, newest first. */
export function contractDocuments(contracts: Contract[], suggestions: MatchRecord[], accepted: MatchRecord[]): Map<string, ContractDocument[]> {
  const records = new Map([...accepted, ...suggestions].map((record) => [record.documentId, record]));
  const byContract = new Map<string, ContractDocument[]>();
  const add = (contractId: string, role: DocumentRole, documentId: number, linked: boolean) => {
    const record = records.get(documentId);
    const list = byContract.get(contractId) ?? [];
    byContract.set(contractId, list);
    list.push({
      contractId, documentId, role, linked,
      title: record?.document.title ?? `Document ${documentId}`,
      created: record?.document.created.slice(0, 10) ?? '',
      contentHash: record?.contentHash,
    });
  };
  const known = new Set(contracts.map((contract) => contract.id));
  const linkedIds = new Set<number>();
  for (const contract of contracts) {
    for (const link of contract.documents ?? []) {
      linkedIds.add(link.documentId);
      add(contract.id, link.role, link.documentId, true);
    }
  }
  for (const { documentId, result } of suggestions) {
    if (result?.kind !== 'link' || result.check || !known.has(result.contractId!) || linkedIds.has(documentId)) continue;
    add(result.contractId!, result.role ?? 'other', documentId, false);
  }
  for (const list of byContract.values()) list.sort((a, b) => b.created.localeCompare(a.created) || b.documentId - a.documentId);
  return byContract;
}

export function buildOverview(input: {
  contracts: Contract[];
  documents: Map<string, ContractDocument[]>;
  candidates: Candidate[]; // open entries of the contract finder
  needs: Need[];
  state: OverviewState;
  today: string;
}) {
  const { contracts, documents, candidates, needs, state, today } = input;
  const active = contracts.filter((contract) => contract.status === 'active');
  const needIds = new Set(needs.map((need) => need.id));
  const people = listPeople(contracts, state.people);

  // ---- What each contract covers ----
  const sorted = active.map((contract) => {
    const suggestion = state.assignments[contract.id];
    const confirmed = contract.needs !== undefined;
    return {
      contract,
      confirmed,
      needs: (contract.needs ?? suggestion?.needs ?? []).filter((id) => needIds.has(id)),
      coversEveryone: !confirmed && Boolean(suggestion?.coversEveryone),
      direction: contract.direction ?? suggestion?.direction ?? ('expense' as Direction),
    };
  });

  const persons = people.filter((person) => !person.shared);
  const sharedNames = people.filter((person) => person.shared).map((person) => person.name);
  const isShared = (name?: string) => !name?.trim() || sharedNames.some((shared) => samePerson(shared, name));

  const cellFor = (need: Need, who: Person | null): CoverageCell => {
    const person = who?.name ?? null;
    const hits = sorted
      .filter((entry) => entry.needs.includes(need.id))
      .map((entry) => {
        const { familyMember, coveredPersons = [] } = entry.contract;
        const own = person === null || samePerson(familyMember, person);
        const named = coveredPersons.some((name) => samePerson(name, person ?? ''));
        // A contract for the whole family does not include the pets.
        const forAll = who?.type !== 'pet' && (isShared(familyMember) || entry.coversEveryone || coveredPersons.some(isShared));
        const shared = named || forAll;
        return { entry, own, covers: own || shared, sure: entry.confirmed && !entry.contract.draft };
      })
      .filter((hit) => hit.covers);
    const mark: CellMark | undefined = state.marks[markKey(need.id, person)];
    const sure = hits.filter((hit) => hit.sure);
    const status: CellStatus =
      sure.some((hit) => hit.own) ? 'covered'
      : sure.length > 0 ? 'shared'
      : mark ?? (hits.length > 0 ? 'to-confirm' : canBeGap(need, who) ? 'gap' : 'none');
    return { person, status, contractIds: hits.map((hit) => hit.entry.contract.id) };
  };
  const rows = needs.map((need) => ({
    ...need,
    cells: need.scope === 'household' ? [cellFor(need, null)] : persons.map((person) => cellFor(need, person)),
    // Not in the app yet, but the contract finder saw something that fits.
    missingCandidateIds: candidates.filter((c) => state.needsForMissing[c.id]?.includes(need.id)).map((c) => c.id),
  }));
  const relevant = rows.filter((row) => row.importance !== 'optional').flatMap((row) => row.cells);

  // ---- Money ----
  const money = new Map<string, { expenses: number; income: number }>();
  const lines = sorted
    .filter(({ contract }) => contract.amount)
    .map(({ contract, direction }) => {
      // Some people already enter income as a negative amount.
      const isIncome = direction === 'income' || contract.amount! < 0;
      const monthly = Math.abs(monthlyAmount(contract));
      const total = money.get(contract.currency) ?? { expenses: 0, income: 0 };
      total[isIncome ? 'income' : 'expenses'] += monthly;
      money.set(contract.currency, total);
      return {
        contractId: contract.id, currency: contract.currency, monthly: round(monthly),
        direction: (isIncome ? 'income' : 'expense') as Direction, category: contract.category, person: contract.familyMember ?? null,
      };
    });
  const split = (key: 'category' | 'person') => {
    const totals = new Map<string, { name: string | null; currency: string; expenses: number; income: number }>();
    for (const line of lines) {
      const id = `${line[key]}|${line.currency}`;
      const total = totals.get(id) ?? { name: line[key], currency: line.currency, expenses: 0, income: 0 };
      total[line.direction === 'income' ? 'income' : 'expenses'] += line.monthly;
      totals.set(id, total);
    }
    return [...totals.values()]
      .map((total) => ({ ...total, expenses: round(total.expenses), income: round(total.income) }))
      .sort((a, b) => b.expenses - a.expenses || b.income - a.income);
  };

  // ---- Deadlines ----
  const deadlines = active
    .flatMap((contract) => {
      const deadline = nextDeadline(contract.terms, today);
      return deadline ? [{ contractId: contract.id, contractName: contract.name, ...deadline }] : [];
    })
    .sort((a, b) => (a.cancelBy ?? '9').localeCompare(b.cancelBy ?? '9') || a.contractName.localeCompare(b.contractName));

  // ---- Attention ----
  const attention: AttentionItem[] = [];
  const add = (item: Omit<AttentionItem, 'id'>, key: string) => attention.push({ id: shortHash(`${item.type}|${key}`), ...item });
  if (candidates.length > 0) {
    add({
      type: 'missing-contracts', priority: 1, count: candidates.length,
    }, candidates.map((c) => c.id).sort().join());
  }
  const cancelSoon = daysBefore(today, -CANCEL_SOON_DAYS);
  for (const { contractId, contractName, cancelBy } of deadlines) {
    if (cancelBy && cancelBy <= cancelSoon) add({ type: 'cancel-soon', priority: 1, contractId, contractName, date: cancelBy }, `${contractId}|${cancelBy}`);
  }
  const factsByContract = new Map<string, DocumentFacts[]>();
  for (const [contractId, docs] of documents) {
    // Use the current role and date; both can change after reading.
    factsByContract.set(contractId, docs.flatMap((doc) => {
      const facts = state.facts[`${contractId}|${doc.documentId}`];
      return facts?.facts ? [{ ...facts, role: doc.role, created: doc.created || facts.created, title: facts.title }] : [];
    }));
  }
  const proposals: Proposal[] = [];
  for (const contract of active) {
    const linked = new Set((contract.documents ?? []).map((link) => link.documentId));
    const own = buildProposals(contract, factsByContract.get(contract.id) ?? [], state.decisions, linked);
    proposals.push(...own);
    for (const proposal of own) {
      const priority = proposal.kind === 'terms' ? 3 : proposal.kind === 'ended' ? 2 : 1;
      attention.push({
        id: proposal.id, type: proposal.kind, priority, contractId: contract.id, contractName: contract.name,
        documentId: proposal.documentId, date: proposal.documentDate, proposal,
      });
    }
    const docs = documents.get(contract.id) ?? [];
    const newest = docs.find((doc) => doc.created);
    const base = { contractId: contract.id, contractName: contract.name };
    if (contract.draft || contract.needsMoreInfo) add({ type: 'incomplete', priority: 3, ...base }, contract.id);
    if (docs.length === 0) add({ type: 'no-documents', priority: 3, ...base }, contract.id);
    else if (newest && newest.created < daysBefore(today, 548) && !own.some((p) => p.kind === 'ended')) {
      add({ type: 'silent', priority: 2, ...base, documentId: newest.documentId, date: newest.created }, `${contract.id}|${newest.documentId}`);
    }
  }
  for (const contract of contracts.filter((c) => c.status !== 'active')) {
    const since = [contract.endDate?.slice(0, 10) ?? '', daysBefore(today, 365)].sort()[1];
    const mail = documents.get(contract.id)?.find((doc) => doc.created > since && doc.role !== 'cancellation' && doc.role !== 'other');
    if (mail) {
      add({
        type: 'mail-after-end', priority: 1, contractId: contract.id, contractName: contract.name,
        documentId: mail.documentId, date: mail.created,
      }, `${contract.id}|${mail.documentId}`);
    }
  }
  attention.sort((a, b) => a.priority - b.priority || (a.date ?? '').localeCompare(b.date ?? ''));

  return {
    attention: attention.filter((item) => !state.dismissed[item.id]),
    dismissed: attention.filter((item) => state.dismissed[item.id]),
    money: {
      totals: [...money].map(([currency, { expenses, income }]) => ({
        currency, expenses: round(expenses), income: round(income), net: round(income - expenses),
      })).sort((a, b) => b.expenses - a.expenses),
      byCategory: split('category'),
      byPerson: split('person'),
      contracts: lines,
      withoutAmount: active.filter((contract) => !contract.amount).map((contract) => contract.id),
    },
    coverage: {
      people,
      needs: rows,
      covered: relevant.filter((cell) => cell.status !== 'gap' && cell.status !== 'to-confirm').length,
      toConfirm: relevant.filter((cell) => cell.status === 'to-confirm').length,
      gaps: relevant.filter((cell) => cell.status === 'gap').length,
      // Active contracts that cover none of the needs, so none is hidden.
      otherContractIds: sorted.filter((entry) => entry.needs.length === 0).map((entry) => entry.contract.id),
    },
    // Suggestions to confirm once. Contracts without one were not looked at yet.
    assignments: sorted
      .filter((entry) => !entry.confirmed)
      .map(({ contract, needs: ids, coversEveryone, direction }) => ({
        contractId: contract.id, contractName: contract.name, person: contract.familyMember ?? null,
        analysed: Boolean(state.assignments[contract.id]), needs: ids, coversEveryone, direction,
      })),
    deadlines,
    proposals,
  };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
