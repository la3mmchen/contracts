import type { Contract } from '@/types/contract';
import { ApiError } from './api';
import { upsertDemoLink } from './demoDocuments';
import type {
  Candidate,
  CandidateDocument,
  CandidateStatus,
  FinderRunRequest,
  FinderRunSummary,
  FinderStatus,
  NewContractInput,
} from './finderService';
import { smartApi } from './smartApi';

// A pretend contract finder for demo mode, with invented entries.
const MODEL = 'demo-model';
const STEP_MS = 700;
const COST_PER_DOCUMENT = 0.001;

type DemoDocument = Pick<CandidateDocument, 'documentId' | 'title' | 'created' | 'reason'> & Partial<CandidateDocument>;
type Entry = Omit<Candidate, 'subjects' | 'references' | 'firstSeen' | 'lastSeen' | 'amount' | 'currency'>;

const entry = (
  base: Pick<Entry, 'id' | 'provider' | 'category' | 'activity' | 'frequency'> & Partial<Entry>,
  documents: DemoDocument[],
): Entry => ({
  status: 'open',
  strength: 'strong',
  similarContractIds: [],
  ...base,
  documents: documents.map((d) => ({
    correspondent: base.provider,
    subject: null,
    signal: 'recurring-invoice',
    amount: null,
    currency: d.amount ? 'EUR' : null,
    reference: null,
    paperlessUrl: '#demo',
    ...d,
  })),
});

const entries: Entry[] = [
  entry({ id: 'demo-f1', provider: 'Example Insurance', category: 'insurance', activity: 'active', frequency: 'yearly' }, [
    { documentId: 1501, title: 'Household insurance: premium 2026', created: '2026-11-15', subject: 'Household insurance', amount: 84.5, reference: 'HH-000111', reason: 'Premium notice for the coming year.' },
    { documentId: 1502, title: 'Liability insurance: premium 2026', created: '2026-10-02', subject: 'Liability insurance', amount: 61.2, reference: 'PL-000222', reason: 'Premium notice with a policy number.' },
    { documentId: 1503, title: 'Household insurance: premium 2025', created: '2025-11-14', subject: 'Household insurance', amount: 81.9, reference: 'HH-000111', reason: 'Premium notice for the coming year.' },
    { documentId: 1504, title: 'Your liability policy', created: '2024-10-01', subject: 'Liability insurance', signal: 'contract', reference: 'PL-000222', reason: 'Policy with start date and cancellation period.' },
  ]),
  entry(
    { id: 'demo-f2', provider: 'Deutsche Telekom', category: 'telecom', activity: 'active', frequency: 'monthly', similarContractIds: ['demo-internet'] },
    [
      { documentId: 1511, title: 'Mobile phone invoice November', created: '2026-11-05', subject: 'Mobile plan', amount: 19.95, reason: 'Monthly invoice with a customer number.' },
      { documentId: 1512, title: 'Mobile phone invoice October', created: '2026-10-05', subject: 'Mobile plan', amount: 19.95, reason: 'Monthly invoice with a customer number.' },
    ],
  ),
  entry({ id: 'demo-f3', provider: 'Example Sports Club', category: 'membership', activity: 'active', frequency: 'unknown', strength: 'weak' }, [
    { documentId: 1521, title: 'Invitation to the general meeting', created: '2026-09-01', signal: 'other', reason: 'Addressed to members, but names no fee.' },
  ]),
  entry({ id: 'demo-f4', provider: 'Example Magazine', category: 'subscription', activity: 'unclear', frequency: 'quarterly' }, [
    { documentId: 1531, title: 'Subscription invoice', created: '2024-12-10', subject: 'Magazine subscription', amount: 24, reason: 'Quarterly invoice for a subscription.' },
  ]),
  entry({ id: 'demo-f5', provider: 'Example Energy', category: 'energy', activity: 'terminated', frequency: 'monthly' }, [
    { documentId: 1541, title: 'Confirmation of your cancellation', created: '2026-03-20', subject: 'Electricity', signal: 'termination', reason: 'The supplier confirms the end of the contract.' },
    { documentId: 1542, title: 'Electricity: annual statement', created: '2026-01-12', subject: 'Electricity', amount: 58, reason: 'Statement with a new monthly payment.' },
  ]),
];

/** Added one by one by a demo run. */
const pending: Entry[] = [
  entry({ id: 'demo-f6', provider: 'Example Car Club', category: 'mobility', activity: 'active', frequency: 'yearly' }, [
    { documentId: 1551, title: 'Your membership fee', created: '2026-08-11', subject: 'Breakdown cover', amount: 54, reason: 'Yearly fee with a member number.' },
  ]),
  entry({ id: 'demo-f7', provider: 'Example Music School', category: 'education', activity: 'active', frequency: 'monthly' }, [
    { documentId: 1561, title: 'Lesson plan and fees', created: '2026-07-01', subject: 'Piano lessons', amount: 72, signal: 'contract', reason: 'Names a monthly fee and a cancellation period.' },
  ]),
];

const ORDER = ['active', 'unclear', 'terminated', 'old'];
let failures = [{ documentId: 1571, message: 'Mistral API error: 429', at: '2026-12-18T09:03:00.000Z', attempts: 1 }];
let running: FinderRunSummary | null = null;
let timer: ReturnType<typeof setInterval> | undefined;
const usage = { inputTokens: 60000, outputTokens: 4000, costUsd: 0.03 };
let lastRun: FinderRunSummary = {
  scope: 'new',
  months: 36,
  model: MODEL,
  startedAt: '2026-12-18T09:00:00.000Z',
  finishedAt: '2026-12-18T09:04:00.000Z',
  total: 30,
  done: 30,
  found: 10,
  failed: 1,
  costUsd: 0.03,
};

const unique = (values: (string | null)[]) => [...new Set(values.filter((v): v is string => !!v))];

const toCandidate = (e: Entry): Candidate => {
  const priced = e.documents.find((d) => d.amount !== null);
  return {
    ...e,
    documents: [...e.documents],
    subjects: unique(e.documents.map((d) => d.subject)),
    references: unique(e.documents.map((d) => d.reference)),
    firstSeen: e.documents[e.documents.length - 1].created,
    lastSeen: e.documents[0].created,
    amount: priced?.amount ?? null,
    currency: priced?.currency ?? null,
  };
};

const find = (id: string): Entry => {
  const found = entries.find((e) => e.id === id);
  if (!found) throw new ApiError(404, 'This entry no longer exists');
  return found;
};

const finish = () => {
  clearInterval(timer);
  if (running) lastRun = { ...running, finishedAt: new Date().toISOString() };
  running = null;
};

/** Links the documents and takes them off the list; the rest of the entry stays. */
const moveDocuments = (e: Entry, contractId: string, documentIds: number[]) => {
  for (const d of e.documents.filter((doc) => documentIds.includes(doc.documentId))) {
    upsertDemoLink(contractId, {
      documentId: d.documentId,
      role: d.signal === 'recurring-invoice' ? 'invoice' : d.signal === 'termination' ? 'cancellation' : d.signal,
      source: 'manual',
      linkedAt: new Date().toISOString(),
      state: 'ok',
      document: {
        id: d.documentId,
        title: d.title,
        created: d.created,
        correspondent: d.correspondent,
        documentType: null,
        paperlessUrl: '#demo',
        downloadUrl: '#demo',
      },
    });
  }
  e.documents = e.documents.filter((d) => !documentIds.includes(d.documentId));
  if (e.documents.length === 0) entries.splice(entries.indexOf(e), 1);
};

export const demoFinder = {
  status(): FinderStatus {
    const open = entries.filter((e) => e.status === 'open');
    return {
      configured: true,
      model: MODEL,
      months: (running ?? lastRun).months ?? 14,
      error: null,
      running: running && { ...running },
      lastRun,
      counts: {
        pending: pending.length,
        bankStatements: 4,
        open: open.length,
        active: open.filter((e) => e.activity === 'active').length,
        failed: failures.length,
      },
      usage: { ...usage },
      failures,
    };
  },

  list: (status: CandidateStatus): Candidate[] =>
    entries
      .filter((e) => e.status === status)
      .map(toCandidate)
      .sort((a, b) => ORDER.indexOf(a.activity) - ORDER.indexOf(b.activity) || Number(a.strength === 'weak') - Number(b.strength === 'weak')),

  start({ scope, months }: FinderRunRequest): void {
    if (running) throw new ApiError(409, 'A run is already active');
    const total = scope === 'new' ? pending.length : scope === 'failed' ? failures.length : 0;
    const run: FinderRunSummary = {
      scope,
      months,
      model: MODEL,
      startedAt: new Date().toISOString(),
      total,
      done: 0,
      found: 0,
      failed: 0,
      costUsd: 0,
    };
    running = run;
    timer = setInterval(() => {
      if (run.done >= total) return finish();
      if (scope === 'failed') failures = [];
      const next = scope === 'new' ? pending.shift() : undefined;
      if (next) {
        entries.push(next);
        run.found++;
      }
      run.costUsd = (run.costUsd ?? 0) + COST_PER_DOCUMENT;
      usage.costUsd += COST_PER_DOCUMENT;
      run.done++;
      if (run.done === total) finish();
    }, STEP_MS);
  },

  stop: finish,

  async createContract(id: string, input: NewContractInput): Promise<Contract> {
    const e = find(id);
    const documents = e.documents.filter((d) => input.documentIds.includes(d.documentId));
    const priced = documents.find((d) => d.amount !== null);
    const { contract } = await smartApi.createContract({
      contractId: `finder-${documents[0].documentId}`,
      name: input.name,
      company: input.company,
      category: input.category ?? 'other',
      startDate: documents[documents.length - 1].created,
      amount: priced?.amount ?? 0,
      currency: priced?.currency ?? 'EUR',
      frequency: e.frequency === 'unknown' ? 'monthly' : e.frequency,
      reference: documents.find((d) => d.reference)?.reference ?? undefined,
      status: 'active',
      contactInfo: {},
      draft: true,
      needsMoreInfo: true,
    });
    moveDocuments(e, contract.id, input.documentIds);
    return contract;
  },

  async linkToContract(id: string, contractId: string, documentIds: number[]): Promise<Contract> {
    const e = find(id);
    const contract = await smartApi.getContract(contractId);
    moveDocuments(e, contractId, documentIds);
    return contract;
  },

  setStatus(id: string, status: CandidateStatus): void {
    find(id).status = status;
  },
};
