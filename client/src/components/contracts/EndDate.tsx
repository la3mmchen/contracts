import { t } from '@/i18n';
import { Contract } from '@/types/contract';
import { daysUntil, describeDaysUntil, formatDate } from '@/lib/dates';
import { cn } from '@/lib/utils';

/** The end date, highlighted when an active contract ends within 30 days or already has. */
export const EndDate = ({ contract, className }: { contract: Contract; className?: string }) => {
  const days = daysUntil(contract.endDate);
  if (days === null) return <span className={cn('text-muted-foreground', className)}>{t.dates.noEnd}</span>;
  const urgent = contract.status === 'active' && days <= 30;
  const date = formatDate(contract.endDate);
  const text = days < 0 ? t.dates.ended(date) : urgent ? t.dates.endsSoon(describeDaysUntil(days)) : t.dates.ends(date);
  return (
    <span className={cn(urgent ? 'font-medium text-warning' : 'text-muted-foreground', className)} title={date}>
      {text}
    </span>
  );
};
