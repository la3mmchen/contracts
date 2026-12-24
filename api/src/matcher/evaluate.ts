import { Contract } from '../types/contract';
import { MatchDocument, MatchResult } from './rules';

export interface EvaluatedDocument {
  doc: Pick<MatchDocument, 'id' | 'title' | 'created' | 'correspondent'>;
  url: string;
  // Contracts whose Paperless tag is on the document. Empty: nothing known.
  expected: string[];
  result?: MatchResult;
  error?: string;
}

/** The Paperless tag that marks documents of this contract. */
export const contractTag = (contract: Contract) =>
  (contract.paperlessTag?.trim() || `c:${contract.id.substring(0, 8)}`).toLowerCase();

export const isCorrect = (item: EvaluatedDocument) =>
  item.result?.kind === 'link' && item.expected.includes(item.result.contractId!);

/** Seeded shuffle, so the same seed tests the same documents again. */
export function shuffle<T>(items: T[], seed: number): T[] {
  const result = [...items];
  let state = seed >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Up to half tagged documents (to measure), the rest untagged (to review). */
export function pickSample<T extends { expected: string[] }>(items: T[], limit: number, seed: number): T[] {
  const mixed = shuffle(items, seed);
  const tagged = mixed.filter((item) => item.expected.length > 0);
  const untagged = mixed.filter((item) => item.expected.length === 0);
  const taggedCount = Math.min(tagged.length, Math.max(Math.floor(limit / 2), limit - untagged.length));
  return [...tagged.slice(0, taggedCount), ...untagged.slice(0, limit - taggedCount)];
}

const share = (part: number, total: number) =>
  total === 0 ? 'none' : `${part} of ${total} (${Math.round((part / total) * 100)}%)`;

/** Numbers only: no titles, names or document text. */
export function summarize(items: EvaluatedDocument[]): string {
  const done = items.filter((item) => item.result);
  const tagged = done.filter((item) => item.expected.length > 0);
  const untagged = done.filter((item) => item.expected.length === 0);
  const links = tagged.filter((item) => item.result!.kind === 'link');
  const lines = [
    `Documents: ${items.length}, failed: ${items.length - done.length}`,
    '',
    `Tagged documents (the tag is the expected answer): ${tagged.length}`,
    `  Right contract:  ${share(links.filter(isCorrect).length, tagged.length)}`,
    `  Wrong contract:  ${share(links.filter((item) => !isCorrect(item)).length, tagged.length)}`,
    `  Not linked:      ${share(tagged.length - links.length, tagged.length)}`,
    '',
    'Links on tagged documents that are right, by source and confidence:',
  ];
  const groups: [string, (result: MatchResult) => boolean][] = [
    ['number found', (r) => r.source === 'rule'],
    ['AI >= 0.9', (r) => r.source === 'ai' && r.confidence >= 0.9],
    ['AI 0.7-0.9', (r) => r.source === 'ai' && r.confidence >= 0.7 && r.confidence < 0.9],
    ['AI < 0.7', (r) => r.source === 'ai' && r.confidence < 0.7],
  ];
  for (const [label, test] of groups) {
    const group = links.filter((item) => test(item.result!));
    lines.push(`  ${label.padEnd(15)}  ${share(group.filter(isCorrect).length, group.length)}`);
  }
  lines.push('', `Untagged documents (check these in the report): ${untagged.length}`);
  for (const kind of ['link', 'new-contract', 'unrelated'] as const) {
    lines.push(`  ${kind.padEnd(15)}  ${untagged.filter((item) => item.result!.kind === kind).length}`);
  }
  return lines.join('\n');
}
