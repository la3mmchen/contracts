import { Contract } from '@/types/contract';
import { daysUntil, describeDaysUntil, formatDate } from '@/lib/dates';
import { cn } from '@/lib/utils';

/** The end date, highlighted when an active contract ends within 30 days or already has. */
export const EndDate = ({ contract, className }: { contract: Contract; className?: string }) => {
  const days = daysUntil(contract.endDate);
  if (days === null) return <span className={cn('text-muted-foreground', className)}>No end date</span>;
  const urgent = contract.status === 'active' && days <= 30;
  return (
    <span className={cn(urgent ? 'font-medium text-warning' : 'text-muted-foreground', className)} title={formatDate(contract.endDate)}>
      {days < 0 ? 'Ended' : 'Ends'} {urgent && days >= 0 ? describeDaysUntil(days) : formatDate(contract.endDate)}
    </span>
  );
};
