import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import type { Matcher as MatcherType, MatcherOptions } from '../src/matcher/matcher';
import type { MatchDocument, MatchResult } from '../src/matcher/types';

let root: string;
let modules: any;
let docs: Map<number, any>;
let answers: Map<number, Partial<MatchResult> | Error>;
let aiCalls: number[];
let candidateIds: string[][];
let duringAi: (() => Promise<unknown>) | undefined;
let storeDir: string;
let a: any;
let b: any;
const open: MatcherType[] = [];

const usage = { inputTokens: 1000, outputTokens: 100 };
const addDoc = (id: number, extra = {}) =>
  docs.set(id, {
    id, title: `Doc ${id}`, added: '2020-01-01T00:00:00Z', modified: 'm1', tags: [], documentType: null,
    created: '2020-01-01', correspondent: null, content: `text ${id}`, ...extra,
  });
const answer = (id: number, result: Partial<MatchResult> | Error) => answers.set(id, result);

const build = (options: Partial<MatcherOptions> = {}): MatcherType => {
  const matcher = new modules.Matcher({
    store: new modules.MatchStore(storeDir),
    source: {
      reset() {},
      listTags: async () => [{ id: 1, name: 'ai-processed' }, { id: 2, name: `c:${a.id.slice(0, 8)}` }],
      listDocuments: async () => [...docs.values()],
      getDocument: async (id: number) => {
        const { added, modified, tags, ...doc } = docs.get(id);
        return doc;
      },
    },
    match: async (doc: MatchDocument, contracts: any[]) => {
      aiCalls.push(doc.id);
      candidateIds.push(contracts.map((c) => c.id));
      await duringAi?.();
      const result = answers.get(doc.id) ?? { kind: 'unrelated' };
      if (result instanceof Error) throw result;
      return { result: { source: 'ai', confidence: 1, reason: 'r', ...result }, usage };
    },
    model: 'mistral-small-latest',
    auto: false,
    intervalMinutes: 60,
    ...options,
  });
  open.push(matcher);
  return matcher;
};

const run = async (matcher: MatcherType, request: any) => {
  aiCalls = [];
  candidateIds = [];
  await matcher.start(request);
  await matcher.idle();
  return (await matcher.status()).lastRun!;
};
const links = async (contract: any) =>
  ((await modules.contractService.getContractById(contract.id)).documents ?? []).map((l: any) => l.documentId);

before(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'matcher-test-'));
  process.env.CONTRACTS_DATA_DIR = root;
  modules = {
    ...(await import('../src/matcher/matcher')),
    ...(await import('../src/matcher/store')),
    ...(await import('../src/services/contractService')),
    ...(await import('../src/matcher/mistral')),
    ...(await import('../src/routes/matcher')),
  };
});

beforeEach(async () => {
  await fs.rm(path.join(root, 'contracts'), { recursive: true, force: true });
  storeDir = await fs.mkdtemp(path.join(root, 'store-'));
  docs = new Map();
  answers = new Map();
  aiCalls = [];
  candidateIds = [];
  duringAi = undefined;
  const make = async (name: string) =>
    (await modules.contractService.createContract({ contractId: name, name, company: `${name} Company` })).contract;
  a = await make('Alpha');
  b = await make('Beta');
});

after(async () => {
  for (const matcher of open) await matcher.shutdown();
  await fs.rm(root, { recursive: true, force: true });
});

test('backlog creates suggestions, changes no contract, and is not repeated', async () => {
  addDoc(1); addDoc(2); addDoc(3, { correspondent: 'Gamma' });
  answer(1, { kind: 'link', contractId: a.id, role: 'invoice' });
  answer(3, { kind: 'new-contract' });
  const matcher = build();
  const summary = await run(matcher, { scope: 'backlog' });
  assert.deepEqual([summary.link, summary.newContract, summary.unrelated, summary.failed], [1, 1, 1, 0]);
  assert.ok(summary.costUsd! > 0);
  assert.deepEqual(await links(a), []);
  const suggestions = await matcher.list('open');
  assert.deepEqual(suggestions.map((s) => s.documentId).sort(), [1, 3]);
  assert.deepEqual(suggestions.find((s) => s.documentId === 3)!.proposedFields, { name: 'Doc 3', company: 'Gamma' });
  await run(matcher, { scope: 'backlog' });
  assert.deepEqual(aiCalls, []);
});

test('accept, reject and reopen, each only once and also after a restart', async () => {
  addDoc(1); addDoc(2);
  answer(1, { kind: 'link', contractId: a.id, role: 'invoice' });
  answer(2, { kind: 'link', contractId: a.id });
  let matcher = build();
  await run(matcher, { scope: 'backlog' });
  const [one, two] = [1, 2].map(async (id) => (await matcher.getRecord(id)).suggestionId!);
  await matcher.accept(await one);
  await assert.rejects(matcher.accept(await one), { status: 409 });
  await matcher.reject(await two);
  await assert.rejects(matcher.accept(await two), { status: 409 });
  assert.deepEqual(await links(a), [1]);

  matcher = build();
  assert.equal((await matcher.getRecord(1)).status, 'accepted');
  await matcher.reopen(await two);
  await matcher.accept(await two, { contractId: b.id, role: 'other' });
  const link = (await modules.contractService.getContractById(b.id)).documents[0];
  assert.deepEqual([link.documentId, link.role, link.source], [2, 'other', 'manual']);
  assert.deepEqual(
    (await matcher.getRecord(2)).history.map((h) => h.event),
    ['matched', 'rejected', 'reopened', 'accepted']
  );
});

test('new contracts: draft from the proposal, or only a link to an existing one', async () => {
  addDoc(1); addDoc(2);
  answer(1, { kind: 'new-contract' }); answer(2, { kind: 'new-contract' });
  const matcher = build();
  await run(matcher, { scope: 'backlog' });
  const { contract } = await matcher.accept((await matcher.getRecord(1)).suggestionId!);
  assert.equal(contract!.draft, true);
  assert.deepEqual(await links(contract), [1]);
  const count = (await modules.contractService.getAllContracts()).length;
  await matcher.accept((await matcher.getRecord(2)).suggestionId!, { contractId: b.id, fields: [] });
  assert.equal((await modules.contractService.getAllContracts()).length, count);
  assert.deepEqual(await links(b), [2]);
});

test('bulk accept skips everything that needs a closer look', async () => {
  for (const id of [1, 2, 3]) addDoc(id);
  answer(1, { kind: 'link', contractId: a.id });
  answer(2, { kind: 'link', contractId: a.id, check: 'number-and-ai-disagree' });
  answer(3, { kind: 'new-contract' });
  const matcher = build();
  await run(matcher, { scope: 'backlog' });
  const ids = (await matcher.list('open')).map((s) => s.suggestionId!);
  const result = await matcher.acceptMany([...ids, '00000000-0000-4000-8000-000000000000']);
  assert.equal(result.accepted.length, 1);
  assert.equal(result.skipped.length, 3);
  assert.deepEqual(await links(a), [1]);
});

test('reprocessing keeps confirmed links and respects rejections', async () => {
  addDoc(1); addDoc(2);
  answer(1, { kind: 'link', contractId: a.id }); answer(2, { kind: 'link', contractId: a.id });
  const matcher = build();
  await run(matcher, { scope: 'backlog' });
  await matcher.accept((await matcher.getRecord(1)).suggestionId!);
  await matcher.reject((await matcher.getRecord(2)).suggestionId!);

  answer(1, { kind: 'link', contractId: b.id }); answer(2, { kind: 'link', contractId: b.id });
  await run(matcher, { scope: 'outdated', model: 'mistral-large-4-0' });
  assert.deepEqual(aiCalls, [1, 2]);
  assert.deepEqual(candidateIds[1], [b.id]);
  assert.deepEqual(await links(a), [1]);
  assert.deepEqual(await links(b), []);
  assert.equal((await matcher.getRecord(1)).result!.check, 'differs-from-link');
  assert.equal((await matcher.getRecord(1)).status, 'open');
  assert.equal((await matcher.getRecord(2)).status, 'open');

  answer(1, { kind: 'link', contractId: a.id });
  await run(matcher, { scope: 'document', documentId: 1 });
  assert.equal((await matcher.getRecord(1)).status, 'accepted');
});

test('a decision made while the AI is thinking wins', async () => {
  addDoc(1);
  answer(1, { kind: 'link', contractId: a.id });
  const matcher = build();
  await run(matcher, { scope: 'backlog' });
  const id = (await matcher.getRecord(1)).suggestionId!;
  answer(1, { kind: 'link', contractId: b.id });
  duringAi = () => matcher.accept(id);
  await run(matcher, { scope: 'document', documentId: 1 });
  const record = await matcher.getRecord(1);
  assert.deepEqual([record.status, record.suggestionId], ['accepted', id]);
});

test('automatic runs: new, changed and newly relevant documents only', async () => {
  addDoc(1); // older than the activation
  const matcher = build({ auto: true, requiredTag: 'ai-processed' });
  await matcher.startup();
  await matcher.idle();
  assert.deepEqual(aiCalls, []);
  const added = new Date(Date.now() + 1000).toISOString();
  addDoc(2, { added, tags: [1], correspondent: 'Gamma Energy' });
  addDoc(3, { added }); // not tagged yet
  await run(matcher, { scope: 'new' });
  assert.deepEqual(aiCalls, [2]);

  docs.get(2).modified = 'm2'; // e.g. a tag changed, same text
  await run(matcher, { scope: 'new' });
  assert.deepEqual(aiCalls, []);
  docs.get(2).modified = 'm3';
  docs.get(2).content = 'better OCR';
  await run(matcher, { scope: 'new' });
  assert.deepEqual(aiCalls, [2]);

  await modules.contractService.createContract({ contractId: 'other', name: 'other', company: 'Unknown' });
  await run(matcher, { scope: 'new' });
  assert.deepEqual(aiCalls, []);
  await modules.contractService.createContract({ contractId: 'gamma', name: 'gamma', company: 'Gamma' });
  await run(matcher, { scope: 'new' });
  assert.deepEqual(aiCalls, [2]);
});

test('failures: recorded, retried, and a dead service stops the run', async () => {
  for (let id = 1; id <= 9; id++) { addDoc(id); answer(id, new Error('boom')); }
  const matcher = build();
  let summary = await run(matcher, { scope: 'backlog' });
  assert.equal(summary.failed, 5);
  assert.match(summary.error!, /5 failures in a row/);
  assert.equal((await matcher.status()).counts.failed, 5);
  answers.clear();
  summary = await run(matcher, { scope: 'failed' });
  assert.equal(summary.done, 5);
  assert.equal((await matcher.status()).counts.failed, 0);

  answer(6, new modules.MistralAccessError('key'));
  summary = await run(matcher, { scope: 'backlog' });
  assert.equal(summary.error, 'key');
  assert.equal(aiCalls.length, 1);
  assert.equal((await matcher.status()).error, 'key');
});

test('an interrupted backlog continues after a restart', async () => {
  addDoc(1); addDoc(2);
  await fs.mkdir(storeDir, { recursive: true });
  await fs.writeFile(path.join(storeDir, 'state.json'), JSON.stringify({
    activeRun: { scope: 'backlog', model: 'mistral-small-latest' }, usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
  }));
  const matcher = build();
  await matcher.startup();
  await matcher.idle();
  assert.deepEqual(aiCalls, [1, 2]);
  assert.equal(JSON.parse(await fs.readFile(path.join(storeDir, 'state.json'), 'utf8')).activeRun, undefined);
});

test('no contracts at all is an error, not "unrelated"', async () => {
  addDoc(1);
  await fs.rm(path.join(root, 'contracts'), { recursive: true, force: true });
  const matcher = build();
  assert.match((await run(matcher, { scope: 'backlog' })).error!, /No contracts/);
});

test('contract tags become links, after a preview', async () => {
  addDoc(1, { tags: [2], title: 'Rechnung' }); addDoc(2, { tags: [1] });
  const matcher = build();
  assert.equal((await matcher.importTags(true)).links, 1);
  assert.deepEqual(await links(a), []);
  await matcher.importTags(false);
  assert.deepEqual(await links(a), [1]);
  assert.equal((await matcher.importTags(false)).links, 0);
  await run(matcher, { scope: 'backlog' });
  assert.deepEqual(aiCalls, [2]);
});

test('the log has ids only', async (t) => {
  addDoc(1, { title: 'SECRET-TITLE', correspondent: 'SECRET-NAME' });
  answer(1, { kind: 'link', contractId: a.id, reason: 'SECRET-REASON' });
  const lines: string[] = [];
  t.mock.method(console, 'log', (line: string) => void lines.push(line));
  await run(build(), { scope: 'backlog' });
  assert.ok(lines.some((line) => /doc 1 → link/.test(line)));
  assert.doesNotMatch(lines.join('\n'), /SECRET|Alpha/);
});

test('HTTP: shapes, validation and status codes', async () => {
  addDoc(1);
  answer(1, { kind: 'link', contractId: a.id, role: 'invoice' });
  const express = (await import('express')).default;
  const app = express();
  app.use(express.json());
  const matcher = build();
  app.use('/s', modules.createSuggestionRoutes(matcher));
  app.use('/m', modules.createMatcherRoutes(matcher));
  app.use('/off', modules.createMatcherRoutes(build({ match: null })));
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const call = async (method: string, url: string, body?: unknown) => {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${url}`, {
      method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: (await res.json()) as any };
  };
  try {
    assert.equal((await call('POST', '/off/runs', { scope: 'backlog' })).status, 503);
    assert.equal((await call('GET', '/off/status')).body.configured, false);
    for (const body of [{}, { scope: 'x' }, { scope: 'document' }, { scope: 'backlog', model: 'gpt' }]) {
      assert.equal((await call('POST', '/m/runs', body)).status, 400);
    }
    assert.equal((await call('POST', '/m/runs', { scope: 'backlog' })).status, 202);
    await matcher.idle();
    const { body } = await call('GET', '/s?status=open');
    assert.equal(body.count, 1);
    const suggestion = body.suggestions[0];
    assert.equal(suggestion.document.title, 'Doc 1');
    assert.equal(suggestion.contractId, a.id);
    assert.equal((await call('GET', '/s?status=nope')).status, 400);
    assert.equal((await call('POST', '/s/..%2Fx/accept')).status, 400);
    assert.equal((await call('POST', `/s/${suggestion.id}/accept`, { fields: ['id'] })).status, 400);
    assert.equal((await call('POST', `/s/${suggestion.id}/reject`)).body.suggestion.status, 'rejected');
    assert.equal((await call('POST', `/s/${suggestion.id}/accept`)).status, 409);
    assert.equal((await call('POST', `/s/${suggestion.id}/reopen`)).body.suggestion.status, 'open');
    assert.equal((await call('POST', '/s/accept', { ids: [suggestion.id] })).body.accepted.length, 1);
    assert.equal((await call('GET', '/m/documents/1')).body.history.length, 4);
    assert.equal((await call('GET', '/m/documents/99')).status, 404);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
