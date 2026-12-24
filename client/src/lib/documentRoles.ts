import type { DocumentRole } from '@/types/contract';

export const DOCUMENT_ROLES: { value: DocumentRole; label: string }[] = [
  { value: 'contract', label: 'Contract' },
  { value: 'invoice', label: 'Invoice' },
  { value: 'price-change', label: 'Price change' },
  { value: 'cancellation', label: 'Cancellation' },
  { value: 'other', label: 'Other' },
];

/** A starting point for the role, taken from Paperless' own document type. */
export const guessRole = (documentType: string | null): DocumentRole => {
  const type = documentType?.toLowerCase() ?? '';
  if (/invoice|rechnung|bill/.test(type)) return 'invoice';
  if (/contract|vertrag|policy|police/.test(type)) return 'contract';
  if (/cancel|kündigung|termination/.test(type)) return 'cancellation';
  return 'other';
};
