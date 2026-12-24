import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { buildCandidates, providerKey } from '../src/finder/candidates';
import type { Finder as FinderType, FinderOptions } from '../src/finder/finder';
import type { Finding } from '../src/finder/types';

const NOW = new Date('2026-12-24').getTime();
const finding = (extra: Partial<Finding> = {}): Finding => ({
  provider: 'Example Energy', category: 'energy', subject: 'Strom', signal: 'recurring-invoice', frequency: 'yearly',
  amount: 100, currency: 'EUR', reference: null, reason: 'r', ...extra,
});
const record = (documentId: number, created = '2026-06-01', extra: any = {}): any => ({
  documentId, contentHash: `h${documentId}`, status: 'unrelated', result: { kind: 'unrelated' },
  document: { title: `Doc ${documentId}`, created, correspondent: null, documentType: null }, ...extra,
});
const candidatesOf = (entries: [number, string, Partial<Finding>?][], contracts: any[] = [], decisions = {}) =>
  buildCandidates(
    entries.map(([documentId, , extra]) => ({ documentId, kind: 'ongoing', finding: finding(extra) })),
    new Map(entries.map(([id, created]) => [id, record(id, created)])),
    contracts, decisions, NOW
  );

test('provider names are compared without legal form and spelling', () => {
  for (const name of ['Example Energy Deutschland GmbH & Co. KG', 'example-energy', 'EXAMPLE ENERGY AG']) {
    assert.equal(providerKey(name), 'example energy');
  }
  assert.equal(providerKey('Sportverein Beispiel e.V.'), 'sportverein beispiel');
  assert.notEqual(providerKey('Agora'), providerKey('Ora'));
  assert.equal(providerKey('Co AG'), 'co ag');
});

test('documents over the years become one entry', () => {
  const [candidate, ...rest] = candidatesOf([
    [1, '2024-05-01', { amount: 80 }], [2, '2026-05-01', { provider: 'Example Energy GmbH', amount: 95 }],
    [3, '2025-05-01', { category: 'other', amount: null }],
  ]);
  assert.equal(rest.length, 0);
  assert.deepEqual(candidate.documents.map((d) => d.documentId), [2, 3, 1]);
  assert.deepEqual([candidate.firstSeen, candidate.lastSeen, candidate.amount], ['2024-05-01', '2026-05-01', 95]);
  assert.deepEqual([candidate.activity, candidate.strength], ['active', 'strong']);
});

test('activity, strength and order', () => {
  const list = candidatesOf([
    [1, '2015-01-01', { provider: 'Old' }],
    [2, '2026-01-01', { provider: 'Single', signal: 'other' }],
    [3, '2025-12-01', { provider: 'Policy', signal: 'contract' }],
    [4, '2024-06-01', { provider: 'Unclear' }],
    [5, '2025-01-01', { provider: 'Gone' }], [6, '2026-02-01', { provider: 'Gone', signal: 'termination' }],
  ]);
  assert.deepEqual(
    list.map((c) => [c.provider, c.activity, c.strength]),
    [['Policy', 'active', 'strong'], ['Single', 'active', 'weak'], ['Unclear', 'unclear', 'strong'],
     ['Gone', 'terminated', 'strong'], ['Old', 'old', 'strong']]
  );
});

test('different categories stay apart, several subjects are visible', () => {
  const list = candidatesOf([
    [1, '2026-01-01', { provider: 'Multi', category: 'insurance', subject: 'Hausrat' }],
    [2, '2026-02-01', { provider: 'Multi', category: 'insurance', subject: 'Haftpflicht' }],
    [3, '2026-03-01', { provider: 'Multi', category: 'finance', subject: 'Kredit' }],
  ]);
  assert.equal(list.length, 2);
  assert.deepEqual(list.find((c) => c.category === 'insurance')!.subjects, ['Haftpflicht', 'Hausrat']);
});

test('contracts of the same company are pointed out', () => {
  const contracts = [{ id: 'x', company: 'Example Energy SE', name: 'Gas' }, { id: 'y', company: 'Else', name: 'Else' }];
  assert.deepEqual(candidatesOf([[1, '2026-01-01']], contracts)[0].similarContractIds, ['x']);
});

// ---- With storage ----

let root: string;
let dir: string;
let modules: any;
let records: any[];
let answers: Map<number, any>;
let calls: number[];
let settled: [number, string][];
const open: FinderType[] = [];

const build = (options: Partial<FinderOptions> = {}): FinderType => {
  const finder = new modules.Finder({
    dir,
    matcher: {
      list: async (status: string) => records.filter((r) => r.status === status),
      settle: async (id: number, contractId: string) => {
        settled.push([id, contractId]);
        records.find((r) => r.documentId === id).status = 'accepted';
      },
    },
    source: { reset() {}, getDocument: async (id: number) => ({ id }) },
    extract: async (doc: { id: number }) => {
      calls.push(doc.id);
      const answer = answers.get(doc.id) ?? { kind: 'other' };
      if (answer instanceof Error) throw answer;
      return { ...answer, usage: { inputTokens: 1000, outputTokens: 100 } };
    },
    model: 'mistral-small-latest', months: 1200, auto: false, intervalMinutes: 60, ...options,
  });
  open.push(finder);
  return finder;
};
const run = async (finder: FinderType, scope: 'new' | 'failed' | 'outdated' = 'new', model?: string, months?: number) => {
  calls = [];
  await finder.start({ scope, model, months });
  await finder.idle();
  return (await finder.status()).lastRun!;
};
const ongoing = (extra: Partial<Finding> = {}) => ({ kind: 'ongoing', finding: finding(extra) });

before(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'finder-test-'));
  process.env.CONTRACTS_DATA_DIR = root;
  modules = {
    ...(await import('../src/finder/finder')),
    ...(await import('../src/services/contractService')),
    ...(await import('../src/matcher/mistral')),
    ...(await import('../src/routes/finder')),
  };
});
beforeEach(async () => {
  await fs.rm(path.join(root, 'contracts'), { recursive: true, force: true });
  dir = await fs.mkdtemp(path.join(root, 'finder-'));
  records = [];
  answers = new Map();
  settled = [];
});
after(async () => {
  for (const finder of open) await finder.shutdown();
  await fs.rm(root, { recursive: true, force: true });
});

test('looks only at documents without a contract, and only once', async () => {
  const contract = (await modules.contractService.createContract({ contractId: 'c', name: 'c', company: 'c' })).contract;
  await modules.contractService.linkDocument(contract.id, 5, 'other', 'manual');
  records = [
    record(1), record(2, '2026-01-01', { status: 'open', result: { kind: 'new-contract' } }),
    record(3, '2026-01-01', { status: 'open', result: { kind: 'link' } }),
    record(4, '2026-01-01', { status: 'rejected', result: { kind: 'new-contract' } }), record(5),
  ];
  answers.set(1, ongoing()); answers.set(2, { kind: 'bank-statement' });
  let finder = build();
  assert.equal((await finder.status()).counts.pending, 2);
  const summary = await run(finder);
  assert.deepEqual(calls, [1, 2]);
  assert.deepEqual([summary.done, summary.found, summary.failed], [2, 1, 0]);
  const { counts } = await finder.status();
  assert.deepEqual([counts.pending, counts.bankStatements, counts.open, counts.active], [0, 1, 1, 1]);

  finder = build(); // restart
  await run(finder);
  assert.deepEqual(calls, []);
  records[0].contentHash = 'changed';
  await run(finder);
  assert.deepEqual(calls, [1]);
  await run(finder, 'outdated', 'mistral-large-4-0');
  assert.deepEqual(calls, [1, 2]);
});

test('only documents within the age limit, which later runs keep', async () => {
  const ago = (months: number) => new Date(Date.now() - months * 30.44 * 864e5).toISOString().slice(0, 10);
  records = [record(1, ago(2)), record(2, ago(10)), record(3, ago(30)), record(4, 'unknown')];
  const finder = build({ months: 6 });
  assert.equal((await finder.status()).counts.pending, 2);
  await run(finder);
  assert.deepEqual(calls, [1, 4]);
  await run(finder, 'new', undefined, 14);
  assert.deepEqual(calls, [2]);
  assert.equal((await finder.status()).months, 14);
  records.push(record(5, ago(10)));
  await run(finder);
  assert.deepEqual(calls, [5]);
});

test('create a contract from the picked documents, the rest stays', async () => {
  records = [record(1, '2025-01-01'), record(2, '2026-01-01'), record(3, '2026-02-01')];
  answers.set(1, ongoing({ signal: 'contract', reference: 'R1' })); answers.set(2, ongoing({ amount: 120 })); answers.set(3, ongoing());
  const finder = build();
  await run(finder);
  const [candidate] = await finder.list('open');
  await assert.rejects(finder.createContract(candidate.id, { documentIds: [1, 99] }), { status: 409 });
  const contract = await finder.createContract(candidate.id, { documentIds: [1, 2] });
  assert.deepEqual(
    [contract.name, contract.company, contract.amount, contract.frequency, contract.reference, contract.startDate, contract.draft],
    ['Example Energy Strom', 'Example Energy', 120, 'yearly', 'R1', '2025-01-01', true]
  );
  assert.deepEqual(contract.documents!.map((l) => [l.documentId, l.role]).sort(), [[1, 'contract'], [2, 'invoice']]);
  assert.deepEqual(settled.map(([id]) => id).sort(), [1, 2]);
  const [rest] = await finder.list('open');
  assert.deepEqual(rest.documents.map((d) => d.documentId), [3]);
  assert.deepEqual(rest.similarContractIds, [contract.id]);

  // Same name and company: refused, nothing linked.
  await assert.rejects(finder.createContract(rest.id, { documentIds: [3] }), { status: 409 });
  const linked = await finder.linkToContract(rest.id, contract.id, [3]);
  assert.equal(linked.documents!.length, 3);
  assert.equal((await finder.list('open')).length, 0);

  // Deleting the contract brings the documents back.
  await modules.contractService.deleteContract(contract.id);
  assert.equal((await finder.list('open'))[0].documents.length, 3);
});

test('dismissed stays away, ended comes back with newer mail', async () => {
  records = [record(1, '2024-01-01'), record(2, '2024-01-01')];
  answers.set(1, ongoing({ provider: 'A' })); answers.set(2, ongoing({ provider: 'B' }));
  const finder = build();
  await run(finder);
  const byName = async (name: string) =>
    [...(await finder.list('open')), ...(await finder.list('dismissed')), ...(await finder.list('ended'))].find((c) => c.provider === name)!;
  await finder.decide((await byName('A')).id, 'dismissed');
  await finder.decide((await byName('B')).id, 'ended');
  assert.equal((await finder.list('open')).length, 0);

  records.push(record(3, '2026-01-01'), record(4, '2023-01-01'), record(5, '2026-01-01'));
  answers.set(3, ongoing({ provider: 'A' })); answers.set(4, ongoing({ provider: 'B' }));
  await run(finder);
  assert.equal((await finder.list('open')).length, 0);
  answers.set(5, ongoing({ provider: 'B' }));
  records[4].contentHash = 'new';
  await run(finder);
  assert.deepEqual((await finder.list('open')).map((c) => c.provider), ['B']);
  await finder.decide((await byName('A')).id, 'open');
  assert.equal((await finder.list('open')).length, 2);
});

test('failures are kept and retried, a refused key stops the run', async () => {
  records = [1, 2, 3, 4, 5, 6, 7].map((id) => record(id));
  for (const r of records) answers.set(r.documentId, new Error('boom'));
  const finder = build();
  assert.match((await run(finder)).error!, /5 failures in a row/);
  answers.clear();
  await run(finder, 'failed');
  assert.equal(calls.length, 5);
  assert.equal((await finder.status()).counts.failed, 0);
  answers.set(6, new modules.MistralAccessError('key'));
  assert.equal((await run(finder)).error, 'key');
  assert.equal(calls.length, 1);
});

test('an interrupted run continues after a restart', async () => {
  records = [record(1)];
  await fs.writeFile(path.join(dir, 'state.json'), JSON.stringify({
    activeRun: { scope: 'new', model: 'mistral-small-latest' }, decisions: {}, usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
  }));
  calls = [];
  const finder = build();
  await finder.startup();
  await finder.idle();
  assert.deepEqual(calls, [1]);
});

test('Mistral answer: strict format, provider fallback, statements', async () => {
  const { extractFinding } = await import('../src/finder/extract');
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
  const config = { apiKey: 'k', model: 'm', baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, language: 'de' as const };
  const doc = { id: 1, title: 'T', created: '2026-01-01', correspondent: 'Sender', documentType: null, content: 'x'.repeat(9000) };
  try {
    answer = { kind: 'ongoing', ...finding(), provider: null };
    const result = await extractFinding(doc, config);
    assert.equal(result.finding!.provider, 'Sender');
    assert.equal(result.usage.inputTokens, 5);
    assert.ok(request.messages[1].content.length < 6300);
    assert.match(request.messages[0].content, /sentence in German/);
    const schema = request.response_format.json_schema.schema;
    assert.deepEqual([...schema.required].sort(), Object.keys(schema.properties).sort());
    assert.equal((await extractFinding({ ...doc, correspondent: null }, config)).kind, 'other');
    answer = { ...answer, kind: 'bank-statement' };
    assert.equal((await extractFinding(doc, config)).finding, undefined);
    answer = { ...answer, category: 'nope' };
    await assert.rejects(extractFinding(doc, config));
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

test('HTTP and log', async (t) => {
  records = [record(1, '2026-01-01')];
  answers.set(1, ongoing({ provider: 'SECRET-PROVIDER', reason: 'SECRET' }));
  const lines: string[] = [];
  t.mock.method(console, 'log', (line: string) => void lines.push(line));
  const express = (await import('express')).default;
  const app = express();
  app.use(express.json());
  const finder = build();
  app.use('/f', modules.createFinderRoutes(finder));
  app.use('/off', modules.createFinderRoutes(build({ extract: null })));
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const call = async (method: string, url: string, body?: unknown) => {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${url}`, {
      method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: (await res.json()) as any };
  };
  try {
    assert.equal((await call('POST', '/off/runs', {})).status, 503);
    assert.equal((await call('GET', '/off/status')).body.configured, false);
    assert.equal((await call('POST', '/f/runs', { scope: 'all' })).status, 400);
    assert.equal((await call('POST', '/f/runs')).status, 202);
    await finder.idle();
    const { candidates, count } = (await call('GET', '/f/candidates')).body;
    assert.equal(count, 1);
    assert.match(candidates[0].documents[0].paperlessUrl, /\/documents\/1\/details$/);
    const url = `/f/candidates/${candidates[0].id}`;
    assert.equal((await call('POST', `${url}/create`, { documentIds: [] })).status, 400);
    assert.equal((await call('POST', '/f/candidates/0000000000000000/status', { status: 'ended' })).status, 404);
    assert.equal((await call('POST', `${url}/link`, { documentIds: [1], contractId: '../x' })).status, 409);
    assert.equal((await call('POST', `${url}/status`, { status: 'dismissed' })).body.candidate.status, 'dismissed');
    assert.equal((await call('POST', `${url}/create`, { documentIds: [1], name: 'Mine', category: 'abos' })).status, 201);
    assert.ok(lines.length > 0);
    assert.doesNotMatch(lines.join('\n'), /SECRET/);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
