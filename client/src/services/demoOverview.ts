import { t } from '@/i18n';
import type { Contract } from '@/types/contract';
import { getMonthlyAmount, isIncome } from '@/lib/cost';
import { ApiError } from './api';
import { demoContracts } from './demoData';
import { demoFinder } from './demoFinder';
import type {
  Analysis,
  AnalysisRun,
  AttentionItem,
  CellMark,
  Classification,
  Correction,
  CoverageCell,
  Deadline,
  Direction,
  MoneySplit,
  Need,
  Overview,
  OverviewSettings,
  Person,
  Proposal,
} from './overviewService';

// A pretend overview for demo mode. It follows the demo contracts, with invented findings.
const MODEL = 'demo-model';
const STEP_MS = 700;
const DAY = 864e5;
const isoIn = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
const round = (value: number) => Math.round(value * 100) / 100;
const same = (a?: string | null, b?: string | null) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

/** Only called when needed: the language is not known yet while this file loads. */
const getDefaultNeeds = (): Need[] => {
  const { groups, ...labels } = t.demoNeeds;
  const need = (group: keyof typeof groups, id: keyof typeof labels, scope: Need['scope'], importance: Need['importance']): Need => ({
    group: groups[group], id, label: labels[id], scope, importance,
  });
  return [
    need('insurance', 'health', 'person', 'essential'),
    need('insurance', 'liability', 'person', 'essential'),
    need('insurance', 'disability', 'person', 'recommended'),
    need('insurance', 'accident', 'person', 'optional'),
    need('insurance', 'contents', 'household', 'recommended'),
    need('home', 'housing', 'household', 'recommended'),
    need('home', 'electricity', 'household', 'essential'),
    need('connectivity', 'internet', 'household', 'recommended'),
    need('connectivity', 'mobile', 'person', 'optional'),
  ];
};

const extra = (c: Pick<Contract, 'id' | 'name' | 'company' | 'category'> & Partial<Contract>): Contract => ({
  contractId: c.id.toUpperCase(),
  startDate: '2024-01-01',
  currency: 'EUR',
  frequency: 'monthly',
  status: 'active',
  contactInfo: {},
  createdAt: '2024-01-01T08:00:00.000Z',
  updatedAt: '2026-10-01T08:00:00.000Z',
  ...c,
});

demoContracts.push(
  extra({
    id: 'demo-liability', name: 'Family liability insurance', company: 'Example Insurance', category: 'insurance', amount: 74, frequency: 'yearly',
    familyMember: 'Alex', needs: ['liability'], coveredPersons: ['Emma', 'Sarah'],
    terms: { termEnd: isoIn(150), noticeValue: 3, noticeUnit: 'months', noticeTo: 'term-end', renewalMonths: 12 },
  }),
  extra({
    id: 'demo-liability-2', name: 'Personal liability Sarah', company: 'Second Insurance', category: 'insurance', amount: 49, frequency: 'yearly',
    familyMember: 'Sarah', needs: ['liability'], reference: 'PL-000333',
  }),
  extra({ id: 'demo-health', name: 'Health insurance', company: 'Example Health', category: 'insurance', amount: 210, familyMember: 'Alex', needs: ['health'] }),
  extra({ id: 'demo-power', name: 'Green electricity', company: 'Example Energy', category: 'utilities', amount: 58, familyMember: 'Family', needs: ['electricity'], terms: { noticeValue: 4, noticeUnit: 'weeks', noticeTo: 'any-time' } }),
  extra({ id: 'demo-solar', name: 'Solar feed-in', company: 'Example Grid', category: 'utilities', amount: 46, familyMember: 'Family', direction: 'income', needs: [] }),
);

/** What the pretend AI thinks. Contracts without an entry were not looked at yet. */
const suggestions: Record<string, { needs: string[]; coversEveryone: boolean; direction: Direction }> = {
  'demo-netflix': { needs: [], coversEveryone: false, direction: 'expense' },
  'demo-spotify': { needs: [], coversEveryone: true, direction: 'expense' },
  'demo-internet': { needs: ['internet'], coversEveryone: true, direction: 'expense' },
};

type DemoProposal = Omit<Proposal, 'current'> & { fields: (keyof Contract)[] };
const proposal = (p: Pick<DemoProposal, 'id' | 'kind' | 'contractId' | 'documentId' | 'documentTitle' | 'proposed' | 'quote' | 'fields'> & Partial<DemoProposal>): DemoProposal => ({
  documentDate: isoIn(-20),
  linkConfirmed: true,
  quoteFound: true,
  paperlessUrl: '#demo',
  ...p,
});
let proposals: DemoProposal[] = [
  proposal({
    id: 'demo-p1', kind: 'price', contractId: 'demo-internet', documentId: 1402, documentTitle: 'Your new internet price', fields: ['amount', 'frequency', 'currency'],
    proposed: { amount: 64.99, frequency: 'monthly', currency: 'EUR' }, previousAmount: 59.99, validFrom: isoIn(30),
    quote: 'From next month, your monthly price will be 64.99 euros instead of 59.99 euros.',
  }),
  proposal({
    id: 'demo-p2', kind: 'price', contractId: 'demo-solar', documentId: 1701, documentTitle: 'Feed-in payment', fields: ['amount', 'frequency', 'currency'],
    proposed: { amount: 51, frequency: 'monthly', currency: 'EUR' }, linkConfirmed: false, quote: 'Your new monthly payment is 51.00 euros.',
  }),
  proposal({
    id: 'demo-p3', kind: 'ended', contractId: 'demo-gym', documentId: 1702, documentTitle: 'We confirm your cancellation', fields: ['status', 'endDate'],
    proposed: { status: 'cancelled', endDate: isoIn(-5) }, quote: 'Your membership ends as requested.', quoteFound: false,
  }),
  proposal({
    id: 'demo-p4', kind: 'terms', contractId: 'demo-internet', documentId: 1703, documentTitle: 'Internet: contract summary', fields: ['terms'],
    proposed: { terms: { termEnd: isoIn(200), noticeValue: 1, noticeUnit: 'months', noticeTo: 'term-end', renewalMonths: 0 } },
    quote: 'The contract can be cancelled with one month’s notice to the end of the minimum term.',
  }),
];
/** Added by a demo run. */
const pending: DemoProposal[] = [
  proposal({
    id: 'demo-p5', kind: 'terms', contractId: 'demo-gym', documentId: 1704, documentTitle: 'Membership agreement', fields: ['terms'],
    proposed: { terms: { noticeValue: 3, noticeUnit: 'months', noticeTo: 'term-end', renewalMonths: 12 } },
    quote: 'Notice must be given three months before the end of the term.',
  }),
  proposal({
    id: 'demo-p6', kind: 'price', contractId: 'demo-power', documentId: 1705, documentTitle: 'Electricity: new monthly payment', fields: ['amount', 'frequency', 'currency'],
    proposed: { amount: 53, frequency: 'monthly', currency: 'EUR' }, quote: 'We lower your monthly payment to 53.00 euros.',
  }),
];

/** null: the default list. */
let savedNeeds: Need[] | null = null;
let people: Person[] = [{ name: 'Family', shared: true }];
const marks = new Map<string, CellMark>([['mobile|sarah', 'elsewhere']]);
const markKey = (needId: string, person: string | null) => `${needId}|${(person ?? '').trim().toLowerCase()}`;
const dismissed = new Set<string>();
let failures: Analysis['failures'] = [
  { documentId: 1711, contractId: 'demo-health', message: 'Mistral API error: 429', at: '2026-12-18T09:03:00.000Z', attempts: 1 },
];
const usage = { inputTokens: 50000, outputTokens: 3000, costUsd: 0.02 };
let running: AnalysisRun | null = null;
let timer: ReturnType<typeof setInterval> | undefined;
let lastRun: AnalysisRun = {
  scope: 'new', model: MODEL, startedAt: '2026-12-18T09:00:00.000Z', finishedAt: '2026-12-18T09:04:00.000Z', total: 9, done: 9, failed: 1, costUsd: 0.02,
};

const finish = () => {
  clearInterval(timer);
  if (running) lastRun = { ...running, finishedAt: new Date().toISOString() };
  running = null;
};

const allPeople = (): Person[] => {
  const result = [...people];
  for (const { familyMember } of demoContracts) {
    if (familyMember?.trim() && !result.some((p) => same(p.name, familyMember))) result.push({ name: familyMember.trim(), shared: false });
  }
  return result;
};

const splitMoney = (lines: Overview['money']['contracts'], key: 'category' | 'person'): MoneySplit[] => {
  const totals = new Map<string, MoneySplit>();
  for (const line of lines) {
    const id = `${line[key]}|${line.currency}`;
    const total = totals.get(id) ?? { name: line[key], currency: line.currency, expenses: 0, income: 0 };
    const field = line.direction === 'income' ? 'income' : 'expenses';
    totals.set(id, { ...total, [field]: round(total[field] + line.monthly) });
  }
  return [...totals.values()].sort((a, b) => b.expenses - a.expenses || b.income - a.income);
};

const findProposal = (id: string): DemoProposal => {
  const found = proposals.find((p) => p.id === id);
  if (!found) throw new ApiError(404, 'This suggestion no longer exists');
  return found;
};

const build = (): Overview => {
  const needs = savedNeeds ?? getDefaultNeeds();
  const active = demoContracts.filter((c) => c.status === 'active');
  const everyone = allPeople();
  const isShared = (name?: string) => !name?.trim() || everyone.some((p) => p.shared && same(p.name, name));
  const sorted = active.map((contract) => {
    const suggestion = suggestions[contract.id];
    return {
      contract,
      confirmed: contract.needs !== undefined,
      needs: (contract.needs ?? suggestion?.needs ?? []).filter((id) => needs.some((n) => n.id === id)),
      coversEveryone: contract.needs === undefined && !!suggestion?.coversEveryone,
      direction: (isIncome(contract) ? 'income' : (contract.direction ?? suggestion?.direction ?? 'expense')) as Direction,
    };
  });

  const cellFor = (row: Need, who: Person | null): CoverageCell => {
    const person = who?.name ?? null;
    const hits = sorted
      .filter((e) => e.needs.includes(row.id))
      .map((e) => {
        const { familyMember, coveredPersons = [], draft } = e.contract;
        const own = person === null || same(familyMember, person);
        const covers = own || coveredPersons.some((name) => same(name, person)) ||
          (who?.type !== 'pet' && (isShared(familyMember) || e.coversEveryone || coveredPersons.some(isShared)));
        return { id: e.contract.id, own, covers, sure: e.confirmed && !draft };
      })
      .filter((hit) => hit.covers);
    const sure = hits.filter((hit) => hit.sure);
    let status: CoverageCell['status'];
    if (sure.length > 0) status = sure.some((hit) => hit.own) ? 'covered' : 'shared';
    else status = marks.get(markKey(row.id, person)) ?? (hits.length > 0 ? 'to-confirm' : row.importance === 'optional' || who?.type === 'pet' || (who?.type === 'child' && ['disability', 'retirement'].includes(row.id)) ? 'none' : 'gap');
    return { person, status, contractIds: hits.map((hit) => hit.id) };
  };
  const openEntries = demoFinder.list('open');
  const rows = needs.map((row) => ({
    ...row,
    cells: row.scope === 'household' ? [cellFor(row, null)] : everyone.filter((p) => !p.shared).map((p) => cellFor(row, p)),
    missingCandidateIds: openEntries.filter((e) => row.id === 'contents' && e.subjects.includes('Household insurance')).map((e) => e.id),
  }));
  const relevant = rows.filter((row) => row.importance !== 'optional').flatMap((row) => row.cells);

  const lines = sorted
    .filter(({ contract }) => contract.amount)
    .map(({ contract, direction }) => ({
      contractId: contract.id, currency: contract.currency, monthly: round(getMonthlyAmount(contract)), direction,
      category: contract.category, person: contract.familyMember ?? null,
    }));
  const totals = [...new Set(lines.map((l) => l.currency))].map((currency) => {
    const sum = (direction: Direction) =>
      round(lines.filter((l) => l.currency === currency && l.direction === direction).reduce((total, l) => total + l.monthly, 0));
    return { currency, expenses: sum('expense'), income: sum('income'), net: round(sum('income') - sum('expense')) };
  });

  const deadlines: Deadline[] = active.flatMap(({ id, name, terms }): Deadline[] => {
    if (terms?.noticeValue === undefined || !terms.noticeUnit) return [];
    const base = { contractId: id, contractName: name, cancelBy: null, endsOn: null, anyTime: false, overdue: false };
    if (!terms.termEnd) return [{ ...base, anyTime: true }];
    const days = terms.noticeValue * { days: 1, weeks: 7, months: 30 }[terms.noticeUnit];
    const cancelBy = new Date(Date.parse(terms.termEnd) - days * DAY).toISOString().slice(0, 10);
    return [cancelBy < isoIn(0) ? { ...base, endsOn: terms.termEnd, overdue: true } : { ...base, cancelBy, endsOn: terms.termEnd }];
  });
  deadlines.sort((a, b) => (a.cancelBy ?? '9').localeCompare(b.cancelBy ?? '9'));

  const items: AttentionItem[] = [];
  if (openEntries.length > 0) items.push({ id: `missing-${openEntries.length}`, type: 'missing-contracts', priority: 1, count: openEntries.length });
  for (const { contractId, contractName, cancelBy } of deadlines) {
    if (cancelBy && cancelBy <= isoIn(90)) items.push({ id: `cancel-${contractId}`, type: 'cancel-soon', priority: 1, contractId, contractName, date: cancelBy });
  }
  for (const { fields, ...p } of proposals) {
    const contract = active.find((c) => c.id === p.contractId);
    if (!contract) continue;
    const current = Object.fromEntries(fields.map((field) => [field, contract[field]])) as Partial<Contract>;
    items.push({
      id: p.id, type: p.kind, priority: p.kind === 'terms' ? 3 : p.kind === 'ended' ? 2 : 1, contractId: contract.id, contractName: contract.name,
      documentId: p.documentId, paperlessUrl: p.paperlessUrl, date: p.documentDate, proposal: { ...p, current },
    });
  }
  for (const contract of active) {
    const base = { contractId: contract.id, contractName: contract.name, priority: 3 as const };
    if (contract.draft || contract.needsMoreInfo) items.push({ id: `incomplete-${contract.id}`, type: 'incomplete', ...base });
    if (['demo-spotify', 'demo-power'].includes(contract.id)) items.push({ id: `none-${contract.id}`, type: 'no-documents', ...base });
  }
  items.sort((a, b) => a.priority - b.priority);

  return {
    attention: items.filter((item) => !dismissed.has(item.id)),
    dismissed: items.filter((item) => dismissed.has(item.id)),
    money: {
      totals: totals.sort((a, b) => b.expenses - a.expenses),
      byCategory: splitMoney(lines, 'category'),
      byPerson: splitMoney(lines, 'person'),
      contracts: lines,
      withoutAmount: active.filter((c) => !c.amount).map((c) => c.id),
    },
    coverage: {
      people: everyone,
      needs: rows,
      covered: relevant.filter((c) => c.status !== 'gap' && c.status !== 'to-confirm').length,
      toConfirm: relevant.filter((c) => c.status === 'to-confirm').length,
      gaps: relevant.filter((c) => c.status === 'gap').length,
      otherContractIds: sorted.filter((e) => e.needs.length === 0).map((e) => e.contract.id),
    },
    assignments: sorted
      .filter((e) => !e.confirmed)
      .map(({ contract, needs: ids, coversEveryone, direction }) => ({
        contractId: contract.id, contractName: contract.name, person: contract.familyMember ?? null,
        analysed: !!suggestions[contract.id], needs: ids, coversEveryone, direction,
      })),
    deadlines,
    analysis: {
      configured: true, model: MODEL, error: null, running: running && { ...running }, lastRun, pending: pending.length, usage: { ...usage }, failures: [...failures],
    },
  };
};

const change = (id: string, changes: Partial<Contract>): Contract => {
  const index = demoContracts.findIndex((c) => c.id === id);
  if (index === -1) throw new ApiError(409, 'The contract no longer exists');
  demoContracts[index] = { ...demoContracts[index], ...changes };
  return demoContracts[index];
};

export const demoOverview = {
  get: build,

  start(scope: AnalysisRun['scope']): void {
    if (running) throw new ApiError(409, 'A run is already active');
    running = {
      scope, model: MODEL, startedAt: new Date().toISOString(), total: scope === 'failed' ? failures.length : pending.length + 2, done: 0, failed: 0, costUsd: 0,
    };
    timer = setInterval(() => {
      if (!running) return;
      if (running.done >= running.total) return finish();
      running.done++;
      running.costUsd = (running.costUsd ?? 0) + 0.001;
      usage.costUsd += 0.001;
      if (scope === 'failed') {
        failures = failures.slice(1);
        return;
      }
      const next = pending.shift();
      if (next) proposals.push(next);
      suggestions['demo-gym'] = { needs: [], coversEveryone: false, direction: 'expense' };
    }, STEP_MS);
  },

  stop: finish,

  accept(id: string, correction: Correction): Contract {
    const { contractId, proposed } = findProposal(id);
    const contract = change(contractId, { ...proposed, ...correction, updatedAt: new Date().toISOString() });
    proposals = proposals.filter((p) => p.id !== id);
    return contract;
  },

  reject(id: string): void {
    findProposal(id);
    proposals = proposals.filter((p) => p.id !== id);
  },

  dismiss(id: string, hide: boolean): void {
    if (hide) dismissed.add(id);
    else dismissed.delete(id);
  },

  classify(items: Classification[]): { saved: string[]; missing: string[] } {
    const known = items.filter((item) => demoContracts.some((c) => c.id === item.contractId));
    for (const { contractId, ...changes } of known) change(contractId, changes);
    return { saved: known.map((i) => i.contractId), missing: items.filter((i) => !known.includes(i)).map((i) => i.contractId) };
  },

  mark(needId: string, person: string | null, mark: CellMark | null): void {
    if (mark) marks.set(markKey(needId, person), mark);
    else marks.delete(markKey(needId, person));
  },

  configure(settings: OverviewSettings): void {
    if (settings.needs !== undefined) savedNeeds = settings.needs;
    if (settings.people) people = settings.people;
  },
};
