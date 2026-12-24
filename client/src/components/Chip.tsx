import type { ReactNode } from 'react';
import { t } from '@/i18n';
import type { Contract } from '@/types/contract';
import { getStatusDisplayName } from '@/config/statuses';
import { cn } from '@/lib/utils';

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

const TONES: Record<Tone, string> = {
  neutral: 'bg-muted text-muted-foreground border-transparent',
  success: 'bg-success/10 text-success border-success/25',
  warning: 'bg-warning/10 text-warning border-warning/25',
  danger: 'bg-destructive/10 text-destructive border-destructive/25',
  info: 'bg-info/10 text-info border-info/25',
};

interface ChipProps {
  children: ReactNode;
  tone?: Tone;
  onClick?: () => void;
  title?: string;
  className?: string;
}

export const Chip = ({ children, tone = 'neutral', onClick, title, className }: ChipProps) => {
  const classes = cn(
    'inline-flex items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 text-xs font-medium [&_svg]:h-3 [&_svg]:w-3',
    TONES[tone],
    onClick && 'relative z-10 hover:border-current',
    className,
  );
  return onClick ? (
    <button type="button" className={classes} onClick={onClick} title={title}>
      {children}
    </button>
  ) : (
    <span className={classes} title={title}>
      {children}
    </span>
  );
};

const STATUS_TONES: Record<Contract['status'], Tone> = {
  active: 'success',
  expired: 'danger',
  cancelled: 'info',
  terminated: 'warning',
  closed: 'neutral',
};

export const StatusChip = ({ status, onClick }: { status: Contract['status']; onClick?: () => void }) => (
  <Chip tone={STATUS_TONES[status]} onClick={onClick} title={onClick ? t.chips.byStatus : undefined}>
    {getStatusDisplayName(status)}
  </Chip>
);
