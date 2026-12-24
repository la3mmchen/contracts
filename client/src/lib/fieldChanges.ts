import { Contract } from '@/types/contract';
import { getCategoryDisplayName } from '@/config/categories';
import { getFrequencyDisplayName } from '@/config/frequencies';
import { getStatusDisplayName } from '@/config/statuses';
import { formatCurrency } from '@/lib/currencyFormatter';
import { formatDate } from '@/lib/dates';
import { t } from '@/i18n';

export interface FieldChange {
  key: string;
  label: string;
  from: string;
  to: string;
}

/** Fields the matcher can suggest. */
const labelFor = (key: string): string => {
  const { fields } = t;
  const labels: Record<string, string> = {
    ...fields,
    contactInfo: fields.contact,
    familyMember: fields.person,
  };
  return labels[key] ?? key.replace(/([A-Z])/g, ' $1').toLowerCase().replace(/^./, (c) => c.toUpperCase());
};

const formatValue = (key: string, value: unknown, currency: string): string => {
  if (value === undefined || value === null || value === '') return '–';
  switch (key) {
    case 'amount':
      return formatCurrency(Number(value), currency);
    case 'startDate':
    case 'endDate':
      return formatDate(String(value), String(value));
    case 'status':
      return getStatusDisplayName(String(value));
    case 'category':
      return getCategoryDisplayName(String(value));
    case 'frequency':
      return getFrequencyDisplayName(String(value));
  }
  if (typeof value === 'boolean') return value ? t.common.yes : t.common.no;
  if (Array.isArray(value)) return value.join(', ') || '–';
  if (typeof value === 'object') {
    return Object.entries(value).filter(([, v]) => v).map(([k, v]) => `${labelFor(k)}: ${v}`).join(', ') || '–';
  }
  return String(value);
};

/** Proposed values next to the current ones, leaving out what would not change. */
export const getFieldChanges = (proposed: Partial<Contract> = {}, current?: Contract): FieldChange[] => {
  const before = (current ?? {}) as Record<string, unknown>;
  const newCurrency = proposed.currency ?? current?.currency ?? 'EUR';
  return Object.entries(proposed)
    .map(([key, value]) => ({
      key,
      label: labelFor(key),
      from: formatValue(key, before[key], current?.currency ?? newCurrency),
      to: formatValue(key, value, newCurrency),
    }))
    .filter((change) => change.from !== change.to);
};
