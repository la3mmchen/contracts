import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pickSample } from '../src/matcher/evaluate';
import { contractIdentifiers, matchByRules } from '../src/matcher/rules';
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

test('the sample is repeatable and fills up to the limit', () => {
  const items = Array.from({ length: 50 }, (_, i) => ({ i, expected: i < 5 ? ['a'] : [] }));
  const sample = pickSample(items, 20, 1);
  assert.equal(sample.length, 20);
  assert.equal(sample.filter((item) => item.expected.length > 0).length, 5);
  assert.deepEqual(sample, pickSample(items, 20, 1));
  assert.notDeepEqual(sample, pickSample(items, 20, 2));
  assert.equal(pickSample(items, 100, 1).length, 50);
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
      const bad = prompt.messages[1].content.includes('Bad answer');
      const answer = { kind: 'link', contract: bad ? 'C99' : 'C2', role: 'invoice', confidence: 0.95, reason: 'ok' };
      return void res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }] }));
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
    assert.doesNotMatch(sent, /By number|SECRET-NOTE|c:bbbbbbbb/i);
    const html = await fs.readFile(out, 'utf8');
    assert.match(html, /By AI \\u003c\/script>/);
    assert.equal((await fs.stat(out)).mode & 0o777, 0o600);
  } finally {
    server.close();
    server.closeAllConnections();
    await fs.rm(dir, { recursive: true, force: true });
  }
});
