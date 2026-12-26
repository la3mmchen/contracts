import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { addMonths, nextDeadline } from '../src/overview/deadlines';
import { DEFAULT_NEEDS, listPeople, localizeNeeds } from '../src/overview/needs';
import { buildOverview, contractDocuments } from '../src/overview/overview';
import { buildProposals } from '../src/overview/proposals';
import type { Overview as OverviewType, OverviewOptions } from '../src/overview/service';
import type { Facts, OverviewState, Person } from '../src/overview/types';

const TODAY = '2026-12-24';
const facts = (extra: Partial<Facts> = {}): Facts => ({
  termEnd: null, noticeValue: null, noticeUnit: null, noticeTo: null, renewalMonths: null, termsQuote: null,
  amount: null, previousAmount: null, currency: null, frequency: null, validFrom: null, amountQuote: null,
  ended: false, endsOn: null, endedQuote: null, ...extra,
});
const contract = (id: string, extra: any = {}): any => ({
  id, contractId: id, name: id, company: 'Co', status: 'active', category: 'other', amount: 10, currency: 'EUR',
  frequency: 'monthly', startDate: '2020-01-01', contactInfo: {}, createdAt: '', updatedAt: '', ...extra,
});
const doc = (documentId: number, created: string, extra: Partial<Facts>, role: any = 'contract'): any => ({
  contractId: 'c', documentId, title: `Doc ${documentId}`, created, role, facts: facts(extra),
});
const emptyState = (extra: Partial<OverviewState> = {}): OverviewState => ({
  marks: {}, dismissed: {}, assignments: {}, needsForMissing: {}, facts: {}, decisions: {},
  usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 }, ...extra,
});
const overviewOf = (contracts: any[], extra: any = {}) =>
  buildOverview({ contracts, documents: new Map(), candidates: [], needs: DEFAULT_NEEDS, state: emptyState(), today: TODAY, ...extra });

// ---- Deadlines ----

test('months: end of month stays end of month, leap years', () => {
  assert.equal(addMonths('2026-06-30', 6), '2026-12-31');
  assert.equal(addMonths('2027-05-31', -3), '2027-02-28');
  assert.equal(addMonths('2028-05-30', -3), '2028-02-29');
  assert.equal(addMonths('2026-01-15', -1), '2025-12-15');
});

test('next chance to cancel', () => {
  const notice = { noticeValue: 3, noticeUnit: 'months' as const };
  const next = (terms: any) => nextDeadline(terms, TODAY);
  assert.deepEqual(next({ ...notice, noticeTo: 'term-end', termEnd: '2027-06-30' }), { cancelBy: '2027-03-31', endsOn: '2027-06-30', anyTime: false, overdue: false });
  // The term is over: move on by the renewal period, also if only the deadline has passed.
  assert.equal(next({ ...notice, termEnd: '2020-03-01', renewalMonths: 12 })!.endsOn, '2028-03-01');
  assert.equal(next({ ...notice, termEnd: '2027-04-01', renewalMonths: 12 })!.cancelBy, '2027-01-01');
  assert.equal(next({ ...notice, termEnd: '2026-12-31', renewalMonths: 12 })!.endsOn, '2027-12-31');
  assert.equal(next({ ...notice, termEnd: '2020-03-01', renewalMonths: 0 })!.anyTime, true);
  assert.equal(next({ ...notice, termEnd: '2020-03-01' })!.overdue, true);
  assert.equal(next({ ...notice, noticeTo: 'year-end' })!.cancelBy, '2027-09-30');
  assert.equal(next({ noticeValue: 14, noticeUnit: 'days', noticeTo: 'month-end' })!.anyTime, true);
  assert.equal(next({ noticeValue: 2, noticeUnit: 'weeks', termEnd: '2027-01-31' })!.cancelBy, '2027-01-17');
  assert.equal(next({ termEnd: '2027-01-31' }), null);
  assert.equal(next(undefined), null);
});

// ---- Proposals ----

const propose = (c: any, docs: any[], decisions: any = {}, linked: number[] = []) => buildProposals(c, docs, decisions, new Set(linked));

test('price: the newest document counts, periods are converted', () => {
  const c = contract('c');
  const old = doc(1, '2025-01-01', { amount: 8, frequency: 'monthly' });
  assert.deepEqual(propose(c, [old, doc(2, '2026-01-01', { amount: 120, frequency: 'yearly', currency: 'EUR' })]), []);
  const [proposal] = propose(c, [old, doc(3, '2026-06-01', { amount: 12, frequency: 'monthly', previousAmount: 10 })], {}, [3]);
  assert.deepEqual([proposal.kind, proposal.documentId, proposal.monthlyChange, proposal.linkConfirmed], ['price', 3, 2, true]);
  assert.deepEqual(proposal.proposed, { amount: 12, frequency: 'monthly', currency: 'EUR' });
  // Rejected: no fallback to an even older price.
  assert.deepEqual(propose(c, [old, doc(3, '2026-06-01', { amount: 12, frequency: 'monthly' })], { 'c|3|price': { status: 'rejected' } }), []);
  assert.deepEqual(propose(c, [doc(4, '2026-06-01', { amount: 12 })]), []);
});

test('terms: a rejected document makes room for the next, known terms are quiet', () => {
  const older = doc(1, '2024-01-01', { noticeValue: 1, noticeUnit: 'months', noticeTo: 'month-end' });
  const newer = doc(2, '2025-01-01', { noticeValue: 3, noticeUnit: 'months', noticeTo: 'term-end', termEnd: '2026-01-01' });
  assert.equal(propose(contract('c'), [older, newer])[0].documentId, 2);
  assert.equal(propose(contract('c'), [older, newer], { 'c|2|terms': { status: 'rejected' } })[0].documentId, 1);
  assert.deepEqual(propose(contract('c'), [older, newer], { 'c|2|terms': { status: 'accepted' } }), []);
  const terms = { noticeValue: 3, noticeUnit: 'months', noticeTo: 'term-end', termEnd: '2026-01-01', renewalMonths: 12 };
  assert.deepEqual(propose(contract('c', { terms }), [newer]), []);
});

test('ended: not if there is later mail about the contract', () => {
  const end = doc(1, '2026-01-01', { ended: true, endsOn: '2026-03-31' }, 'cancellation');
  assert.deepEqual(propose(contract('c'), [end])[0].proposed, { status: 'cancelled', endDate: '2026-03-31' });
  assert.equal(propose(contract('c'), [end, doc(2, '2026-03-01', {}, 'invoice')]).length, 1);
  assert.equal(propose(contract('c'), [end, doc(2, '2026-05-01', {}, 'invoice')]).length, 0);
});

// ---- Page ----

test('income is not a cost', () => {
  const { money } = overviewOf([
    contract('a', { amount: 1200, frequency: 'yearly' }), contract('b', { amount: 30, direction: 'income' }),
    contract('c', { amount: 5 }), contract('d', { amount: 0 }), contract('e', { status: 'closed' }), contract('f', { amount: 7, currency: 'USD' }),
  ], { state: emptyState({ assignments: { c: { needs: [], coversEveryone: false, direction: 'income', version: 1, basis: '' } } }) });
  assert.deepEqual(money.totals, [
    { currency: 'EUR', expenses: 100, income: 35, net: -65 }, { currency: 'USD', expenses: 7, income: 0, net: -7 },
  ]);
  assert.deepEqual(money.withoutAmount, ['d']);
});

test('coverage per person: own, shared, suggested, marked, gap', () => {
  const contracts = [
    contract('health', { familyMember: 'Ann', needs: ['health'] }),
    contract('liability', { familyMember: 'ann', needs: ['liability'], coveredPersons: ['Bob'] }),
    contract('home', { familyMember: 'gemeinsam', needs: ['electricity', 'legal'] }),
    contract('maybe', { familyMember: 'Bob' }), contract('draft', { familyMember: 'Bob', needs: ['health'], draft: true }),
    contract('misc', { familyMember: 'Cid', needs: [] }),
  ];
  const { coverage, assignments } = overviewOf(contracts, {
    state: emptyState({
      marks: { 'disability|cid': 'not-needed' },
      assignments: { maybe: { needs: ['disability', 'removed-need'], coversEveryone: false, direction: 'expense', version: 1, basis: '' } },
    }),
  });
  const cell = (id: string, person: string | null) => coverage.needs.find((n) => n.id === id)!.cells.find((c) => c.person?.toLowerCase() === person?.toLowerCase())?.status;
  assert.deepEqual(['Ann', 'Bob', 'Cid'].map((p) => cell('health', p)), ['covered', 'to-confirm', 'gap']);
  assert.deepEqual(['Ann', 'Bob', 'Cid'].map((p) => cell('liability', p)), ['covered', 'shared', 'gap']);
  assert.deepEqual(['Ann', 'Bob', 'Cid'].map((p) => cell('disability', p)), ['gap', 'to-confirm', 'not-needed']);
  assert.deepEqual([cell('electricity', null), cell('internet', null), cell('heating', null)], ['covered', 'gap', 'none']);
  assert.deepEqual(coverage.otherContractIds, ['misc']);
  assert.deepEqual(assignments.map((a) => [a.contractId, a.needs]), [['maybe', ['disability']]]);
  assert.deepEqual(listPeople(contracts).filter((p) => p.shared).map((p) => p.name), ['gemeinsam']);
});

test('children and pets have fewer gaps', () => {
  const contracts = [
    contract('family', { familyMember: 'gemeinsam', needs: ['liability'] }), contract('vet', { familyMember: 'Cat', needs: ['health'] }),
    contract('own', { familyMember: 'Kid', needs: ['retirement'] }),
  ];
  const statuses = (people: Person[]) => {
    const { coverage } = overviewOf(contracts, { state: emptyState({ people }) });
    return Object.fromEntries(['Ann', 'Kid', 'Cat'].map((name) => [
      name, ['health', 'liability', 'disability', 'retirement'].map((id) => coverage.needs.find((n) => n.id === id)!.cells.find((c) => c.person === name)?.status),
    ]));
  };
  const people = ['Ann', 'Kid', 'Cat'].map((name) => ({ name, shared: false }));
  assert.deepEqual(statuses(people), {
    Ann: ['gap', 'shared', 'gap', 'gap'], Kid: ['gap', 'shared', 'gap', 'covered'], Cat: ['covered', 'shared', 'gap', 'gap'],
  });
  const typed: Person[] = [people[0], { ...people[1], type: 'child' }, { ...people[2], type: 'pet' }];
  assert.deepEqual(statuses(typed), {
    Ann: ['gap', 'shared', 'gap', 'gap'], Kid: ['gap', 'shared', 'none', 'covered'], Cat: ['covered', 'none', 'none', 'none'],
  });
});

test('attention list, dismissing is per document', () => {
  const contracts = [
    contract('soon', { terms: { noticeValue: 1, noticeUnit: 'months', termEnd: '2027-02-28' } }),
    contract('quiet'), contract('gone', { status: 'cancelled', endDate: '2026-01-31' }), contract('gone2', { status: 'closed' }),
  ];
  const record = (documentId: number, contractId: string, created: string, check?: string): any => ({
    documentId, document: { title: 't', created }, result: { kind: 'link', contractId, role: 'invoice', check },
  });
  const build = (records: any[], state = emptyState()) =>
    overviewOf(contracts, { documents: contractDocuments(contracts, records, []), state, candidates: [{ id: 'x' }] });
  const records = [
    record(1, 'soon', '2026-12-01'), record(2, 'quiet', '2024-01-01'), record(3, 'gone', '2026-05-01'),
    record(4, 'gone2', '2026-05-01', 'two-contracts-possible'), record(5, 'quiet', '2026-11-01', 'number-and-ai-disagree'),
  ];
  const { attention } = build(records);
  assert.deepEqual(attention.map((i) => [i.type, i.contractId]), [
    ['missing-contracts', undefined], ['mail-after-end', 'gone'], ['cancel-soon', 'soon'], ['silent', 'quiet'],
  ]);
  const mail = attention.find((i) => i.type === 'mail-after-end')!;
  const dismissed = emptyState({ dismissed: { [mail.id]: 'x' } });
  assert.equal(build(records, dismissed).attention.some((i) => i.type === 'mail-after-end'), false);
  assert.equal(build(records, dismissed).dismissed.length, 1);
  assert.equal(build([...records, record(6, 'gone', '2026-07-01')], dismissed).attention.some((i) => i.type === 'mail-after-end'), true);
});

// ---- With storage ----

let root: string;
let dir: string;
let modules: any;
let records: any[];
let answers: Map<number, any>;
let calls: string[];
const open: OverviewType[] = [];

const build = (options: Partial<OverviewOptions> = {}): OverviewType => {
  const overview = new modules.Overview({
    dir,
    matcher: {
      list: async (status: string) => records.filter((r) => r.status === status),
      getRecord: async (id: number) => records.find((r) => r.documentId === id),
      accept: async (suggestionId: string, { contractId }: any) => {
        const found = records.find((r) => r.suggestionId === suggestionId);
        found.status = 'accepted';
        await modules.contractService.linkDocument(contractId, found.documentId, 'contract', 'ai');
      },
    },
    finder: { list: async () => [] },
    source: { reset() {}, getDocument: async (id: number) => ({ id, title: `T${id}`, created: '2026-06-01', content: '' }) },
    assign: async (items: any[]) => {
      calls.push(`assign ${items.length}`);
      return { results: items.map(() => ({ needs: ['internet'], coversEveryone: false, direction: 'expense' })), usage: { inputTokens: 10, outputTokens: 1 } };
    },
    read: async (document: any) => {
      calls.push(`doc ${document.id}`);
      const answer = answers.get(document.id) ?? {};
      if (answer instanceof Error) throw answer;
      return { facts: facts(answer), unverified: [], usage: { inputTokens: 1000, outputTokens: 100 } };
    },
    model: 'mistral-small-latest', auto: false, intervalMinutes: 60, ...options,
  });
  open.push(overview);
  return overview;
};
const run = async (overview: OverviewType, scope: any = 'new') => {
  calls = [];
  await overview.start({ scope });
  await overview.idle();
  return (await overview.get()).analysis.lastRun!;
};
const suggestion = (documentId: number, contractId: string, role = 'contract', created = '2026-06-01', check?: string): any => ({
  documentId, suggestionId: `s${documentId}`, status: 'open', contentHash: `h${documentId}`,
  document: { title: `T${documentId}`, created, correspondent: null, documentType: null }, result: { kind: 'link', contractId, role, check },
});
const create = async (name: string, extra: any = {}) =>
  (await modules.contractService.createContract({ contractId: name, name, company: 'Co', amount: 10, ...extra })).contract;

before(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'overview-test-'));
  process.env.CONTRACTS_DATA_DIR = root;
  modules = {
    ...(await import('../src/overview/service')), ...(await import('../src/services/contractService')),
    ...(await import('../src/matcher/mistral')), ...(await import('../src/routes/overview')), ...(await import('../src/overview/ask')),
  };
});
beforeEach(async () => {
  await fs.rm(path.join(root, 'contracts'), { recursive: true, force: true });
  dir = path.join(await fs.mkdtemp(path.join(root, 'run-')), 'overview');
  records = [];
  answers = new Map();
  calls = [];
});
after(async () => {
  for (const overview of open) await overview.shutdown();
  await fs.rm(root, { recursive: true, force: true });
});

test('reads the newest documents per contract once, skips flagged and ended', async () => {
  const c = await create('a');
  const ended = await create('b', { status: 'closed' });
  records = [
    ...[1, 2, 3, 4].map((n) => suggestion(n, c.id, 'contract', `202${n}-01-01`)),
    suggestion(5, c.id, 'invoice'), suggestion(6, c.id, 'other'), suggestion(7, c.id, 'price-change', '2026-01-01', 'two-contracts-possible'),
    suggestion(8, ended.id),
  ];
  let overview = build();
  assert.equal((await overview.get()).analysis.pending, 4);
  assert.equal((await run(overview)).done, 4);
  assert.deepEqual([...calls].sort(), ['assign 1', 'doc 2', 'doc 3', 'doc 4', 'doc 5']);
  overview = build(); // restart
  await run(overview);
  assert.deepEqual(calls, []);
  records[4].contentHash = 'changed';
  await run(overview);
  assert.deepEqual(calls, ['doc 5']);
  assert.equal((await fs.stat(path.join(dir, 'state.json'))).mode & 0o777, 0o600);
});

test('accept a price: changes the contract and links the document', async () => {
  const c = await create('a');
  records = [suggestion(1, c.id, 'price-change')];
  answers.set(1, { amount: 12, frequency: 'monthly', currency: 'EUR' });
  const overview = build();
  await run(overview);
  const [proposal] = (await overview.get()).proposals;
  assert.equal(proposal.linkConfirmed, false);
  await assert.rejects(overview.accept(proposal.id, { name: 'x' }), { status: 400 });
  const updated = await overview.accept(proposal.id, { amount: 12.5 });
  assert.deepEqual([updated.amount, updated.documents!.length, records[0].status], [12.5, 1, 'accepted']);
  assert.deepEqual((await overview.get()).proposals, []);
  await assert.rejects(overview.accept(proposal.id), { status: 404 });
});

test('built-in needs are translated both ways, own wording is kept', () => {
  const german = localizeNeeds(DEFAULT_NEEDS, 'de');
  assert.deepEqual(german.map((n) => n.id), DEFAULT_NEEDS.map((n) => n.id));
  assert.deepEqual([german[1].label, german[1].group], ['Privathaftpflicht', 'Versicherungen']);
  assert.deepEqual(localizeNeeds(german, 'en'), DEFAULT_NEEDS);
  assert.deepEqual(localizeNeeds(german, 'de'), german);
  const english = new Set(DEFAULT_NEEDS.map((n) => n.group));
  assert.equal(german.some((n) => english.has(n.group)), false);
  const own = { ...DEFAULT_NEEDS[0], label: 'My health', hint: 'mine' };
  assert.deepEqual(localizeNeeds([own], 'de')[0], { ...own, group: 'Versicherungen' });
});

test('confirming needs, people and settings', async () => {
  const c = await create('a', { familyMember: 'Ann' });
  const overview = build();
  await run(overview);
  assert.equal((await overview.get()).assignments[0].analysed, true);
  assert.deepEqual(await overview.classify([
    { contractId: c.id, needs: ['mobile'], direction: 'income', coveredPersons: ['Bob'] }, { contractId: 'nope', needs: [] },
  ]), { saved: [c.id], missing: ['nope'] });
  const stored = await modules.contractService.getContractById(c.id);
  assert.deepEqual([stored.needs, stored.direction, stored.updatedAt === c.updatedAt], [['mobile'], 'income', true]);
  await assert.rejects(overview.classify([{ contractId: c.id, needs: ['nope'] }]), { status: 400 });
  await assert.rejects(overview.mark('internet', 'Ann', 'elsewhere'), { status: 400 });
  await overview.mark('health', 'Ann', 'elsewhere');
  await overview.configure({ people: [{ name: 'Ann', shared: false }, { name: 'Kid', shared: false }] });
  let { coverage } = await overview.get();
  assert.deepEqual(coverage.needs.find((n) => n.id === 'health')!.cells.map((cell) => cell.status), ['elsewhere', 'gap']);
  await overview.mark('health', 'Ann', null);
  await overview.configure({ needs: [{ id: 'pet', label: 'Pet', group: 'G', scope: 'household', importance: 'essential' }] });
  ({ coverage } = await overview.get());
  assert.deepEqual([coverage.needs.length, coverage.gaps, coverage.otherContractIds], [1, 1, [c.id]]);
  await overview.configure({ needs: null });
  assert.equal((await overview.get()).coverage.needs.length, DEFAULT_NEEDS.length);
});

test('failures are retried, a refused key stops the run', async () => {
  const c = await create('a');
  records = [suggestion(1, c.id), suggestion(2, c.id)];
  answers.set(1, new Error('boom'));
  const overview = build();
  assert.equal((await run(overview)).failed, 1);
  assert.equal((await overview.get()).analysis.failures[0].documentId, 1);
  answers.set(1, new modules.MistralAccessError('key'));
  assert.equal((await run(overview, 'failed')).error, 'key');
  answers.delete(1);
  await run(overview);
  assert.deepEqual(calls, ['doc 1']);
  assert.equal((await overview.get()).analysis.failures.length, 0);
});

test('Mistral: strict formats, quotes are checked, long documents keep the notice passage', async () => {
  let answer: any;
  let request: any;
  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    request = JSON.parse(body);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }], usage: { prompt_tokens: 5, completion_tokens: 1 } }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const config = { apiKey: 'k', model: 'm', baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, language: 'en' as const };
  const content = `${'x '.repeat(20000)} Die Kündigungsfrist beträgt\ndrei Monate zum Ende. ${'y '.repeat(20000)}`;
  const document = { id: 1, title: 'T', created: '2026-01-01', correspondent: null, documentType: null, content };
  try {
    answer = { ...facts({ noticeValue: 3, noticeUnit: 'months', termEnd: '31.12.2026', termsQuote: 'Kündigungsfrist beträgt drei Monate', amount: -5, amountQuote: 'invented line' }) };
    const result = await modules.readFacts(document, contract('c', { notes: 'PRIVATE', familyMember: 'PRIVATE' }), config);
    assert.deepEqual([result.facts.termEnd, result.facts.amount, result.unverified], [null, null, ['price', 'ended']]);
    const sent = request.messages[1].content;
    assert.match(sent, /drei Monate/);
    assert.doesNotMatch(sent, /PRIVATE/);
    assert.ok(sent.length < 16000);
    const { schema } = request.response_format.json_schema;
    assert.deepEqual([...schema.required].sort(), Object.keys(schema.properties).sort());

    answer = { items: [{ key: 'C2', needs: ['internet', 'internet', 'invented'], coversEveryone: false, direction: 'income' }] };
    const items = [{ name: 'a', company: 'b', category: 'c' }, { name: 'd', company: 'e', category: 'f' }];
    assert.deepEqual((await modules.assignNeeds(items, DEFAULT_NEEDS, config)).results, [
      null, { needs: ['internet'], coversEveryone: false, direction: 'income' },
    ]);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

test('HTTP and log', async (t) => {
  const c = await create('SECRET-NAME');
  records = [suggestion(1, c.id, 'price-change')];
  answers.set(1, { amount: 12, frequency: 'monthly', amountQuote: 'SECRET' });
  const lines: string[] = [];
  t.mock.method(console, 'log', (line: string) => void lines.push(line));
  const express = (await import('express')).default;
  const app = express();
  app.use(express.json());
  const overview = build();
  app.use('/o', modules.createOverviewRoutes(overview));
  app.use('/off', modules.createOverviewRoutes(build({ read: null })));
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const call = async (method: string, url: string, body?: unknown) => {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${url}`, {
      method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  try {
    assert.equal((await call('GET', '/off')).body.analysis.configured, false);
    assert.equal((await call('POST', '/off/runs')).status, 503);
    assert.equal((await call('POST', '/o/runs')).status, 202);
    await overview.idle();
    const item = (await call('GET', '/o')).body.attention.find((i: any) => i.type === 'price');
    assert.match(item.proposal.paperlessUrl, /\/documents\/1\//);
    assert.equal((await call('POST', `/o/attention/${item.id}/dismiss`)).status, 204);
    assert.equal((await call('GET', '/o')).body.dismissed.length, 1);
    assert.equal((await call('POST', `/o/attention/${item.id}/dismiss`, { dismissed: false })).status, 204);
    assert.equal((await call('POST', `/o/proposals/${item.id}/accept`, { amount: -1 })).status, 400);
    assert.equal((await call('POST', `/o/proposals/${item.id}/accept`, { id: 'other' })).status, 400);
    assert.equal((await call('POST', '/o/proposals/0000000000000000/reject')).status, 404);
    assert.equal((await call('POST', `/o/proposals/${item.id}/reject`)).status, 204);
    assert.equal((await call('POST', '/o/marks', { needId: 'internet', person: null, mark: 'not-needed' })).status, 204);
    assert.equal((await call('POST', '/o/classify', { items: [{ contractId: '../../x', needs: [] }] })).body.missing.length, 1);
    const need = { id: 'a', label: 'A', group: 'G', scope: 'person', importance: 'optional' };
    assert.equal((await call('PUT', '/o/settings', { needs: [need, need] })).status, 400);
    assert.equal((await call('PUT', '/o/settings', { needs: [need] })).body.coverage.needs.length, 1);
    assert.ok(lines.length > 0);
    assert.doesNotMatch(lines.join('\n'), /SECRET/);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
