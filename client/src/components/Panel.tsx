import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface PanelProps {
  title: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}

export const Panel = ({ title, action, children, className }: PanelProps) => (
  <section className={cn('rounded-lg border bg-card', className)}>
    <div className="flex min-h-12 items-center justify-between gap-2 border-b px-4 py-1.5">
      <h2 className="text-sm font-semibold">{title}</h2>
      {action}
    </div>
    <div className="p-4">{children}</div>
  </section>
);
