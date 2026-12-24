/**
 * Try the matcher on a sample of documents and write a report. Only reads from
 * Paperless and contracts. See docs/matcher-dry-run.md.
 */
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { parseArgs } from 'util';
import { parseLanguage } from '../language';
import { Contract } from '../types/contract';
import { contractTag, EvaluatedDocument, pickSample, summarize } from './evaluate';
import { matchDocument } from './match';
import { costUsd, MistralAccessError, MistralConfig } from './mistral';
import { PaperlessSource } from './paperlessSource';
import { renderReport } from './report';

const required = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set`);
  return value;
};
const baseUrl = (value: string) => value.replace(/\/+$/, '');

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
  const mistral: MistralConfig = {
    apiKey: required('MISTRAL_API_KEY'),
    model: process.env.MISTRAL_MODEL || 'mistral-small-latest',
    baseUrl: baseUrl(process.env.MISTRAL_BASE_URL || 'https://api.mistral.ai/v1'),
    language: parseLanguage(process.env.LANGUAGE),
  };
  const contracts = await getJson<Contract[]>(
    `${baseUrl(required('CONTRACTS_API_URL'))}/contracts`,
    `Bearer ${required('CONTRACTS_API_TOKEN')}`
  );
  if (contracts.length === 0) throw new Error('No contracts found');

  const source = new PaperlessSource(paperlessUrl, required('PAPERLESS_API_TOKEN'));
  const [tags, documents] = await Promise.all([source.listTags(), source.listDocuments()]);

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
  const total = { inputTokens: 0, outputTokens: 0 };
  for (const { id, expected } of sample) {
    const item: EvaluatedDocument = {
      doc: { id, title: `Document ${id}`, created: '', correspondent: null },
      url: `${paperlessUrl}/documents/${id}/details`,
      expected,
    };
    try {
      const doc = await source.getDocument(id);
      item.doc = { id, title: doc.title, created: doc.created, correspondent: doc.correspondent };
      const { result, usage } = await matchDocument(doc, contracts, mistral);
      item.result = result;
      total.inputTokens += usage.inputTokens;
      total.outputTokens += usage.outputTokens;
    } catch (error) {
      // Wrong key or no access: the remaining documents would fail the same way.
      if (error instanceof MistralAccessError) throw error;
      item.error = error instanceof Error ? error.message : String(error);
    }
    items.push(item);
    if (items.length % 10 === 0) console.log(`${items.length}/${sample.length}`);
  }

  // Default is outside the repo: the report contains personal data.
  const runId = new Date().toISOString().replace(/[:.]/g, '-');
  const out = path.resolve(values.out ?? path.join(os.tmpdir(), `contracts-dry-run-${runId}.html`));
  await fs.writeFile(out, renderReport(items, contracts, runId), { mode: 0o600, flag: 'wx' });
  const cost = costUsd(mistral.model, total);
  console.log(`\n${summarize(items)}\n\nMistral cost: ${cost === null ? 'unknown' : `about $${cost.toFixed(2)}`}\n\nReport (contains personal data): ${out}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
