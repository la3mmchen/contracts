import { useMemo, useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, ChevronDown, ChevronRight, Loader2, Search } from 'lucide-react';
import { formatNumber, t } from '@/i18n';
import { errorText } from '@/i18n/errors';
import type { CellMark, NeedRow } from '@/services/overviewService';
import { getStatusDisplayName } from '@/config/statuses';
import { useContractDialogs } from '@/contexts/ContractDialogsContext';
import { useContracts } from '@/contexts/ContractsContext';
import { useCandidateActions, useFinderStatus, useOpenCandidates } from '@/hooks/useFinder';
import { useFocusTasks } from '@/hooks/useFocusTasks';
import { useOverview, useOverviewActions } from '@/hooks/useOverview';
import { toast } from '@/hooks/use-toast';
import { daysUntil, formatDate } from '@/lib/dates';
import {
  buildFolder,
  countLines,
  loadAcceptedDoubles,
  matchesContract,
  matchesFilter,
  matchesSearch,
  saveAcceptedDoubles,
  type Area,
  type ContractLine,
  type Double,
  type FolderFilter,
  type FoundLine,
  type Line,
  type NeedLine,
} from '@/lib/folder';
import { ROUND_SIZE } from '@/lib/focus';
import { LIST_PATH } from '@/lib/overview';
import { cn } from '@/lib/utils';
import { smartApi } from '@/services/smartApi';
import { Chip } from '@/components/Chip';
import { ContractSheet } from '@/components/folder/ContractSheet';
import { FoundDialog, NeedDialog } from '@/components/folder/FolderDialogs';
import { Disclosure } from '@/components/overview/Parts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ToastAction } from '@/components/ui/toast';

const FILTERS: FolderFilter[] = ['all', 'double', 'gap', 'cancel'];

const Marks = ({ line, filter }: { line: ContractLine; filter: FolderFilter }) => {
  const { double, deadline, proposals, ended } = line;
  const isOver = !!ended || proposals.some((p) => p.kind === 'ended');
  const questions = proposals.filter((p) => p.kind !== 'ended').length;
  const isSoon = !!deadline?.cancelBy && (daysUntil(deadline.cancelBy) ?? 999) <= 90;
  // The plain list stays calm. Questions wait in the round, and on the contract itself.
  if (filter === 'all') return isSoon && !isOver ? <Chip tone="warning">{t.folder.marks.cancelBy(formatDate(deadline!.cancelBy!))}</Chip> : null;
  return (
    <>
      {isOver && <Chip tone="warning">{t.folder.marks.ended}</Chip>}
      {double && <Chip tone="warning">{t.folder.marks.double}</Chip>}
      {deadline?.cancelBy && !isOver && <Chip tone={isSoon ? 'warning' : 'neutral'}>{t.folder.marks.cancelBy(formatDate(deadline.cancelBy))}</Chip>}
      {deadline?.anyTime && filter === 'cancel' && <Chip>{t.folder.marks.anyTime}</Chip>}
      {questions > 0 && <Chip tone="info">{t.folder.marks.questions(questions)}</Chip>}
    </>
  );
};

interface RowProps {
  title: string;
  /** Empty: a dash on a wide screen, nothing on a phone. */
  subtitle: string;
  persons?: string;
  marks?: ReactNode;
  muted?: boolean;
  onClick: () => void;
}

const Row = ({ title, subtitle, persons, marks, muted, onClick }: RowProps) => (
  <li>
    <button type="button" onClick={onClick} className="flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-accent/60">
      <span className="grid min-w-0 flex-1 gap-x-4 gap-y-0.5 md:grid-cols-[minmax(0,5fr)_minmax(0,5fr)_minmax(0,3fr)_minmax(0,5fr)] md:items-center">
        <span className={cn('break-words font-medium', muted && 'font-normal text-muted-foreground')}>{title}</span>
        <span className="break-words text-muted-foreground max-md:hidden">{subtitle || '–'}</span>
        <span className="break-words text-muted-foreground max-md:hidden">{persons}</span>
        <span className="break-words text-muted-foreground empty:hidden md:hidden">
          {[subtitle, persons].filter(Boolean).join(' · ')}
        </span>
        <span className="flex flex-wrap gap-1.5 empty:hidden max-md:mt-1 md:justify-end">{marks}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  </li>
);

const FoundRow = ({ line, busy, onOpen, onDismiss }: { line: FoundLine; busy: boolean; onOpen: () => void; onDismiss: () => void }) => {
  const { provider, subjects, documents } = line.candidate;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-info/5 px-4 py-3 text-sm">
      <button type="button" className="min-w-0 flex-1 basis-60 text-left hover:underline" onClick={onOpen}>
        <span className="block break-words font-medium">{t.folder.found([provider, subjects.join(', ')].filter(Boolean).join(' – '))}</span>
        <span className="block text-muted-foreground">{t.folder.foundIn(documents.length)}</span>
      </button>
      <span className="flex gap-2">
        <Button size="sm" variant="outline" className="max-md:h-10" disabled={busy} onClick={onOpen}>
          {t.folder.yesAdd}
        </Button>
        <Button size="sm" variant="ghost" className="max-md:h-10" disabled={busy} onClick={onDismiss}>
          {t.folder.noDismiss}
        </Button>
      </span>
    </li>
  );
};

/** Says that there is something to do, but not how much is left in total. */
const FocusBanner = () => {
  const { tasks } = useFocusTasks();
  if (!tasks?.length) return null;
  return (
    <Link to="/focus" className="flex items-center gap-4 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3 hover:bg-primary/10">
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{t.focus.banner(Math.min(tasks.length, ROUND_SIZE))}</span>
        <span className="block text-sm text-muted-foreground">{t.focus.bannerText}</span>
      </span>
      <ArrowRight className="h-5 w-5 shrink-0 text-primary" aria-hidden />
    </Link>
  );
};

const FolderList = () => {
  const { contracts, loading, refresh } = useContracts();
  const { openAdd } = useContractDialogs();
  const { data, error, isLoading, refetch } = useOverview();
  const { data: finder } = useFinderStatus();
  const { data: open } = useOpenCandidates(finder);
  const { mark } = useOverviewActions();
  const { setStatus } = useCandidateActions();
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<FolderFilter>('all');
  const [search, setSearch] = useState('');
  const [openAreas, setOpenAreas] = useState<string[]>([]);
  const [accepted, setAccepted] = useState(loadAcceptedDoubles);
  const [needLine, setNeedLine] = useState<NeedLine | null>(null);
  const [foundLine, setFoundLine] = useState<FoundLine | null>(null);

  const folder = useMemo(() => data && buildFolder(data, contracts, open?.candidates ?? [], accepted), [data, contracts, open, accepted]);

  if (loading || isLoading) {
    return <Loader2 className="mx-auto my-24 h-6 w-6 animate-spin text-muted-foreground" aria-label={t.common.loading} />;
  }
  // An older server without the overview: there is only the list.
  if (data === null) return <Navigate to={LIST_PATH} replace />;
  if (!data || !folder) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-3 text-sm">
        <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
        <span className="min-w-0 flex-1 basis-48 break-words">{errorText(error)}</span>
        <Button variant="outline" size="sm" onClick={() => { void refresh(); void refetch(); }}>
          {t.common.retry}
        </Button>
        <Button variant="outline" size="sm" asChild>
          <Link to={LIST_PATH}>{t.overview.openList}</Link>
        </Button>
      </div>
    );
  }

  const term = search.trim();
  const areas = folder.areas
    .map((area) => ({ ...area, lines: area.lines.filter((l) => matchesFilter(l, filter) && (!term || matchesSearch(l, area.name, term))) }))
    .filter((area) => area.lines.length > 0);
  const ended = filter === 'all' ? folder.ended.filter((c) => !term || matchesContract(c, term)) : [];

  // Whoever searches or filters wants to see the hits right away.
  const isNarrowed = !!term || filter !== 'all';
  const isOpen = (name: string) => isNarrowed || openAreas.includes(name);
  const countContracts = (area: Area) => new Set(area.lines.flatMap((l) => (l.kind === 'contract' ? l.contract.id : []))).size;

  const selected = contracts.find((c) => c.id === params.get('contract'));
  const selectedAreas = folder.areas.filter((a) => a.lines.some((l) => l.kind === 'contract' && l.contract.id === selected?.id));
  const openContract = (id: string) => setParams({ contract: id });

  const handleMark = (need: NeedRow, person: string | null, next: CellMark | null) => {
    const previous = need.cells.find((c) => c.person === person)?.status;
    setNeedLine(null);
    mark.mutate(
      { needId: need.id, person, mark: next },
      {
        onSuccess: () =>
          toast({
            title: next === 'not-needed' ? t.folder.markedNotNeeded : next === 'elsewhere' ? t.folder.markedElsewhere : t.folder.markRemoved,
            description: [need.label, person].filter(Boolean).join(' · '),
            action: (
              <ToastAction
                altText={t.common.undo}
                onClick={() =>
                  mark.mutate({ needId: need.id, person, mark: previous === 'not-needed' || previous === 'elsewhere' ? previous : null })
                }
              >
                {t.common.undo}
              </ToastAction>
            ),
          }),
      },
    );
  };
  const handleDismiss = ({ candidate }: FoundLine) =>
    setStatus.mutate(
      { id: candidate.id, status: 'dismissed' },
      {
        onSuccess: () =>
          toast({
            title: t.folder.foundDismissed,
            description: candidate.provider,
            action: (
              <ToastAction altText={t.common.undo} onClick={() => setStatus.mutate({ id: candidate.id, status: 'open' })}>
                {t.common.undo}
              </ToastAction>
            ),
          }),
      },
    );
  const handleAcceptDouble = (double: Double) => {
    const next = [...accepted, double.key];
    setAccepted(next);
    // The demo starts afresh every time.
    void smartApi.isDemoMode().then((isDemo) => !isDemo && saveAcceptedDoubles(next));
    toast({ title: t.folder.doubleAccepted, description: double.need.label });
  };
  const handleAdd = (need: NeedRow, person: string | null) => {
    setNeedLine(null);
    openAdd({ name: need.label, familyMember: person ?? data.coverage.people.find((p) => p.shared)?.name, needs: [need.id] });
  };

  const renderLine = (line: Line) => {
    if (line.kind === 'contract') {
      return (
        <Row
          key={line.key}
          title={line.title}
          subtitle={line.subtitle}
          persons={line.persons}
          marks={<Marks line={line} filter={filter} />}
          onClick={() => openContract(line.contract.id)}
        />
      );
    }
    if (line.kind === 'found') {
      return <FoundRow key={line.key} line={line} busy={setStatus.isPending} onOpen={() => setFoundLine(line)} onDismiss={() => handleDismiss(line)} />;
    }
    const isGap = line.kind === 'gap';
    return (
      <Row
        key={line.key}
        title={line.need.label}
        subtitle={isGap ? '' : t.folder.elsewhere}
        persons={line.persons.join(', ')}
        muted={!isGap}
        marks={isGap && <Chip>{t.folder.marks.gap}</Chip>}
        onClick={() => setNeedLine(line)}
      />
    );
  };

  return (
    <div className="space-y-5">
      <FocusBanner />
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            className="h-11 bg-card pl-9"
            placeholder={t.folder.search}
            aria-label={t.folder.search}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div role="group" aria-label={t.common.show} className="grid grid-cols-2 gap-2 sm:flex">
          {FILTERS.map((entry) => (
            <button
              key={entry}
              type="button"
              aria-pressed={entry === filter}
              onClick={() => setFilter(entry)}
              className={cn(
                'flex h-10 items-center justify-between gap-3 rounded-md border px-3 text-sm font-medium',
                entry === filter ? 'border-primary bg-primary/10 text-primary' : 'bg-card text-muted-foreground hover:text-foreground',
              )}
            >
              {t.folder.filters[entry]}
              <span className="tabular-nums">{formatNumber(countLines(folder.areas, entry))}</span>
            </button>
          ))}
        </div>
      </div>

      {areas.length + ended.length === 0 && (
        <p className="rounded-lg border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
          {term ? t.folder.noMatch : filter === 'all' ? t.list.emptyTitle : t.folder.nothing[filter]}
        </p>
      )}
      {areas.map((area) => (
        <section key={area.name} className="overflow-hidden rounded-lg border bg-card">
          <h2>
            <button
              type="button"
              aria-expanded={isOpen(area.name)}
              disabled={isNarrowed}
              onClick={() => setOpenAreas(isOpen(area.name) ? openAreas.filter((name) => name !== area.name) : [...openAreas, area.name])}
              className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left text-base font-semibold enabled:hover:bg-accent/60"
            >
              <span className="min-w-0 flex-1 break-words">{area.name}</span>
              <span className="text-sm font-normal tabular-nums text-muted-foreground">{t.focus.contracts(countContracts(area))}</span>
              {!isNarrowed && <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', isOpen(area.name) && 'rotate-180')} aria-hidden />}
            </button>
          </h2>
          {isOpen(area.name) && <ul className="divide-y border-t">{area.lines.map(renderLine)}</ul>}
        </section>
      ))}

      {(ended.length > 0 || (filter === 'all' && !term && folder.notNeeded.length > 0)) && (
        <div className="px-4">
          {ended.length > 0 && (
            // Found by the search, so don't hide it again.
            <Disclosure key={term ? 'open' : 'closed'} initiallyOpen={!!term} title={t.folder.endedContracts(ended.length)}>
              <ul className="-mx-4 divide-y rounded-lg border bg-card">
                {ended.map((c) => (
                  <Row key={c.id} title={c.name} subtitle={c.company} persons={c.familyMember} marks={<Chip>{getStatusDisplayName(c.status)}</Chip>} muted onClick={() => openContract(c.id)} />
                ))}
              </ul>
            </Disclosure>
          )}
          {filter === 'all' && !term && folder.notNeeded.length > 0 && (
            <Disclosure title={t.folder.notNeededList(folder.notNeeded.length)}>
              <ul className="text-sm">
                {folder.notNeeded.map(({ need, person }) => (
                  <li key={`${need.id}|${person ?? ''}`} className="flex items-center justify-between gap-3 py-1">
                    <span className="min-w-0 break-words">{[need.label, person].filter(Boolean).join(' · ')}</span>
                    <Button size="sm" variant="ghost" className="max-md:h-10" onClick={() => handleMark(need, person, null)}>
                      {t.folder.bringBack}
                    </Button>
                  </li>
                ))}
              </ul>
            </Disclosure>
          )}
        </div>
      )}

      {selected && (
        <ContractSheet
          key={selected.id}
          contract={selected}
          lines={selectedAreas.flatMap((a) => a.lines).filter((l): l is ContractLine => l.kind === 'contract' && l.contract.id === selected.id)}
          needs={data.coverage.needs}
          isUnsorted={selectedAreas.some((a) => a.name === t.folder.unsorted)}
          nameOf={(id) => contracts.find((c) => c.id === id)?.name ?? t.common.contract}
          onAcceptDouble={handleAcceptDouble}
          onOpen={openContract}
          onClose={() => setParams({})}
        />
      )}
      {needLine && <NeedDialog line={needLine} onMark={handleMark} onAdd={handleAdd} onClose={() => setNeedLine(null)} />}
      {foundLine && <FoundDialog line={foundLine} contracts={contracts} onClose={() => setFoundLine(null)} />}
    </div>
  );
};

/** The start page: everything on one page, by area of life. */
const Folder = () => {
  const { search } = useLocation();
  const [params] = useSearchParams();
  // The list was here once, so bookmarks with filters have to lead there.
  if (search && !params.has('contract')) return <Navigate to={{ pathname: LIST_PATH, search }} replace />;
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">{t.folder.title}</h1>
      <FolderList />
    </div>
  );
};

export default Folder;
