import { Contract } from '@/types/contract';
import { t } from '@/i18n';
import { getFrequencyDisplayName } from '@/config/frequencies';
import { formatCurrency } from '@/lib/currencyFormatter';

const MONTHLY_FACTOR: Record<Contract['frequency'], number> = {
  monthly: 1,
  quarterly: 1 / 3,
  yearly: 1 / 12,
  weekly: 4.33,
  'bi-weekly': 2.17,
  'one-time': 1 / 12,
};

/** A negative amount is an older way to enter income. */
export const isIncome = (c: Pick<Contract, 'direction' | 'amount'>): boolean => c.direction === 'income' || (c.amount ?? 0) < 0;

/** Always positive; `isIncome` says which way the money goes. */
export const getMonthlyAmount = (c: Pick<Contract, 'amount' | 'frequency'>): number =>
  Math.abs(c.amount ?? 0) * (MONTHLY_FACTOR[c.frequency] ?? 0);

type CurrencyTotal = { currency: string; amount: number };

const sumPerCurrency = (contracts: Contract[]): CurrencyTotal[] => {
  const totals = new Map<string, number>();
  for (const c of contracts) {
    if (c.status !== 'active' || !c.amount) continue;
    totals.set(c.currency, (totals.get(c.currency) ?? 0) + getMonthlyAmount(c));
  }
  return [...totals].map(([currency, amount]) => ({ currency, amount })).sort((a, b) => b.amount - a.amount);
};

/** Monthly spend of active contracts, kept apart per currency. Income is not spending. */
export const getMonthlySpend = (contracts: Contract[]): CurrencyTotal[] => sumPerCurrency(contracts.filter((c) => !isIncome(c)));

export const getMonthlyIncome = (contracts: Contract[]): CurrencyTotal[] => sumPerCurrency(contracts.filter(isIncome));

export const formatPayment = ({ amount, currency, frequency }: Partial<Contract>): string =>
  amount
    ? [formatCurrency(Math.abs(amount), currency ?? 'EUR'), frequency && getFrequencyDisplayName(frequency).toLowerCase()].filter(Boolean).join(' ')
    : t.money.noAmount;
