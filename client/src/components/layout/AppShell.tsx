import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { ChartNoAxesColumn, Download, FileText, Inbox, Info, LayoutDashboard, LogOut, Menu, Plus, SearchCheck, Upload, type LucideIcon } from 'lucide-react';
import { formatNumber, t, type Messages } from '@/i18n';
import { appConfig } from '@/config/app';
import { useAuth } from '@/contexts/AuthContext';
import { useContracts } from '@/contexts/ContractsContext';
import { useContractDialogs } from '@/contexts/ContractDialogsContext';
import { useFinderStatus } from '@/hooks/useFinder';
import { useMatcherStatus } from '@/hooks/useMatcher';
import { useOverview, useOverviewSync } from '@/hooks/useOverview';
import { useSuggestions } from '@/hooks/useReview';
import { smartApi } from '@/services/smartApi';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { ScrollToTop } from '@/components/ScrollToTop';
import { ThemeToggle } from '@/components/ThemeToggle';
import { LIST_PATH, INSIGHTS_PATH } from '@/lib/overview';
import { cn } from '@/lib/utils';

interface NavItem {
  to: string;
  /** Of its text in `t.nav` */
  label: keyof Messages['nav'];
  icon: LucideIcon;
  isActive: (path: string) => boolean;
}

const NAV: Record<'folder' | 'overview' | 'contracts' | 'review' | 'missing', NavItem> = {
  folder: { to: '/', label: 'folder', icon: LayoutDashboard, isActive: (p) => p === '/' },
  overview: { to: INSIGHTS_PATH, label: 'overview', icon: ChartNoAxesColumn, isActive: (p) => p === INSIGHTS_PATH },
  contracts: { to: LIST_PATH, label: 'contracts', icon: FileText, isActive: (p) => p === LIST_PATH || p.startsWith('/contract/') },
  review: { to: '/review', label: 'review', icon: Inbox, isActive: (p) => p === '/review' },
  missing: { to: '/missing-contracts', label: 'missing', icon: SearchCheck, isActive: (p) => p === '/missing-contracts' },
};

/** `problem` is shown even without open entries: an empty inbox may just be a broken one. */
const Counter = ({ count, problem, className }: { count: number; problem?: boolean; className?: string }) =>
  count > 0 || problem ? (
    <span
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold tabular-nums text-primary-foreground',
        problem && 'bg-destructive text-destructive-foreground',
        className,
      )}
    >
      {problem ? '!' : formatNumber(count)}
      <span className="sr-only">{` ${problem ? t.nav.problem : t.nav.open}`}</span>
    </span>
  ) : null;

interface NavLinkProps {
  item: NavItem;
  path: string;
  count?: number;
  problem?: boolean;
}

const SideLink = ({ item, path, count = 0, problem }: NavLinkProps) => {
  const active = item.isActive(path);
  return (
    <Link
      to={item.to}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors',
        active ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground',
      )}
    >
      <item.icon className="h-4 w-4" />
      <span className="flex-1">{t.nav[item.label]}</span>
      <Counter count={count} problem={problem} />
    </Link>
  );
};

const TabLink = ({ item, path, count = 0, problem }: NavLinkProps) => {
  const active = item.isActive(path);
  return (
    <Link
      to={item.to}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'relative flex h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium',
        active ? 'text-primary' : 'text-muted-foreground',
      )}
    >
      <item.icon className="h-5 w-5" />
      {t.nav[item.label]}
      <Counter count={count} problem={problem} className="absolute left-1/2 top-0.5 ml-1.5 h-4 min-w-4 px-1 text-[10px]" />
    </Link>
  );
};

export const AppShell = () => {
  const { pathname } = useLocation();
  const { authEnabled, logout } = useAuth();
  const { refresh, exportContracts, importContracts } = useContracts();
  const { openAdd } = useContractDialogs();
  const { openCount, error: inboxError } = useSuggestions();
  const matcher = useMatcherStatus();
  const matcherProblem = !!inboxError || !!matcher.error || !!matcher.data?.error;
  const { data: finder, error: finderError } = useFinderStatus();
  const finderProblem = !!finderError || !!finder?.error;
  useOverviewSync();
  // null: an older server without the overview and the insights
  const { data: overview } = useOverview();
  const hasOverview = overview !== null;
  const overviewProblem = !!overview?.analysis.error;
  const [isDemo, setIsDemo] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void smartApi.isDemoMode().then(setIsDemo);
  }, []);

  // Pick up changes made elsewhere when moving between the main sections.
  const section = pathname.split('/')[1];
  const lastSection = useRef(section);
  useEffect(() => {
    if (lastSection.current === section) return;
    lastSection.current = section;
    void refresh();
  }, [section, refresh]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  const tools = (
    <>
      <Button variant="ghost" size="sm" className="w-full justify-start gap-3 text-muted-foreground" onClick={() => fileInput.current?.click()}>
        <Upload />
        {t.nav.import}
      </Button>
      <Button variant="ghost" size="sm" className="w-full justify-start gap-3 text-muted-foreground" onClick={exportContracts}>
        <Download />
        {t.nav.export}
      </Button>
      <ThemeToggle />
      {authEnabled && (
        <Button variant="ghost" size="sm" className="w-full justify-start gap-3 text-muted-foreground" onClick={() => void logout()}>
          <LogOut />
          {t.nav.logOut}
        </Button>
      )}
    </>
  );

  return (
    <div className="min-h-screen">
      <input
        ref={fileInput}
        type="file"
        accept=".json"
        className="hidden"
        aria-label={t.nav.importFile}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) importContracts(file);
          event.target.value = '';
          setMoreOpen(false);
        }}
      />

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-52 flex-col border-r bg-card p-3 md:flex">
        <Link to="/" className="mb-4 truncate px-3 pt-2 text-base font-semibold">
          {appConfig.name}
        </Link>
        <Button className="mb-4" onClick={() => openAdd()}>
          <Plus />
          {t.common.addContract}
        </Button>
        <nav aria-label={t.nav.main} className="space-y-1">
          {hasOverview && (
            <>
              <SideLink item={NAV.folder} path={pathname} />
              <SideLink item={NAV.overview} path={pathname} problem={overviewProblem} />
            </>
          )}
          <SideLink item={NAV.contracts} path={pathname} />
          <SideLink item={NAV.review} path={pathname} count={openCount} problem={matcherProblem} />
          {(finder || finderError) && (
            <SideLink item={NAV.missing} path={pathname} count={finder?.counts.open} problem={finderProblem} />
          )}
        </nav>
        <div className="mt-auto space-y-1 border-t pt-3">{tools}</div>
      </aside>

      <main className="pb-24 md:pb-8 md:pl-52">
        {isDemo && (
          <p className="flex items-start gap-2 border-b bg-info/10 px-4 py-2 text-xs text-info md:px-8">
            <Info className="mt-px h-3.5 w-3.5 shrink-0" />
            {t.app.demo}
          </p>
        )}
        <div className="mx-auto max-w-6xl px-4 py-5 md:px-8 md:py-7">
          <Outlet />
        </div>
      </main>

      <nav aria-label={t.nav.main} className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t bg-card md:hidden">
        <div className={cn('grid', hasOverview ? 'grid-cols-5' : 'grid-cols-4')}>
          {hasOverview && <TabLink item={NAV.folder} path={pathname} />}
          <TabLink item={NAV.contracts} path={pathname} />
          <button
            type="button"
            onClick={() => openAdd()}
            className="flex h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium text-primary"
          >
            <Plus className="h-5 w-5" />
            {t.common.add}
          </button>
          <TabLink
            item={{ ...NAV.review, isActive: (p) => NAV.review.isActive(p) || NAV.missing.isActive(p) }}
            path={pathname}
            count={openCount}
            problem={matcherProblem || finderProblem}
          />
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={cn(
              'relative flex h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium',
              NAV.overview.isActive(pathname) ? 'text-primary' : 'text-muted-foreground',
            )}
          >
            <Menu className="h-5 w-5" />
            {t.nav.more}
            <Counter count={0} problem={overviewProblem} className="absolute left-1/2 top-0.5 ml-1.5 h-4 min-w-4 px-1 text-[10px]" />
          </button>
        </div>
      </nav>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="pb-safe rounded-t-lg p-4">
          <SheetTitle className="px-3 pb-2">{appConfig.name}</SheetTitle>
          <SheetDescription className="sr-only">{t.nav.moreHint}</SheetDescription>
          {/* The bar below has no room for these. */}
          <nav className="mb-3 space-y-1 border-b pb-3" onClick={() => setMoreOpen(false)}>
            {hasOverview && <SideLink item={NAV.overview} path={pathname} problem={overviewProblem} />}
            {(finder || finderError) && <SideLink item={NAV.missing} path={pathname} count={finder?.counts.open} problem={finderProblem} />}
          </nav>
          <div className="space-y-1 pb-4">{tools}</div>
        </SheetContent>
      </Sheet>

      <ScrollToTop />
    </div>
  );
};
