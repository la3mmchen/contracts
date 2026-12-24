import { createHash } from 'crypto';
import { MatchRecord } from '../matcher/types';
import { Contract } from '../types/contract';
import { Candidate, CandidateDocument, Decision, Extraction, Finding, FindingCategory } from './types';

const LEGAL_FORMS =
  /(^|\s)(gmbh|mbh|ag|se|kg|kgaa|ohg|ug|haftungsbeschränkt|co|e\s?v|e\s?g|e\s?k|aör|vvag|a\s?g|inc|ltd|llc|sarl|s\s?a|bv|plc|europe|deutschland|germany)(?=\s|$)/gu;

/** "Example Energy Deutschland GmbH & Co. KG" and "example-energy" are the same. */
export function providerKey(name: string): string {
  const plain = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  let short = plain;
  // Repeat: neighbouring matches share the space between them.
  for (let previous = ''; previous !== short; ) {
    previous = short;
    short = short.replace(LEGAL_FORMS, ' ').replace(/\s+/g, ' ').trim();
  }
  return short || plain;
}

const MONTH = 30.44 * 24 * 60 * 60 * 1000;

function mostCommon<T>(values: T[]): T | undefined {
  const counts = new Map<T, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

const unique = (values: (string | null)[]) => [...new Set(values.filter((v): v is string => Boolean(v?.trim())))];

function similarContracts(provider: string, contracts: Contract[]): string[] {
  const words = (value?: string) => providerKey(value ?? '').split(' ').filter((word) => word.length >= 4);
  const wanted = new Set(words(provider));
  return contracts
    .filter((contract) => {
      if (providerKey(contract.company ?? '') === providerKey(provider)) return true;
      return [...words(contract.company), ...words(contract.name)].some((word) => wanted.has(word));
    })
    .map((contract) => contract.id);
}

function activityOf(documents: CandidateDocument[], now: number): Candidate['activity'] {
  const last = documents[documents.length - 1];
  if (last.signal === 'termination') return 'terminated';
  const months = (now - new Date(last.created).getTime()) / MONTH;
  if (months <= 18) return 'active';
  return months <= 36 ? 'unclear' : 'old';
}

function statusOf(decision: Decision | undefined, documents: CandidateDocument[]): Candidate['status'] {
  if (!decision) return 'open';
  if (decision.status === 'dismissed') return 'dismissed';
  // Marked as ended, but there is newer mail: show it again.
  const known = new Set(decision.documentIds);
  const isNews = documents.some((d) => !known.has(d.documentId) && d.created > decision.lastSeen && d.signal !== 'termination');
  return isNews ? 'open' : 'ended';
}

const ACTIVITY_ORDER = ['active', 'unclear', 'terminated', 'old'];

/** Group the findings of single documents into suspected contracts. */
export function buildCandidates(
  extractions: Extraction[],
  records: Map<number, MatchRecord>, // only documents without a contract
  contracts: Contract[],
  decisions: Record<string, Decision>,
  now = Date.now()
): Candidate[] {
  const byProvider = new Map<string, { extraction: Extraction; finding: Finding; record: MatchRecord }[]>();
  for (const extraction of extractions) {
    const record = records.get(extraction.documentId);
    if (!extraction.finding || !record) continue;
    const key = providerKey(extraction.finding.provider);
    byProvider.set(key, [...(byProvider.get(key) ?? []), { extraction, finding: extraction.finding, record }]);
  }

  const candidates: Candidate[] = [];
  for (const [key, entries] of byProvider) {
    // An insurer and a bank with the same name are two contracts. "other" says
    // nothing, so it joins the category if there is exactly one.
    const named = new Set(entries.map((e) => e.finding.category).filter((category) => category !== 'other'));
    const single = named.size === 1 ? [...named][0] : undefined;
    const byCategory = new Map<FindingCategory, typeof entries>();
    for (const entry of entries) {
      const category = entry.finding.category === 'other' && single ? single : entry.finding.category;
      byCategory.set(category, [...(byCategory.get(category) ?? []), entry]);
    }

    for (const [category, group] of byCategory) {
      const documents: CandidateDocument[] = group
        .map(({ finding, record }) => ({
          documentId: record.documentId,
          title: record.document.title,
          created: record.document.created.slice(0, 10),
          correspondent: record.document.correspondent,
          subject: finding.subject,
          signal: finding.signal,
          amount: finding.amount,
          currency: finding.currency,
          reference: finding.reference,
          reason: finding.reason,
        }))
        .sort((a, b) => a.created.localeCompare(b.created) || a.documentId - b.documentId);
      const newestFirst = [...documents].reverse();
      const withAmount = newestFirst.find((doc) => doc.amount !== null);
      const provider = mostCommon(group.map((e) => e.finding.provider))!;
      const id = createHash('sha256').update(`${key}|${category}`).digest('hex').slice(0, 16);
      candidates.push({
        id,
        provider,
        category,
        status: statusOf(decisions[id], documents),
        activity: activityOf(documents, now),
        strength: documents.length > 1 || documents[0].signal !== 'other' ? 'strong' : 'weak',
        subjects: unique(newestFirst.map((doc) => doc.subject)),
        references: unique(newestFirst.map((doc) => doc.reference)),
        firstSeen: documents[0].created,
        lastSeen: documents[documents.length - 1].created,
        frequency: mostCommon(group.map((e) => e.finding.frequency).filter((f) => f !== 'unknown')) ?? 'unknown',
        amount: withAmount?.amount ?? null,
        currency: withAmount?.currency ?? null,
        similarContractIds: similarContracts(provider, contracts),
        documents: newestFirst,
      });
    }
  }
  return candidates.sort(
    (a, b) =>
      ACTIVITY_ORDER.indexOf(a.activity) - ACTIVITY_ORDER.indexOf(b.activity) ||
      Number(a.strength === 'weak') - Number(b.strength === 'weak') ||
      b.lastSeen.localeCompare(a.lastSeen)
  );
}
