import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

let api: http.Server;
let paperless: http.Server;
let base: string;
let dataDir: string;
let paperlessUp = true;
const documentIds = new Set([101, 102, 103]);

const listen = (server: http.Server) =>
  new Promise<string>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`))
  );

const call = (method: string, url: string, body?: unknown) =>
  fetch(`${base}${url}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const createContract = async (contractId: string, extra = {}) => {
  const res = await call('POST', '/api/contracts', { contractId, name: contractId, draft: true, ...extra });
  return { status: res.status, contract: ((await res.json()) as any).contract };
};

before(async () => {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'contracts-test-'));
  paperless = http.createServer((req, res) => {
    const url = new URL(req.url!, 'http://x');
    if (!paperlessUp) return void res.writeHead(500).end();
    let ids = [...documentIds];
    const wanted = url.searchParams.get('id__in');
    if (wanted) ids = wanted.split(',').map(Number).filter((id) => documentIds.has(id));
    const results = url.pathname === '/api/documents/'
      ? ids.map((id) => ({ id, title: `Doc ${id}`, created: '2026-01-10', correspondent: null, document_type: null }))
      : [];
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ count: results.length, next: null, previous: null, results }));
  });

  // The services read their configuration on import.
  process.env.CONTRACTS_DATA_DIR = dataDir;
  process.env.PAPERLESS_URL = await listen(paperless);
  process.env.PAPERLESS_API_TOKEN = 'test';
  const express = (await import('express')).default;
  const { contractRoutes } = await import('../src/routes/contracts');
  const { documentLinkRoutes } = await import('../src/routes/documentLinks');
  const { paperlessRoutes } = await import('../src/routes/paperless');
  const app = express();
  app.use(express.json());
  app.use('/api/contracts', contractRoutes);
  app.use('/api/contracts/:id/documents', documentLinkRoutes);
  app.use('/api/paperless', paperlessRoutes);
  api = http.createServer(app);
  base = await listen(api);
});

after(async () => {
  for (const server of [api, paperless]) {
    server.close();
    server.closeAllConnections();
  }
  await fs.rm(dataDir, { recursive: true, force: true });
});

test('link, change role, list and unlink', async () => {
  const { contract } = await createContract('lifecycle');
  const url = `/api/contracts/${contract.id}/documents`;

  assert.equal((await call('PUT', `${url}/101`, { role: 'invoice' })).status, 201);
  const changed = await call('PUT', `${url}/101`, { role: 'contract' });
  assert.equal(changed.status, 200);
  assert.equal(((await changed.json()) as any).source, 'manual');

  const list = (await (await call('GET', url)).json()) as any;
  assert.equal(list.count, 1);
  assert.equal(list.links[0].role, 'contract');
  assert.equal(list.links[0].state, 'ok');
  assert.equal(list.links[0].document.title, 'Doc 101');

  const stored = (await (await call('GET', `/api/contracts/${contract.id}`)).json()) as any;
  assert.equal(stored.updatedAt, contract.updatedAt);

  assert.equal((await call('DELETE', `${url}/101`)).status, 204);
  assert.equal((await call('DELETE', `${url}/101`)).status, 404);
});

test('rejects bad input and unknown contracts or documents', async () => {
  const { contract } = await createContract('invalid');
  const url = `/api/contracts/${contract.id}/documents`;
  assert.equal((await call('PUT', `${url}/abc`, { role: 'invoice' })).status, 400);
  assert.equal((await call('PUT', `${url}/101`, { role: 'nope' })).status, 400);
  assert.equal((await call('PUT', `${url}/101`)).status, 400);
  assert.equal((await call('PUT', `${url}/999`, { role: 'invoice' })).status, 404);
  assert.equal((await call('PUT', '/api/contracts/none/documents/101', { role: 'invoice' })).status, 404);
  assert.equal((await call('GET', '/api/contracts/none/documents')).status, 404);
});

test('reports deleted documents and a Paperless outage', async () => {
  const { contract } = await createContract('states');
  const url = `/api/contracts/${contract.id}/documents`;
  await call('PUT', `${url}/103`, { role: 'other' });
  documentIds.delete(103);
  assert.equal(((await (await call('GET', url)).json()) as any).links[0].state, 'missing');

  paperlessUp = false;
  try {
    assert.equal(((await (await call('GET', url)).json()) as any).links[0].state, 'unknown');
    assert.equal((await call('PUT', `${url}/102`, { role: 'other' })).status, 503);
    assert.equal((await call('PUT', `${url}/103`, { role: 'invoice' })).status, 200);
  } finally {
    paperlessUp = true;
    documentIds.add(103);
  }
});

test('a normal contract update keeps the links', async () => {
  const { contract } = await createContract('stale-form');
  await call('PUT', `/api/contracts/${contract.id}/documents/101`, { role: 'invoice' });
  for (const documents of [[], null]) {
    const res = await call('PUT', `/api/contracts/${contract.id}`, { name: 'renamed', documents });
    const updated = (await res.json()) as any;
    assert.equal(updated.name, 'renamed');
    assert.equal(updated.documents.length, 1);
  }
});

test('parallel changes to one contract are all kept', async () => {
  const { contract } = await createContract('parallel');
  const url = `/api/contracts/${contract.id}`;
  await Promise.all([
    ...[101, 102, 103].map((id) => call('PUT', `${url}/documents/${id}`, { role: 'invoice' })),
    call('PUT', url, { name: 'renamed' }),
  ]);
  const stored = (await (await call('GET', url)).json()) as any;
  assert.equal(stored.documents.length, 3);
  assert.equal(stored.name, 'renamed');
});

test('restoring a backup keeps valid links and rejects broken ones', async () => {
  const link = { documentId: 101, role: 'contract', source: 'ai', linkedAt: '2026-01-15T10:00:00.000Z' };
  const restored = await createContract('restore', { documents: [link] });
  assert.equal(restored.status, 201);
  assert.deepEqual(restored.contract.documents, [link]);
  assert.equal((await createContract('duplicate', { documents: [link, link] })).status, 400);
  assert.equal((await createContract('broken', { documents: [{ documentId: 'x' }] })).status, 400);
});

test('discovery leaves out linked documents', async () => {
  const { contract } = await createContract('discover');
  await call('PUT', `/api/contracts/${contract.id}/documents/101`, { role: 'invoice' });
  const res = await call('GET', `/api/paperless/discover/${contract.id}?name=Example`);
  const ids = ((await res.json()) as any).suggestions.map((doc: any) => doc.id).sort();
  assert.deepEqual(ids, [102, 103]);
});
