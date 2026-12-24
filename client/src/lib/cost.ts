import { Contract } from '@/types/contract';

const MONTHLY_FACTOR: Record<Contract['frequency'], number> = {
  monthly: 1,
  quarterly: 1 / 3,
  yearly: 1 / 12,
  weekly: 4.33,
  'bi-weekly': 2.17,
  'one-time': 1 / 12,
};

/** Monthly spend of active contracts, kept apart per currency. */
export const getMonthlySpend = (contracts: Contract[]): { currency: string; amount: number }[] => {
  const totals = new Map<string, number>();
  for (const c of contracts) {
    if (c.status !== 'active' || !c.amount) continue;
    const monthly = c.amount * (MONTHLY_FACTOR[c.frequency] ?? 0);
    totals.set(c.currency, (totals.get(c.currency) ?? 0) + monthly);
  }
  return [...totals].map(([currency, amount]) => ({ currency, amount })).sort((a, b) => b.amount - a.amount);
};
