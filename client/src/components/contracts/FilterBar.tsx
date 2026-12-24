import { useEffect, useId, useRef, useState } from 'react';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, LayoutGrid, List, Search, SlidersHorizontal, X } from 'lucide-react';
import { t } from '@/i18n';
import { Contract, ContractFilters } from '@/types/contract';
import { getCategories, getCategoryDisplayName } from '@/config/categories';
import { getFrequencies, getFrequencyDisplayName } from '@/config/frequencies';
import { getStatuses, getStatusDisplayName } from '@/config/statuses';
import { getActiveFilters, type GroupBy } from '@/lib/contractFilters';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

export type Layout = 'list' | 'grid';

const ALL = 'all';

const getSortOptions = (): Option[] => [
  { value: 'updatedAt', label: t.fields.updated },
  { value: 'name', label: t.fields.name },
  { value: 'amount', label: t.fields.amount },
  { value: 'endDate', label: t.fields.endDate },
  { value: 'company', label: t.fields.company },
  { value: 'createdAt', label: t.fields.created },
  { value: 'reference', label: t.fields.reference },
];

const getGroupOptions = (): Option[] => [
  { value: 'category', label: t.fields.category },
  { value: 'person', label: t.fields.person },
  { value: 'updated', label: t.filter.lastUpdate },
];

interface Option {
  value: string;
  label: string;
}

interface PickerProps {
  label: string;
  value: string | undefined;
  options: Option[];
  onChange: (value: string | undefined) => void;
  /** Label of the "no filter" entry; leave out when a value is always needed. */
  allLabel?: string;
  /** Shows the label in front of the value instead of above it. */
  inline?: boolean;
}

const Picker = ({ label, value, options, onChange, allLabel, inline }: PickerProps) => {
  const id = useId();
  return (
    <div className={inline ? undefined : 'space-y-1.5'}>
      {!inline && <Label htmlFor={id}>{label}</Label>}
      <Select value={value ?? ALL} onValueChange={(next) => onChange(next === ALL ? undefined : next)}>
        <SelectTrigger id={id} aria-label={label} className={inline ? 'w-auto gap-1.5' : undefined}>
          {inline && <span className="text-muted-foreground">{label}</span>}
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {allLabel && <SelectItem value={ALL}>{allLabel}</SelectItem>}
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
};

/** Distinct values with how many contracts have them, most common first. */
const countValues = (values: (string | undefined)[], display: (value: string) => string = (v) => v): Option[] => {
  const counts = new Map<string, number>();
  for (const raw of values) {
    const value = raw?.trim();
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([value, n]) => ({ value, label: `${display(value)} (${n})` }));
};

interface FilterBarProps {
  contracts: Contract[];
  filters: ContractFilters;
  onChange: (patch: Partial<ContractFilters>) => void;
  onClear: () => void;
  layout: Layout;
  onLayoutChange: (layout: Layout) => void;
  groupBy: GroupBy;
  onGroupByChange: (groupBy: GroupBy) => void;
}

export const FilterBar = ({ contracts, filters, onChange, onClear, layout, onLayoutChange, groupBy, onGroupByChange }: FilterBarProps) => {
  const [panelOpen, setPanelOpen] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const active = getActiveFilters(filters);

  // Typing stays local and reaches the URL after a short pause.
  const urlTerm = filters.searchTerm ?? '';
  const [term, setTerm] = useState(urlTerm);
  const pushed = useRef(urlTerm);
  useEffect(() => {
    if (urlTerm !== pushed.current) {
      pushed.current = urlTerm;
      setTerm(urlTerm);
    }
  }, [urlTerm]);
  useEffect(() => {
    if (term === pushed.current) return;
    const timer = setTimeout(() => {
      pushed.current = term;
      onChange({ searchTerm: term || undefined });
    }, 200);
    return () => clearTimeout(timer);
  }, [term, onChange]);

  // Ctrl/Cmd+F jumps to our search; pressed again, the browser's own search opens.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key !== 'f' || event.shiftKey) return;
      if (!searchInput.current || document.activeElement === searchInput.current) return;
      if (document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      searchInput.current.focus();
      searchInput.current.select();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const statusPicker = (inline: boolean) => (
    <Picker
      label={t.fields.status}
      inline={inline}
      value={filters.status}
      allLabel={t.common.all}
      options={getStatuses().map((s) => ({ value: s, label: getStatusDisplayName(s) }))}
      onChange={(v) => onChange({ status: v as ContractFilters['status'] })}
    />
  );
  const ascending = filters.sortOrder === 'asc';
  const sortPicker = (inline: boolean) => (
    <div className="flex items-end">
      <div className={inline ? undefined : 'flex-1'}>
        <Picker
          label={t.filter.sort}
          inline={inline}
          value={filters.sortBy}
          options={getSortOptions()}
          onChange={(v) => onChange({ sortBy: v as ContractFilters['sortBy'] })}
        />
      </div>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => onChange({ sortOrder: ascending ? 'desc' : 'asc' })}
        aria-label={ascending ? t.filter.toDescending : t.filter.toAscending}
        title={ascending ? t.filter.ascending : t.filter.descending}
      >
        {ascending ? <ArrowUpNarrowWide /> : <ArrowDownWideNarrow />}
      </Button>
    </div>
  );
  const groupPicker = (inline: boolean) => (
    <Picker label={t.filter.group} inline={inline} value={groupBy} options={getGroupOptions()} onChange={(v) => onGroupByChange(v as GroupBy)} />
  );
  const layoutToggle = (
    <div className="flex rounded-md border p-0.5" role="group" aria-label={t.filter.layout}>
      {([['list', List, t.filter.layoutList], ['grid', LayoutGrid, t.filter.layoutGrid]] as const).map(([value, Icon, label]) => (
        <button
          key={value}
          type="button"
          onClick={() => onLayoutChange(value)}
          aria-pressed={layout === value}
          aria-label={label}
          title={label}
          className={cn(
            'flex h-8 flex-1 items-center justify-center rounded px-2 max-md:h-10',
            layout === value ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <Icon className="h-4 w-4" />
        </button>
      ))}
    </div>
  );

  const toggles: { key: 'needsMoreInfo' | 'draft' | 'pinned' | 'optimizable'; label: string; count: number }[] = [
    { key: 'needsMoreInfo', label: t.filter.needsAttention, count: contracts.filter((c) => c.needsMoreInfo || c.draft).length },
    { key: 'draft', label: t.filter.draft, count: contracts.filter((c) => c.draft).length },
    { key: 'optimizable', label: t.filter.optimize, count: contracts.filter((c) => c.optimizable).length },
    { key: 'pinned', label: t.filter.pinned, count: contracts.filter((c) => c.pinned).length },
  ];
  const yesNoPicker = (key: 'needsMoreInfo' | 'pinned' | 'hasAdditionalFields' | 'hasConnections', label: string, yes: string, no: string) => (
    <Picker
      label={label}
      value={filters[key] === undefined ? undefined : String(filters[key])}
      allLabel={t.common.all}
      options={[
        { value: 'true', label: yes },
        { value: 'false', label: no },
      ]}
      onChange={(v) => onChange({ [key]: v === undefined ? undefined : v === 'true' })}
    />
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-40">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchInput}
            aria-label={t.filter.search}
            placeholder={t.filter.search}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && term) {
                e.preventDefault();
                setTerm('');
              }
            }}
            className="bg-card pl-9 pr-9"
          />
          {term && (
            <button
              type="button"
              onClick={() => setTerm('')}
              aria-label={t.filter.clearSearch}
              className="absolute right-0 top-0 flex h-full w-9 items-center justify-center text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="hidden items-center gap-2 lg:flex">
          {statusPicker(true)}
          {sortPicker(true)}
          {layout === 'list' && groupPicker(true)}
          {layoutToggle}
        </div>
        <Button variant="outline" className="bg-card" onClick={() => setPanelOpen(true)}>
          <SlidersHorizontal />
          {t.filter.title}
          {active.length > 0 && <span className="tabular-nums text-primary">{active.length}</span>}
        </Button>
      </div>

      {active.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {active.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => onChange({ [f.key]: undefined })}
              aria-label={t.filter.removeFilter(f.label)}
              className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 pl-3 pr-2 text-xs font-medium text-primary hover:border-primary max-md:h-9"
            >
              <span className="truncate">{f.label}</span>
              <X className="h-3 w-3 shrink-0" />
            </button>
          ))}
          <Button variant="link" size="sm" className="h-7 px-1 text-xs" onClick={onClear}>
            {t.filter.clearAll}
          </Button>
        </div>
      )}

      <Sheet open={panelOpen} onOpenChange={setPanelOpen}>
        <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-sm">
          <div className="border-b px-5 py-4">
            <SheetTitle>{t.filter.title}</SheetTitle>
            <SheetDescription className="sr-only">{t.filter.hint}</SheetDescription>
          </div>
          <div className="scrollbar-thin flex-1 space-y-4 overflow-y-auto px-5 py-4">
            <div className="space-y-4 lg:hidden">
              {statusPicker(false)}
              {sortPicker(false)}
              {layout === 'list' && groupPicker(false)}
              {layoutToggle}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {toggles.map(({ key, label, count }) => (
                <Button
                  key={key}
                  variant="outline"
                  size="sm"
                  aria-pressed={filters[key] === true}
                  className={cn('justify-between px-3', filters[key] === true && 'border-primary bg-primary/10 text-primary')}
                  // These cut across every status, so switching one on drops the status filter.
                  onClick={() => onChange(filters[key] === true ? { [key]: undefined } : { [key]: true, status: undefined })}
                >
                  {label}
                  <span className="tabular-nums text-muted-foreground">{count}</span>
                </Button>
              ))}
            </div>
            <Picker
              label={t.fields.category}
              value={filters.category}
              allLabel={t.common.all}
              options={[
                ...countValues(contracts.map((c) => c.category), getCategoryDisplayName),
                ...getCategories()
                  .filter((category) => !contracts.some((c) => c.category === category))
                  .map((category) => ({ value: category, label: `${getCategoryDisplayName(category)} (0)` })),
              ]}
              onChange={(category) => onChange({ category })}
            />
            <Picker
              label={t.fields.person}
              value={filters.familyMember}
              allLabel={t.common.all}
              options={countValues(contracts.map((c) => c.familyMember))}
              onChange={(familyMember) => onChange({ familyMember })}
            />
            <Picker
              label={t.fields.company}
              value={filters.company}
              allLabel={t.common.all}
              options={countValues(contracts.map((c) => c.company))}
              onChange={(company) => onChange({ company })}
            />
            <Picker
              label={t.filter.tag}
              value={filters.tags?.[0]}
              allLabel={t.common.all}
              options={countValues(contracts.flatMap((c) => c.tags ?? []))}
              onChange={(tag) => onChange({ tags: tag ? [tag] : undefined })}
            />
            <Picker
              label={t.fields.billed}
              value={filters.frequency}
              allLabel={t.common.all}
              options={getFrequencies().map((f) => ({ value: f, label: getFrequencyDisplayName(f) }))}
              onChange={(v) => onChange({ frequency: v as ContractFilters['frequency'] })}
            />
            {yesNoPicker('needsMoreInfo', t.filter.completeness, t.filter.needsAttention, t.filter.complete)}
            {yesNoPicker('pinned', t.filter.pinned, t.filter.pinnedOnly, t.filter.notPinned)}
            {yesNoPicker('hasAdditionalFields', t.fields.customFields, t.filter.withCustomFields, t.filter.without)}
            {yesNoPicker('hasConnections', t.fields.connections, t.filter.withConnections, t.filter.without)}
            <Picker
              label={t.filter.connectedTo}
              value={filters.connectedTo}
              allLabel={t.filter.anyContract}
              options={[...contracts]
                .filter((c) => c.contractId)
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((c) => ({ value: c.contractId, label: `${c.name} (${c.contractId})` }))}
              onChange={(connectedTo) => onChange({ connectedTo })}
            />
          </div>
          <div className="pb-safe border-t">
            <div className="flex gap-2 px-5 py-3">
              <Button variant="outline" className="flex-1" onClick={onClear} disabled={active.length === 0}>
                {t.filter.clearAll}
              </Button>
              <Button className="flex-1" onClick={() => setPanelOpen(false)}>
                {t.filter.showContracts}
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
};
