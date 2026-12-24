import path from 'path';
import { matchDocument } from './match';
import { Matcher } from './matcher';
import { PaperlessSource } from './paperlessSource';
import { MatchStore } from './store';

const trimSlash = (value: string) => value.replace(/\/+$/, '');

/** Build the matcher from the environment. Without a Mistral key it stays off. */
export function createMatcher(env: NodeJS.ProcessEnv = process.env): Matcher {
  const dataDir = env.CONTRACTS_DATA_DIR || path.join(process.cwd(), 'data');
  const { PAPERLESS_URL, PAPERLESS_API_TOKEN, MISTRAL_API_KEY } = env;
  const baseUrl = trimSlash(env.MISTRAL_BASE_URL || 'https://api.mistral.ai/v1');
  const interval = Number(env.MATCHER_INTERVAL_MINUTES || 60);
  if (!Number.isFinite(interval) || interval < 1) throw new Error('MATCHER_INTERVAL_MINUTES must be 1 or more');
  return new Matcher({
    store: new MatchStore(env.MATCHER_DATA_DIR || path.join(dataDir, 'matcher')),
    source: PAPERLESS_URL && PAPERLESS_API_TOKEN ? new PaperlessSource(trimSlash(PAPERLESS_URL), PAPERLESS_API_TOKEN) : null,
    match: MISTRAL_API_KEY
      ? (doc, contracts, model) => matchDocument(doc, contracts, { apiKey: MISTRAL_API_KEY, model, baseUrl })
      : null,
    model: env.MISTRAL_MODEL || 'mistral-small-latest',
    auto: env.MATCHER_AUTO === 'true',
    intervalMinutes: interval,
    requiredTag: env.MATCHER_REQUIRED_TAG || undefined,
  });
}
