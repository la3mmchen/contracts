/**
 * Try the matcher on a sample of documents and write a report. Only reads from
 * Paperless and contracts. See docs/matcher-dry-run.md.
 */
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { parseArgs } from 'util';
import { Contract } from '../types/contract';
import { contractTag, EvaluatedDocument, pickSample, summarize } from './evaluate';
import { matchByAi, MistralConfig } from './mistral';
import { renderReport } from './report';
import { matchByRules } from './rules';

const required = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set`);
  return value;
};
const baseUrl = (value: string) => value.replace(/\/+$/, '');

// The only access to Paperless and contracts: always a GET.
async function getJson<T>(url: string, authorization: string): Promise<T> {
  const response = await fetch(url, {
    headers: { Authorization: authorization },
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`GET ${new URL(url).pathname} failed: ${response.status}`);
  return response.json() as Promise<T>;
}

async function main() {
  const { values } = parseArgs({
    options: {
      env: { type: 'string' },
      limit: { type: 'string', default: '100' },
      seed: { type: 'string', default: '1' },
      out: { type: 'string' },
    },
  });
  if (values.env) process.loadEnvFile(values.env);
  const limit = Number(values.limit);
  const seed = Number(values.seed);
  if (!Number.isInteger(limit) || limit < 1) throw new Error('--limit must be a positive integer');
  if (!Number.isInteger(seed)) throw new Error('--seed must be an integer');

  const paperlessUrl = baseUrl(required('PAPERLESS_URL'));
  const paperlessAuth = `Token ${required('PAPERLESS_API_TOKEN')}`;
  const mistral: MistralConfig = {
    apiKey: required('MISTRAL_API_KEY'),
    model: process.env.MISTRAL_MODEL || 'mistral-small-latest',
    baseUrl: baseUrl(process.env.MISTRAL_BASE_URL || 'https://api.mistral.ai/v1'),
  };
  const contracts = await getJson<Contract[]>(
    `${baseUrl(required('CONTRACTS_API_URL'))}/contracts`,
    `Bearer ${required('CONTRACTS_API_TOKEN')}`
  );
  if (contracts.length === 0) throw new Error('No contracts found');

  const paperless = <T>(endpoint: string) => getJson<T>(`${paperlessUrl}/api${endpoint}`, paperlessAuth);
  const listAll = async <T>(endpoint: string): Promise<T[]> => {
    const all: T[] = [];
    for (let page = 1; ; page++) {
      const separator = endpoint.includes('?') ? '&' : '?';
      const data = await paperless<{ next: string | null; results: T[] }>(
        `${endpoint}${separator}page=${page}&page_size=100`
      );
      all.push(...data.results);
      if (!data.next) return all;
    }
  };

  type Named = { id: number; name: string };
  const [tags, correspondents, documentTypes, documents] = await Promise.all([
    listAll<Named>('/tags/'),
    listAll<Named>('/correspondents/'),
    listAll<Named>('/document_types/'),
    listAll<{ id: number; tags: number[] }>('/documents/?fields=id,tags&ordering=id'),
  ]);
  const nameOf = (list: Named[], id: number | null) => list.find((entry) => entry.id === id)?.name ?? null;

  const contractsByTag = new Map<number, string[]>();
  for (const tag of tags) {
    const ids = contracts.filter((c) => contractTag(c) === tag.name.toLowerCase()).map((c) => c.id);
    if (ids.length > 0) contractsByTag.set(tag.id, ids);
  }
  const sample = pickSample(
    documents.map((doc) => ({ id: doc.id, expected: doc.tags.flatMap((tag) => contractsByTag.get(tag) ?? []) })),
    limit,
    seed
  );
  console.log(`${contracts.length} contracts, ${documents.length} documents, testing ${sample.length} with ${mistral.model}`);

  const items: EvaluatedDocument[] = [];
  for (const { id, expected } of sample) {
    const item: EvaluatedDocument = {
      doc: { id, title: `Document ${id}`, created: '', correspondent: null },
      url: `${paperlessUrl}/documents/${id}/details`,
      expected,
    };
    try {
      const raw = await paperless<{
        title: string;
        created: string;
        content: string | null;
        correspondent: number | null;
        document_type: number | null;
      }>(`/documents/${id}/`);
      // Tags stay out of this object: they would give the answer away.
      const doc = {
        id,
        title: raw.title,
        created: raw.created,
        content: raw.content ?? '',
        correspondent: nameOf(correspondents, raw.correspondent),
        documentType: nameOf(documentTypes, raw.document_type),
      };
      item.doc = { id, title: doc.title, created: doc.created, correspondent: doc.correspondent };
      item.result = matchByRules(doc, contracts) ?? (await matchByAi(doc, contracts, mistral));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // Wrong key or no access: the remaining documents would fail the same way.
      if (/Mistral API error: 40[13]/.test(message)) throw new Error(`${message}, check MISTRAL_API_KEY`);
      item.error = message;
    }
    items.push(item);
    if (items.length % 10 === 0) console.log(`${items.length}/${sample.length}`);
  }

  // Default is outside the repo: the report contains personal data.
  const runId = new Date().toISOString().replace(/[:.]/g, '-');
  const out = path.resolve(values.out ?? path.join(os.tmpdir(), `contracts-dry-run-${runId}.html`));
  await fs.writeFile(out, renderReport(items, contracts, runId), { mode: 0o600, flag: 'wx' });
  console.log(`\n${summarize(items)}\n\nReport (contains personal data): ${out}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
