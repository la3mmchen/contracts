import assert from 'node:assert/strict';
import { ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { LoginLimiter, clientKey } from '../src/services/loginLimiter';

const PASSWORD = 'invented-password';
const UI = 'https://ui.example.com';
let root: string;
const running: ChildProcess[] = [];

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = http.createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  });

// Runs the real entry point, so middleware order and settings are covered too.
const start = async (env: Record<string, string>) => {
  const port = await freePort();
  const child = spawn(process.execPath, ['--require', 'ts-node/register', 'src/index.ts'], {
    cwd: path.join(__dirname, '..'),
    env: { PATH: process.env.PATH, PORT: String(port), CONTRACTS_DATA_DIR: path.join(root, 'data'), ...env },
  });
  running.push(child);
  let output = '';
  child.stdout!.on('data', (chunk) => (output += chunk));
  child.stderr!.on('data', (chunk) => (output += chunk));
  const exited = new Promise<number | null>((resolve) => child.once('exit', resolve));
  return { url: `http://127.0.0.1:${port}`, exited, output: () => output };
};

const startReady = async (env: Record<string, string>) => {
  const api = await start(env);
  for (let i = 0; i < 200; i++) {
    if (await fetch(`${api.url}/api/health`).then((res) => res.ok, () => false)) return api.url;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`API did not start: ${api.output()}`);
};

const login = (url: string, password: string, headers: Record<string, string> = {}) =>
  fetch(`${url}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ password }),
  });

before(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'contracts-security-'));
  await fs.mkdir(path.join(root, 'data', 'contracts'), { recursive: true });
});

after(async () => {
  for (const child of running) child.kill();
  await fs.rm(root, { recursive: true, force: true });
});

test('does not start without a password, unless auth is switched off', async () => {
  for (const env of [{}, { APP_PASSWORD: '  ' }, { AUTH_DISABLED: 'yes' }] as Record<string, string>[]) {
    const api = await start(env);
    assert.equal(await api.exited, 1);
    assert.match(api.output(), /APP_PASSWORD is not set/);
  }
  const open = await startReady({ AUTH_DISABLED: 'true' });
  assert.equal((await fetch(`${open}/api/contracts`)).status, 200);

  // A password wins over AUTH_DISABLED.
  const closed = await startReady({ AUTH_DISABLED: 'true', APP_PASSWORD: PASSWORD });
  assert.equal((await fetch(`${closed}/api/contracts`)).status, 401);
});

test('blocks an address after 10 failures, whatever X-Forwarded-For it sends', async () => {
  const url = await startReady({ APP_PASSWORD: PASSWORD, TRUST_PROXY_HOPS: '1' });
  // The proxy appends the real address; everything before it is made up.
  const from = (real: string, fake: string) => ({ 'X-Forwarded-For': `${fake}, ${real}` });

  for (let i = 0; i < 10; i++) {
    assert.equal((await login(url, 'wrong', from('203.0.113.1', `10.0.0.${i}`))).status, 401);
  }
  const blocked = await login(url, PASSWORD, from('203.0.113.1', '10.0.0.99'));
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get('retry-after')) > 0);
  // Naming the victim's address does not block the victim.
  assert.equal((await login(url, PASSWORD, from('203.0.113.2', '203.0.113.1'))).status, 200);
});

test('ignores X-Forwarded-For when no proxy is configured', async () => {
  const url = await startReady({ APP_PASSWORD: PASSWORD });
  for (let i = 0; i < 10; i++) await login(url, 'wrong', { 'X-Forwarded-For': `203.0.113.${i}` });
  assert.equal((await login(url, PASSWORD, { 'X-Forwarded-For': '203.0.113.50' })).status, 429);
});

test('limiter: window, success and many addresses at once', () => {
  let now = 0;
  const limiter = new LoginLimiter(() => now);
  const fail = (ip: string, times: number) => {
    for (let i = 0; i < times; i++) limiter.recordFailure(ip);
  };

  fail('192.0.2.1', 9);
  limiter.recordSuccess('192.0.2.1');
  fail('192.0.2.1', 9);
  assert.equal(limiter.retryAfter('192.0.2.1'), 0);
  fail('192.0.2.1', 1);
  assert.equal(limiter.retryAfter('192.0.2.1'), 15 * 60);

  // Under attack every address keeps 3 attempts, so the owner still gets in.
  for (let i = 0; i < 100; i++) fail(`198.51.100.${i}`, 1);
  assert.equal(limiter.retryAfter('192.0.2.2'), 0);
  fail('192.0.2.2', 2);
  assert.equal(limiter.retryAfter('192.0.2.2'), 0);
  fail('192.0.2.2', 1);
  assert.ok(limiter.retryAfter('192.0.2.2') > 0);

  now += 15 * 60 * 1000;
  assert.equal(limiter.retryAfter('192.0.2.1'), 0);
  assert.equal(limiter.retryAfter('192.0.2.2'), 0);
});

test('limiter: one key per IPv4 address and per IPv6 /56', () => {
  assert.equal(clientKey('::ffff:192.0.2.1'), '192.0.2.1');
  assert.equal(clientKey('2001:db8:1:2203::1'), clientKey('2001:db8:1:22ff:a:b:c:d'));
  assert.notEqual(clientKey('2001:db8:1:2203::1'), clientKey('2001:db8:1:2303::1'));
  assert.equal(clientKey('::1'), '00000000000000::/56');
  assert.equal(clientKey(undefined), 'unknown');
});

test('only configured origins and the own host may call the API', async () => {
  const url = await startReady({ APP_PASSWORD: PASSWORD, APP_ORIGIN: `https://other.example.com, ${UI}/` });
  const health = (origin?: string) => fetch(`${url}/api/health`, { headers: origin ? { Origin: origin } : {} });

  const allowed = await health(UI);
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get('access-control-allow-origin'), UI);
  assert.equal(allowed.headers.get('access-control-allow-credentials'), 'true');
  assert.equal((await health(url)).status, 200);
  assert.equal((await health()).status, 200);

  for (const origin of ['https://evil.example', `${UI}.evil.example`, 'http://ui.example.com', 'null']) {
    const refused = await health(origin);
    assert.equal(refused.status, 403, origin);
    assert.equal(refused.headers.get('access-control-allow-origin'), null);
  }
  assert.equal((await login(url, PASSWORD, { Origin: 'https://evil.example' })).status, 403);

  const preflight = await fetch(`${url}/api/contracts/x`, {
    method: 'OPTIONS',
    headers: { Origin: UI, 'Access-Control-Request-Method': 'PUT' },
  });
  assert.equal(preflight.status, 204);
});

test('ids cannot leave the contracts folder, existing files stay reachable', async () => {
  const url = await startReady({ AUTH_DISABLED: 'true' });
  const contracts = path.join(root, 'data', 'contracts');
  const outside = path.join(root, 'data', 'backup.json');
  await fs.writeFile(outside, '{"id":"backup"}');
  const put = (id: string, body: unknown) =>
    fetch(`${url}/api/contracts/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  for (const id of ['..%2Fbackup', '..%2Fcontracts%2F..%2Fbackup', '.%2F..%2Fbackup', '..%5Cbackup', 'a%00b']) {
    assert.equal((await fetch(`${url}/api/contracts/${id}`)).status, 404, id);
    assert.equal((await fetch(`${url}/api/contracts/${id}/documents`)).status, 404, id);
    assert.equal((await put(id, { name: 'x' })).status, 404, id);
    assert.equal((await fetch(`${url}/api/contracts/${id}`, { method: 'DELETE' })).status, 404, id);
  }
  assert.equal(await fs.readFile(outside, 'utf8'), '{"id":"backup"}');

  for (const id of ['netflix', 'my contract v1.2', 'Müller_2024']) {
    await fs.writeFile(path.join(contracts, `${id}.json`), JSON.stringify({ id, name: id }));
    assert.equal((await fetch(`${url}/api/contracts/${encodeURIComponent(id)}`)).status, 200, id);
  }

  const updated = await put('netflix', { id: '../../escaped', name: 'renamed' });
  assert.equal(updated.status, 200);
  const body = (await updated.json()) as { id: string; name: string };
  assert.deepEqual([body.id, body.name], ['netflix', 'renamed']);
  await assert.rejects(fs.access(path.join(root, 'escaped.json')));
  assert.equal(JSON.parse(await fs.readFile(path.join(contracts, 'netflix.json'), 'utf8')).name, 'renamed');
});
