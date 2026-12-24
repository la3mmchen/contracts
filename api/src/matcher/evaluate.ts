import { createHash } from 'crypto';
import { Contract } from '../types/contract';
import { MatchDocument, MatchResult } from './types';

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

/**
 * Random but repeatable order. It depends only on seed and id, so adding or
 * deleting a document does not change the order of the others.
 */
export function shuffle<T extends { id: number }>(items: T[], seed: number): T[] {
  const key = (item: T) => createHash('sha256').update(`${seed}:${item.id}`).digest('hex');
  return items
    .map((item) => ({ item, key: key(item) }))
    .sort((a, b) => (a.key < b.key ? -1 : 1))
    .map(({ item }) => item);
}

/** Up to half tagged documents (to measure), the rest untagged (to review). */
export function pickSample<T extends { id: number; expected: string[] }>(items: T[], limit: number, seed: number): T[] {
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
    'Links on tagged documents that are right, by kind of evidence:',
  ];
  const groups: [string, (result: MatchResult) => boolean][] = [
    ['number + AI', (r) => r.source === 'rule' && !r.check],
    ['AI only', (r) => r.source === 'ai' && !r.check],
    ['flagged', (r) => Boolean(r.check)],
  ];
  for (const [label, test] of groups) {
    const group = links.filter((item) => test(item.result!));
    lines.push(`  ${label.padEnd(15)}  ${share(group.filter(isCorrect).length, group.length)}`);
  }
  const flagged = links.filter((item) => item.result!.check);
  const wrong = links.filter((item) => !isCorrect(item));
  lines.push(`  Wrong ones that were flagged: ${share(flagged.filter((item) => !isCorrect(item)).length, wrong.length)}`);
  lines.push('', `Untagged documents (check these in the report): ${untagged.length}`);
  for (const kind of ['link', 'new-contract', 'unrelated'] as const) {
    lines.push(`  ${kind.padEnd(15)}  ${untagged.filter((item) => item.result!.kind === kind).length}`);
  }
  lines.push(`  flagged          ${untagged.filter((item) => item.result!.check).length}`);
  return lines.join('\n');
}
