import { Contract } from '@/types/contract';
import { isIncome } from '@/lib/cost';
import { formatCurrency } from '@/lib/currencyFormatter';
import { cn } from '@/lib/utils';

/** Income has a plus sign and its own colour. */
export const ContractAmount = ({ contract, className }: { contract: Contract; className?: string }) => {
  const income = isIncome(contract);
  return (
    <span className={cn('tabular-nums', income && 'text-success', className)}>
      {income && '+'}
      {formatCurrency(Math.abs(contract.amount ?? 0), contract.currency)}
    </span>
  );
};
