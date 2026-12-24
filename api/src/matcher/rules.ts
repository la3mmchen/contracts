import { Contract, DocumentRole } from '../types/contract';

export interface MatchDocument {
  id: number;
  title: string;
  created: string;
  correspondent: string | null;
  documentType: string | null;
  content: string;
}

export interface MatchResult {
  kind: 'link' | 'new-contract' | 'unrelated';
  contractId?: string; // internal id (UUID), set for kind 'link'
  role?: DocumentRole;
  source: 'rule' | 'ai';
  confidence: number; // 0..1
  reason: string;
}

const IDENTIFIER_FIELD = /nummer|number|\bnr\b|\bno\b|police|policy|zähler/i;
const IBAN = /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/;
const DATE = /^(\d{4}[-./]\d{1,2}[-./]\d{1,2}|\d{1,2}[-./]\d{1,2}[-./]\d{4})$/;

const normalize = (value: string) => value.toUpperCase().replace(/[^\p{L}\p{N}]/gu, '');

/**
 * Contract, customer or policy numbers that can identify a contract in a text.
 * Short values, dates and IBANs are left out: they show up in unrelated
 * documents (an IBAN is often the user's own).
 */
export function contractIdentifiers(contract: Contract): string[] {
  const values = [
    contract.reference,
    // Contracts made by the ingest webhook have the document id in here.
    contract.contractId?.startsWith('paperless-') ? undefined : contract.contractId,
    ...Object.entries(contract.customFields ?? {})
      .filter(([key]) => IDENTIFIER_FIELD.test(key))
      .map(([, value]) => value),
  ];
  const identifiers = values
    .filter((value): value is string => typeof value === 'string' && !DATE.test(value.trim()))
    .map(normalize)
    .filter((value) => value.length >= 6 && (value.match(/\d/g)?.length ?? 0) >= 4 && !IBAN.test(value));
  return [...new Set(identifiers)];
}

// Allows separators inside the number ("12 34-56"), but not extra digits or
// letters around it.
function containsIdentifier(text: string, identifier: string): boolean {
  const pattern = [...identifier].join('[ \\t./-]*');
  return new RegExp(`(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`, 'iu').test(text);
}

export function guessRole(doc: MatchDocument): DocumentRole {
  const label = `${doc.documentType ?? ''} ${doc.title}`.toLowerCase();
  if (/kündigung|cancellation/.test(label)) return 'cancellation';
  if (/beitragsanpassung|preisanpassung|preiserhöhung|beitragserhöhung|price change/.test(label)) return 'price-change';
  if (/rechnung|invoice|abrechnung/.test(label)) return 'invoice';
  if (/vertrag|police|versicherungsschein|contract|policy/.test(label)) return 'contract';
  return 'other';
}

/** Match by number. Returns null unless exactly one contract fits. */
export function matchByRules(doc: MatchDocument, contracts: Contract[]): MatchResult | null {
  const text = `${doc.title}\n${doc.content}`;
  const hits = contracts.filter((contract) =>
    contractIdentifiers(contract).some((identifier) => containsIdentifier(text, identifier))
  );
  if (hits.length !== 1) return null;
  return {
    kind: 'link',
    contractId: hits[0].id,
    role: guessRole(doc),
    source: 'rule',
    confidence: 1,
    reason: 'A contract or customer number appears in the document',
  };
}
