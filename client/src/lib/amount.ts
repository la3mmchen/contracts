import { language } from '@/i18n';

/** For an input field: no grouping, the decimal sign of the language. */
export const amountToInput = (amount?: number | null): string => {
  if (amount === undefined || amount === null) return '';
  return language === 'de' ? String(amount).replace('.', ',') : String(amount);
};

/**
 * Reads an amount as people type it: "12,50", "12.50", "1.234,56" or "1,234.56".
 * Only "1.234" and "1,234" depend on the language. null: not an amount. A
 * number field can't be used for this: depending on the language of the browser
 * it drops the comma and turns "12,50" into 1250.
 */
export const parseAmount = (text: string): number | null => {
  const value = text.replace(/[\s\u00a0]/g, '');
  const [decimal, grouping] = language === 'de' ? [',', '.'] : ['.', ','];
  const toNumber = (group: string, point: string) => Number(value.split(group).join('').replace(point, '.'));
  const matches = (group: string, point: string) =>
    new RegExp(`^(\\d+|\\d{1,3}(\\${group}\\d{3})+)(\\${point}\\d{1,2})?$`).test(value);
  if (matches(grouping, decimal)) return toNumber(grouping, decimal);
  // The other way of writing it, as long as it can't mean anything else.
  const isAmbiguous = new RegExp(`^\\d+\\${decimal}\\d{3}$`).test(value);
  return !isAmbiguous && matches(decimal, grouping) ? toNumber(decimal, grouping) : null;
};
