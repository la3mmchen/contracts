import { Link, useLocation } from 'react-router-dom';
import { useFinderStatus } from '@/hooks/useFinder';
import { cn } from '@/lib/utils';

const TABS = [
  { to: '/review', label: 'Documents' },
  { to: '/missing-contracts', label: 'Missing contracts' },
];

/** On a phone both pages share one place in the bottom bar. On a desktop each has its own in the sidebar. */
export const InboxSwitch = () => {
  const { pathname } = useLocation();
  const { data: status, error } = useFinderStatus();
  if (!status && !error) return null;
  return (
    <nav aria-label="Review" className="grid grid-cols-2 rounded-lg bg-muted p-1 md:hidden">
      {TABS.map(({ to, label }) => (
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
