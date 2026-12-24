import { Link, useLocation } from 'react-router-dom';
import { t } from '@/i18n';
import { useFinderStatus } from '@/hooks/useFinder';
import { cn } from '@/lib/utils';

/** On a phone both pages share one place in the bottom bar. On a desktop each has its own in the sidebar. */
export const InboxSwitch = () => {
  const { pathname } = useLocation();
  const { data: status, error } = useFinderStatus();
  if (!status && !error) return null;
  const tabs = [
    { to: '/review', label: t.finder.switchDocuments },
    { to: '/missing-contracts', label: t.finder.title },
  ];
  return (
    <nav aria-label={t.review.title} className="grid grid-cols-2 rounded-lg bg-muted p-1 md:hidden">
      {tabs.map(({ to, label }) => (
        <Link
          key={to}
          to={to}
          aria-current={pathname === to ? 'page' : undefined}
          className={cn(
            'flex h-10 items-center justify-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground',
            pathname === to && 'bg-card text-foreground shadow-sm',
          )}
        >
          {label}
          {to === '/missing-contracts' && !!status?.counts.open && <span className="text-xs tabular-nums">{status.counts.open}</span>}
        </Link>
      ))}
    </nav>
  );
};
