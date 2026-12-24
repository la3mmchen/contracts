import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pickSample } from '../src/matcher/evaluate';
import { combine } from '../src/matcher/match';
import { parseLanguage } from '../src/language';
import { contractIdentifiers, matchByRules } from '../src/matcher/rules';
import { MatchResult } from '../src/matcher/types';
import { Contract } from '../src/types/contract';

const contract = (id: string, extra: Partial<Contract> = {}) =>
  ({ id, contractId: id, name: `Contract ${id}`, company: 'Example', ...extra }) as Contract;
const doc = (content: string, title = 'Letter') => ({
  id: 1, title, created: '2026-01-10', correspondent: null, documentType: null, content,
});

test('identifiers leave out dates, IBANs, short values and other fields', () => {
  assert.deepEqual(
    contractIdentifiers(contract('x', {
      reference: 'AB-123.456',
      customFields: {
        Kundennummer: '99887766', 'Nummer seit': '2026-01-15', 'IBAN Nummer': 'DE02120300000000202051',
        'Nr': '123', Phone: '0301234567',
      },
    })),
    ['AB123456', '99887766']
  );
});

test('rules need the exact number of exactly one contract', () => {
  const contracts = [contract('a', { reference: '12345678' }), contract('b', { reference: '55555555' })];
  const match = matchByRules(doc('Vertragsnr. 1234 56-78.', 'Rechnung Januar'), contracts);
  assert.equal(match?.contractId, 'a');
  assert.equal(match?.role, 'invoice');
  assert.equal(matchByRules(doc('9123456789'), contracts), null);
  assert.equal(matchByRules(doc('12345678 and 55555555'), contracts), null);
});

test('number and AI have to agree', () => {
  const rule: MatchResult = { kind: 'link', contractId: 'a', role: 'other', source: 'rule', confidence: 1, reason: 'n' };
  const ai: MatchResult = { kind: 'link', contractId: 'a', role: 'invoice', source: 'ai', confidence: 0.9, reason: 'x' };
  const agreed = combine(rule, { ...ai, check: 'two-contracts-possible', alternativeContractId: 'b' });
  assert.equal(agreed.source, 'rule');
  assert.equal(agreed.role, 'invoice');
  assert.equal(agreed.check, undefined);
  const other = combine(rule, { ...ai, contractId: 'b' });
  assert.equal(other.contractId, 'a');
  assert.equal(other.alternativeContractId, 'b');
  assert.equal(other.check, 'number-and-ai-disagree');
  assert.equal(combine(rule, { ...ai, kind: 'unrelated', contractId: undefined }).check, 'number-and-ai-disagree');
  assert.equal(combine(null, ai), ai);
  assert.equal(combine(rule, ai, 'de').reason, 'Nummer gefunden. x');
  assert.equal(combine(rule, { ...ai, kind: 'unrelated' }, 'de').reason, 'n, die KI sagt aber „gehört zu keinem Vertrag“: x');
  assert.deepEqual([undefined, '', 'en_US:en', 'fr', 'de', 'de_DE:en', ' DE'].map(parseLanguage), ['en', 'en', 'en', 'en', 'de', 'de', 'de']);
});

test('the sample is repeatable and fills up to the limit', () => {
  const items = Array.from({ length: 50 }, (_, id) => ({ id, expected: id < 5 ? ['a'] : [] }));
  const sample = pickSample(items, 20, 1);
  assert.equal(sample.length, 20);
  assert.equal(sample.filter((item) => item.expected.length > 0).length, 5);
  assert.deepEqual(sample, pickSample(items, 20, 1));
  assert.notDeepEqual(sample, pickSample(items, 20, 2));
  assert.equal(pickSample(items, 100, 1).length, 50);
  const removed = sample[10].id;
  const ids = new Set(pickSample(items.filter((item) => item.id !== removed), 20, 1).map((item) => item.id));
  assert.equal(sample.filter((item) => ids.has(item.id)).length, 19);
});

test('dry run: only reads, hides the tags, writes a report', async () => {
  const contracts = [
    contract('aaaaaaaa-1', { reference: '12345678', notes: 'SECRET-NOTE' }),
    contract('bbbbbbbb-2', { name: 'Power' }),
  ];
  const documents = [
    { id: 1, tags: [7], title: 'By number', content: 'No. 12345678' },
    { id: 2, tags: [8], title: 'By AI </script><b>', content: 'Power bill' },
    { id: 3, tags: [], title: 'Bad answer', content: 'x' },
  ].map((d) => ({ ...d, created: '2026-01-10', correspondent: null, document_type: null }));
  const methods: string[] = [];
  const prompts: any[] = [];

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://x');
    let body = '';
    for await (const chunk of req) body += chunk;
    res.setHeader('Content-Type', 'application/json');
    if (url.pathname === '/v1/chat/completions') {
      const prompt = JSON.parse(body);
      prompts.push(prompt);
      if (prompts.length === 1) return void res.writeHead(429, { 'retry-after': '1' }).end();
      const text = prompt.messages[1].content;
      const key = text.includes('Bad answer') ? 'C99' : text.includes('By number') ? 'C1' : 'C2';
      const answer = { kind: 'link', contract: key, alternative: null, role: 'invoice', confidence: 0.95, reason: 'ok' };
      return void res.end(JSON.stringify({
        choices: [{ message: { content: JSON.stringify(answer) } }],
        usage: { prompt_tokens: 100_000, completion_tokens: 0 },
      }));
    }
    methods.push(req.method!);
    const single = url.pathname.match(/^\/api\/documents\/(\d+)\/$/);
    if (url.pathname === '/contracts') return void res.end(JSON.stringify(contracts));
    if (single) return void res.end(JSON.stringify(documents.find((d) => d.id === Number(single[1]))));
    const results =
      url.pathname === '/api/tags/' ? [{ id: 7, name: 'c:aaaaaaaa' }, { id: 8, name: 'C:bbbbbbbb' }]
      : url.pathname === '/api/documents/' ? documents
      : [];
    res.end(JSON.stringify({ next: null, results }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dry-run-test-'));
  const out = path.join(dir, 'report.html');

  try {
    const stdout = await new Promise<string>((resolve, reject) =>
      execFile(
        process.execPath,
        ['--require', 'ts-node/register', 'src/matcher/dryRun.ts', '--limit', '3', '--out', out],
        {
          env: {
            ...process.env, PAPERLESS_URL: base, PAPERLESS_API_TOKEN: 't', CONTRACTS_API_URL: `${base}/`,
            CONTRACTS_API_TOKEN: 't', MISTRAL_API_KEY: 'k', MISTRAL_BASE_URL: `${base}/v1`,
          },
        },
        (error, output, stderr) => (error ? reject(new Error(stderr)) : resolve(output))
      )
    );
    assert.match(stdout, /failed: 1/);
    assert.match(stdout, /Right contract:\s+2 of 2 \(100%\)/);
    assert.doesNotMatch(stdout, /By number|By AI/);
    assert.ok(methods.every((method) => method === 'GET'));
    const sent = JSON.stringify(prompts);
    assert.doesNotMatch(sent, /SECRET-NOTE|c:bbbbbbbb/i);
    assert.match(stdout, /number \+ AI\s+1 of 1/);
    assert.match(stdout, /about \$0\.03/);
    const html = await fs.readFile(out, 'utf8');
    assert.match(html, /By AI \\u003c\/script>/);
    assert.equal((await fs.stat(out)).mode & 0o777, 0o600);
  } finally {
    server.close();
    server.closeAllConnections();
    await fs.rm(dir, { recursive: true, force: true });
  }
});
