import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, AlertTriangle, Loader2, Search, SearchX } from 'lucide-react';
import type { Contract } from '@/types/contract';
import type { Candidate, CandidateStatus, FinderStatus } from '@/services/finderService';
import { ApiError } from '@/services/api';
import { useContracts } from '@/contexts/ContractsContext';
import { useCandidateActions, useDecidedCandidates, useFinderRuns, useFinderStatus, useOpenCandidates } from '@/hooks/useFinder';
import { useMatcherStatus } from '@/hooks/useMatcher';
import { toast } from '@/hooks/use-toast';
import { describeMatcherGap, describePeriod } from '@/lib/finder';
import { plural } from '@/lib/matching';
import { cn } from '@/lib/utils';
import { CandidateCard } from '@/components/finder/CandidateCard';
import { CreateContractDialog, LinkContractDialog, SearchDialog } from '@/components/finder/FinderDialogs';
import { FinderPanel } from '@/components/finder/FinderPanel';
import { InboxSwitch } from '@/components/finder/InboxSwitch';
import { ShowMore } from '@/components/review/ShowMore';
import { Button } from '@/components/ui/button';
import { ToastAction } from '@/components/ui/toast';

const STEP = 50;

const TABS: { status: CandidateStatus; label: string }[] = [
  { status: 'open', label: 'Missing' },
  { status: 'ended', label: 'Ended' },
  { status: 'dismissed', label: 'Not a contract' },
];

const Loading = () => (
  <div className="flex min-h-[30vh] items-center justify-center gap-3 text-muted-foreground">
    <Loader2 className="h-5 w-5 animate-spin" />
    Loading…
  </div>
);

const LoadError = ({ message, onRetry }: { message: string; onRetry: () => void }) => (
  <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm">
    <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
    <span className="min-w-0 flex-1 break-words">
      <span className="font-medium">Missing contracts could not be loaded.</span> {message}
    </span>
    <Button variant="outline" size="sm" onClick={onRetry}>
      Retry
    </Button>
  </div>
);

const Empty = ({ title, text }: { title: string; text: string }) => (
  <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-14 text-center">
    <SearchX className="h-8 w-8 text-muted-foreground" />
    <div className="max-w-md">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{text}</p>
    </div>
  </div>
);

/** Says what was searched. "Nothing found" never means that no contract is missing. */
const describeEmpty = (status: FinderStatus, gap: string | null): { title: string; text: string } => {
  const { lastRun, running, counts, months } = status;
  if (running) return { title: 'Nothing found so far', text: 'The search is still running. Results appear here.' };
  if (!lastRun) return { title: 'Not searched yet', text: 'Start a search to find contracts that are not in the app.' };
  const title = `${lastRun.found === 0 ? 'Nothing found' : 'Nothing open'} ${describePeriod(months)}`;
  if (lastRun.error || lastRun.done < lastRun.total) return { title, text: 'The last search did not finish, so there may be more.' };
  if (counts.failed > 0) return { title, text: `${plural(counts.failed, 'document')} could not be searched. See above.` };
  if (gap) return { title, text: 'Not all documents were ready for the search, so there may be more. See above.' };
  return {
    title,
    text:
      counts.pending > 0
        ? `${plural(counts.pending, 'more document')} can be searched now.`
        : 'Contracts without a document in this period, or only visible on bank statements, are not found.',
  };
};

interface ListProps {
  candidates: Candidate[];
  renderCard: (candidate: Candidate) => ReactNode;
}

const CandidateList = ({ candidates, renderCard }: ListProps) => {
  const [limit, setLimit] = useState(STEP);
  return (
    <div className="space-y-3">
      <ul className="space-y-2">{candidates.slice(0, limit).map(renderCard)}</ul>
      <ShowMore hidden={candidates.length - limit} step={STEP} onClick={() => setLimit(limit + STEP)} />
    </div>
  );
};

const DecidedCandidates = ({ status, renderCard }: { status: 'ended' | 'dismissed'; renderCard: ListProps['renderCard'] }) => {
  const { data, isLoading, error, refetch } = useDecidedCandidates(status);
  if (isLoading) return <Loading />;
  if (error) return <LoadError message={error.message} onRetry={() => void refetch()} />;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {status === 'ended'
          ? 'You marked these as ended. An entry comes back by itself when a newer document arrives.'
          : 'You said these are not contracts. They stay here until you put them back.'}
      </p>
      {data?.length ? <CandidateList candidates={data} renderCard={renderCard} /> : <p className="text-sm">Nothing here.</p>}
    </div>
  );
};

const MissingContracts = () => {
  const navigate = useNavigate();
  const { contracts } = useContracts();
  const { data: status, error: statusError, isLoading: statusLoading, refetch: refetchStatus } = useFinderStatus();
  const matcher = useMatcherStatus();
  const runs = useFinderRuns();
  const { data, isLoading, error, hasNew, refetch } = useOpenCandidates(status);
  const { create, link, setStatus, isPending } = useCandidateActions();
  const [tab, setTab] = useState<CandidateStatus>('open');
  const [searching, setSearching] = useState(false);
  const [action, setAction] = useState<{ type: 'create' | 'link'; candidate: Candidate; documentIds: number[] } | null>(null);

  const candidates = data?.candidates ?? [];
  const gap = describeMatcherGap(matcher.data);

  // Nothing on screen can move in an empty list, so fill it without asking.
  const loadIntoEmpty = hasNew && candidates.length === 0 && !error;
  useEffect(() => {
    if (loadIntoEmpty) void refetch();
  }, [loadIntoEmpty, refetch]);

  const openAction = (type: 'create' | 'link', candidate: Candidate, documentIds: number[]) => {
    create.reset();
    link.reset();
    setAction({ type, candidate, documentIds });
  };
  const handleDone = (title: string) => (contract: Contract) => {
    setAction(null);
    toast({
      title,
      description: contract.name,
      action: (
        <ToastAction altText="Open contract" onClick={() => navigate(`/contract/${contract.id}`)}>
          Open
        </ToastAction>
      ),
    });
  };
  // After any other error the dialog stays open, for example to choose another name.
  const handleError = (problem: Error) => {
    if (!(problem instanceof ApiError) || problem.status !== 404) return;
    setAction(null);
    toast({ title: 'Nothing was changed', description: `${problem.message}. The list has been reloaded.`, variant: 'destructive' });
  };

  const handleStatus = (candidate: Candidate, next: CandidateStatus) =>
    setStatus.mutate(
      { id: candidate.id, status: next },
      {
        onSuccess: () =>
          toast({
            title: next === 'open' ? 'Back on the list' : next === 'ended' ? 'Marked as ended' : 'Marked as not a contract',
            description: candidate.provider,
            duration: 10000,
            action:
              next === 'open' ? undefined : (
                <ToastAction altText="Undo" onClick={() => setStatus.mutate({ id: candidate.id, status: 'open' })}>
                  Undo
                </ToastAction>
              ),
          }),
      },
    );

  const renderCard = (candidate: Candidate) => (
    <CandidateCard
      key={candidate.id}
      candidate={candidate}
      busy={isPending}
      onCreate={(ids) => openAction('create', candidate, ids)}
      onLink={(ids) => openAction('link', candidate, ids)}
      onStatus={(next) => handleStatus(candidate, next)}
    />
  );

  let content: ReactNode;
  if (statusLoading) {
    content = <Loading />;
  } else if (!status) {
    content = statusError ? (
      <LoadError message={statusError.message} onRetry={() => void refetchStatus()} />
    ) : (
      <Empty title="Not available yet" text="This server can't search for missing contracts yet." />
    );
  } else {
    let list: ReactNode;
    if (tab !== 'open') list = <DecidedCandidates key={tab} status={tab} renderCard={renderCard} />;
    else if (isLoading) list = <Loading />;
    else if (error) list = <LoadError message={error.message} onRetry={() => void refetch()} />;
    else if (candidates.length === 0) list = <Empty {...describeEmpty(status, gap)} />;
    else list = <CandidateList candidates={candidates} renderCard={renderCard} />;

    content = (
      <>
        {gap && (
          <div role="status" className="flex items-start gap-3 rounded-lg border border-warning/25 bg-warning/10 px-4 py-3 text-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <p className="min-w-0 flex-1">
              {gap}{' '}
              <Link to="/review" className="font-medium underline">
                Open Review
              </Link>
            </p>
          </div>
        )}
        <FinderPanel status={status} error={statusError} onRetryStatus={() => void refetchStatus()} runs={runs} />
        {hasNew && candidates.length > 0 && (
          <div role="status" className="flex items-center gap-3 rounded-lg border border-info/25 bg-info/10 px-4 py-2 text-sm">
            <span className="flex-1">The search has new results.</span>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              Load them
            </Button>
          </div>
        )}
        <div role="group" aria-label="Show" className="flex gap-1 overflow-x-auto [scrollbar-width:none]">
          {TABS.map((entry) => (
            <button
              key={entry.status}
              type="button"
              aria-pressed={entry.status === tab}
              onClick={() => setTab(entry.status)}
              className={cn(
                'h-9 shrink-0 whitespace-nowrap rounded-md px-3 text-sm font-medium text-muted-foreground hover:bg-accent max-md:h-10',
                entry.status === tab && 'bg-primary/10 text-primary hover:bg-primary/10',
              )}
            >
              {entry.label}
              {entry.status === 'open' && data && <span className="tabular-nums"> {candidates.length}</span>}
            </button>
          ))}
        </div>
        {list}
      </>
    );
  }

  return (
    <div className="space-y-5">
      <InboxSwitch />
      <header className="flex items-start justify-between gap-3 md:!mt-0">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Missing contracts</h1>
          <p className="mt-1 text-sm text-muted-foreground">Contracts you probably have, but that are not in the app yet.</p>
        </div>
        {status && (
          <Button className="shrink-0" disabled={!status.configured || !!status.running || runs.start.isPending} onClick={() => setSearching(true)}>
            <Search />
            Search…
          </Button>
        )}
      </header>
      {content}

      {searching && status && (
        <SearchDialog
          gap={gap}
          model={status.model}
          onClose={() => setSearching(false)}
          onStart={(months) => {
            setSearching(false);
            runs.start.mutate({ scope: 'new', months });
          }}
        />
      )}
      {action?.type === 'create' && (
        <CreateContractDialog
          candidate={action.candidate}
          documentIds={action.documentIds}
          busy={create.isPending}
          error={create.error}
          onClose={() => setAction(null)}
          onCreate={(input) =>
            create.mutate({ id: action.candidate.id, input }, { onSuccess: handleDone('Draft created'), onError: handleError })
          }
        />
      )}
      {action?.type === 'link' && (
        <LinkContractDialog
          candidate={action.candidate}
          documentIds={action.documentIds}
          contracts={contracts}
          busy={link.isPending}
          error={link.error}
          onClose={() => setAction(null)}
          onLink={(contractId) =>
            link.mutate(
              { id: action.candidate.id, contractId, documentIds: action.documentIds },
              { onSuccess: handleDone(`${plural(action.documentIds.length, 'document')} linked`), onError: handleError },
            )
          }
        />
      )}
    </div>
  );
};

export default MissingContracts;
