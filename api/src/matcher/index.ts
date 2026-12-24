import path from 'path';
import { extractFinding } from '../finder/extract';
import { Finder } from '../finder/finder';
import { parseLanguage } from '../language';
import { assignNeeds, readFacts } from '../overview/ask';
import { Overview } from '../overview/service';
import { matchDocument } from './match';
import { Matcher } from './matcher';
import { PaperlessSource } from './paperlessSource';
import { MatchStore } from './store';

const trimSlash = (value: string) => value.replace(/\/+$/, '');

/** Build everything that uses Mistral from the environment. Without a key, nothing is analysed. */
export function createMatcher(env: NodeJS.ProcessEnv = process.env): { matcher: Matcher; finder: Finder; overview: Overview } {
  const dataDir = env.CONTRACTS_DATA_DIR || path.join(process.cwd(), 'data');
  const { PAPERLESS_URL, PAPERLESS_API_TOKEN, MISTRAL_API_KEY } = env;
  const baseUrl = trimSlash(env.MISTRAL_BASE_URL || 'https://api.mistral.ai/v1');
  const interval = Number(env.MATCHER_INTERVAL_MINUTES || 60);
  if (!Number.isFinite(interval) || interval < 1) throw new Error('MATCHER_INTERVAL_MINUTES must be 1 or more');
  const finderMonths = Number(env.FINDER_MONTHS || 6);
  if (!Number.isInteger(finderMonths) || finderMonths < 1) throw new Error('FINDER_MONTHS must be 1 or more');
  const language = parseLanguage(env.LANGUAGE);
  const dir = env.MATCHER_DATA_DIR || path.join(dataDir, 'matcher');
  const createSource = () =>
    PAPERLESS_URL && PAPERLESS_API_TOKEN ? new PaperlessSource(trimSlash(PAPERLESS_URL), PAPERLESS_API_TOKEN) : null;
  const shared = {
    model: env.MISTRAL_MODEL || 'mistral-small-latest',
    auto: env.MATCHER_AUTO === 'true',
    intervalMinutes: interval,
  };
  const matcher = new Matcher({
    ...shared,
    store: new MatchStore(dir),
    source: createSource(),
    match: MISTRAL_API_KEY
      ? (doc, contracts, model) => matchDocument(doc, contracts, { apiKey: MISTRAL_API_KEY, model, baseUrl, language })
      : null,
    requiredTag: env.MATCHER_REQUIRED_TAG || undefined,
  });
  const finder = new Finder({
    ...shared,
    dir: path.join(dir, 'finder'),
    months: finderMonths,
    matcher,
    source: createSource(),
    extract: MISTRAL_API_KEY ? (doc, model) => extractFinding(doc, { apiKey: MISTRAL_API_KEY, model, baseUrl, language }) : null,
  });
  const overview = new Overview({
    ...shared,
    dir: path.join(dir, 'overview'),
    language,
    matcher,
    finder,
    source: createSource(),
    assign: MISTRAL_API_KEY ? (items, needs, model) => assignNeeds(items, needs, { apiKey: MISTRAL_API_KEY, model, baseUrl, language }) : null,
    read: MISTRAL_API_KEY ? (doc, contract, model) => readFacts(doc, contract, { apiKey: MISTRAL_API_KEY, model, baseUrl, language }) : null,
  });
  return { matcher, finder, overview };
}
