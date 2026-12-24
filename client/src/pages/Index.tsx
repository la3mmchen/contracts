import { useEffect, useMemo } from 'react';
import { ChevronDown, FileText, Loader2, Plus } from 'lucide-react';
import { t } from '@/i18n';
import { useContracts } from '@/contexts/ContractsContext';
import { useContractDialogs } from '@/contexts/ContractDialogsContext';
import { useContractFilters } from '@/hooks/useContractFilters';
import { usePersistentState } from '@/hooks/usePersistentState';
import { filterContracts, getActiveFilters, groupContracts, type GroupBy } from '@/lib/contractFilters';
import { getMonthlyIncome, getMonthlySpend } from '@/lib/cost';
import { formatCurrency } from '@/lib/currencyFormatter';
import { shouldIgnoreShortcut } from '@/lib/keyboard';
import { Button } from '@/components/ui/button';
import { ContractCard } from '@/components/ContractCard';
import { AttentionList } from '@/components/contracts/AttentionList';
import { ContractRow } from '@/components/contracts/ContractRow';
import { FilterBar, type Layout } from '@/components/contracts/FilterBar';

const readLayout = (stored: string | null): Layout => (stored === 'grid' ? 'grid' : 'list');
const readGroupBy = (stored: string | null): GroupBy => (stored === 'person' || stored === 'updated' ? stored : 'category');
const readCollapsed = (stored: string | null): string[] => (stored ? (JSON.parse(stored) as string[]) : []);
const asString = (value: string) => value;
const asJson = (value: string[]) => JSON.stringify(value);

const Index = () => {
  const { contracts, loading } = useContracts();
  const { openAdd } = useContractDialogs();
  const { filters, updateFilters, toggleFilter, clearFilters } = useContractFilters();
  const [layout, setLayout] = usePersistentState<Layout>('contracts:layout', readLayout, asString);
  const [groupBy, setGroupBy] = usePersistentState<GroupBy>('contracts:groupBy', readGroupBy, asString);
  const [collapsed, setCollapsed] = usePersistentState<string[]>('contracts:collapsedCategories', readCollapsed, asJson);

  const visible = useMemo(() => filterContracts(contracts, filters), [contracts, filters]);
  const groups = useMemo(() => groupContracts(visible, groupBy), [visible, groupBy]);
  const spend = useMemo(() => getMonthlySpend(contracts), [contracts]);
  const income = useMemo(() => getMonthlyIncome(contracts), [contracts]);
  const hasActiveFilters = getActiveFilters(filters).length > 0;

  useEffect(() => {
    if (!hasActiveFilters) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !shouldIgnoreShortcut(event)) clearFilters();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [hasActiveFilters, clearFilters]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-3 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" />
        {t.list.loading}
      </div>
    );
  }

  if (contracts.length === 0) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 text-center">
        <FileText className="h-10 w-10 text-muted-foreground" />
        <div>
          <h1 className="text-lg font-semibold">{t.list.emptyTitle}</h1>
          <p className="text-sm text-muted-foreground">{t.list.emptyText}</p>
        </div>
        <Button onClick={() => openAdd()}>
          <Plus />
          {t.common.addContract}
        </Button>
      </div>
    );
  }

  const allCollapsed = groups.length > 0 && groups.every((g) => collapsed.includes(g.key));
  const toggleGroup = (key: string) =>
    setCollapsed(collapsed.includes(key) ? collapsed.filter((k) => k !== key) : [...collapsed, key]);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{t.list.title}</h1>
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {[
            [t.list.active, contracts.filter((c) => c.status === 'active').length],
            [t.list.total, contracts.length],
            [t.list.costs, spend.map((s) => formatCurrency(s.amount, s.currency)).join(' + ') || '–'],
            ...(income.length > 0 ? [[t.list.income, income.map((s) => formatCurrency(s.amount, s.currency)).join(' + ')]] : []),
          ].map(([label, value]) => (
            <div key={label} className="flex items-baseline gap-1.5">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </header>

      <AttentionList contracts={contracts} />

      <FilterBar
        contracts={contracts}
        filters={filters}
        onChange={updateFilters}
        onClear={clearFilters}
        layout={layout}
        onLayoutChange={setLayout}
        groupBy={groupBy}
        onGroupByChange={setGroupBy}
      />

      {visible.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-14 text-center">
          <p className="text-muted-foreground">{t.list.noMatch}</p>
          <Button variant="outline" onClick={clearFilters}>
            {t.list.clearAllFilters}
          </Button>
        </div>
      ) : (
        <>
          <div className="flex min-h-9 items-center justify-between text-sm text-muted-foreground">
            <span>{t.list.count(visible.length)}</span>
            {layout === 'list' && groups.length > 1 && (
              <Button variant="ghost" size="sm" onClick={() => setCollapsed(allCollapsed ? [] : groups.map((g) => g.key))}>
                {allCollapsed ? t.list.expandAll : t.list.collapseAll}
              </Button>
            )}
          </div>

          {layout === 'grid' ? (
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {visible.map((c) => (
                <ContractCard key={c.id} contract={c} onFilter={toggleFilter} />
              ))}
            </ul>
          ) : (
            <div className="space-y-5">
              {groups.map((group) => {
                const isCollapsed = collapsed.includes(group.key);
                return (
                  <section key={group.key}>
                    <h2>
                      <button
                        type="button"
                        onClick={() => toggleGroup(group.key)}
                        aria-expanded={!isCollapsed}
                        className="flex min-h-9 w-full items-center gap-2 text-left text-sm font-semibold"
                      >
                        <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${isCollapsed ? '-rotate-90' : ''}`} />
                        {group.label}
                        <span className="font-normal tabular-nums text-muted-foreground">{group.contracts.length}</span>
                      </button>
                    </h2>
                    {!isCollapsed && (
                      <ul className="mt-1 divide-y overflow-hidden rounded-lg border bg-card">
                        {group.contracts.map((c) => (
                          <ContractRow key={c.id} contract={c} onFilter={toggleFilter} />
                        ))}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default Index;
