import { createHash } from 'crypto';
import { Contract, ContractTerms } from '../types/contract';
import { DocumentFacts, OverviewState, Proposal, ProposalKind } from './types';

const MONTHLY_FACTOR: Record<Contract['frequency'], number> = {
  monthly: 1, quarterly: 1 / 3, yearly: 1 / 12, weekly: 4.33, 'bi-weekly': 2.17, 'one-time': 1 / 12,
};
// The same factors as the total on the contracts page, so both show one number.
export const monthlyAmount = (contract: Pick<Contract, 'amount' | 'frequency'>) =>
  (contract.amount ?? 0) * (MONTHLY_FACTOR[contract.frequency] ?? 0);

export const decisionKey = (contractId: string, documentId: number, kind: ProposalKind) => `${contractId}|${documentId}|${kind}`;
export const shortHash = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 16);

function termsOf({ facts }: DocumentFacts): ContractTerms | null {
  if (!facts) return null;
  const { noticeValue, noticeUnit, noticeTo, renewalMonths, termEnd } = facts;
  const hasNotice = noticeValue !== null && noticeUnit !== null;
  if (!hasNotice && !termEnd) return null;
  return {
    ...(termEnd && { termEnd }),
    ...(hasNotice && { noticeValue: noticeValue!, noticeUnit: noticeUnit! }),
    ...(hasNotice && noticeTo && { noticeTo }),
    ...(renewalMonths !== null && { renewalMonths }),
  };
}

const sameTerms = (a: ContractTerms = {}, b: ContractTerms) =>
  (Object.keys(b) as (keyof ContractTerms)[]).every((key) => a[key] === b[key]);

/** Differences between a contract and what its documents say, at most one per kind. */
export function buildProposals(
  contract: Contract,
  documents: DocumentFacts[],
  decisions: OverviewState['decisions'],
  linked: Set<number>
): Proposal[] {
  const newestFirst = documents
    .filter((doc) => doc.facts)
    .sort((a, b) => b.created.localeCompare(a.created) || b.documentId - a.documentId);
  const decisionOn = (doc: DocumentFacts, kind: ProposalKind) => decisions[decisionKey(contract.id, doc.documentId, kind)]?.status;
  const build = (doc: DocumentFacts, kind: ProposalKind, quote: string | null, rest: Pick<Proposal, 'current' | 'proposed'> & Partial<Proposal>): Proposal => ({
    // A new reading with other values is a new proposal.
    id: shortHash(JSON.stringify([contract.id, doc.documentId, kind, rest.proposed])),
    kind, contractId: contract.id, documentId: doc.documentId, documentTitle: doc.title, documentDate: doc.created,
    linkConfirmed: linked.has(doc.documentId), quote, quoteFound: !doc.unverified?.includes(kind), ...rest,
  });
  const proposals: Proposal[] = [];

  // Terms: from the newest document that has any. A rejected one makes room for the next.
  for (const doc of newestFirst) {
    const terms = termsOf(doc);
    if (!terms) continue;
    const decision = decisionOn(doc, 'terms');
    if (decision === 'rejected') continue;
    if (decision !== 'accepted' && !sameTerms(contract.terms, terms)) {
      proposals.push(build(doc, 'terms', doc.facts!.termsQuote, {
        current: { terms: contract.terms }, proposed: { terms: { ...contract.terms, ...terms } },
      }));
    }
    break;
  }

  // Price: only the newest one counts, older documents are outdated by definition.
  const priced = newestFirst.find((doc) => doc.facts!.amount !== null && doc.facts!.frequency !== null);
  if (priced && contract.frequency !== 'one-time' && !decisionOn(priced, 'price')) {
    const facts = priced.facts!;
    const proposed = { amount: facts.amount!, frequency: facts.frequency!, currency: facts.currency ?? contract.currency };
    const before = monthlyAmount(contract);
    const after = monthlyAmount(proposed);
    const isDifferent = Math.abs(after - before) > Math.max(0.01, Math.abs(before) * 0.01) || proposed.currency !== contract.currency;
    if (isDifferent) {
      proposals.push(build(priced, 'price', facts.amountQuote, {
        current: { amount: contract.amount, frequency: contract.frequency, currency: contract.currency },
        proposed,
        ...(contract.amount && proposed.currency === contract.currency && { monthlyChange: Math.round((after - before) * 100) / 100 }),
        previousAmount: facts.previousAmount,
        validFrom: facts.validFrom,
      }));
    }
  }

  // Ended: unless there is later mail that shows the contract went on.
  const ended = newestFirst.find((doc) => doc.facts!.ended);
  if (ended && !decisionOn(ended, 'ended')) {
    const endsOn = ended.facts!.endsOn;
    const from = endsOn && endsOn > ended.created ? endsOn : ended.created;
    const goesOn = newestFirst.some((doc) => !doc.facts!.ended && doc.created > from && doc.role !== 'other');
    if (!goesOn) {
      proposals.push(build(ended, 'ended', ended.facts!.endedQuote, {
        current: { status: contract.status, endDate: contract.endDate },
        proposed: { status: 'cancelled', ...(endsOn && { endDate: endsOn }) },
      }));
    }
  }
  return proposals;
}
