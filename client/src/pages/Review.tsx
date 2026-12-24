import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, FileSearch, Inbox, Loader2, MoreHorizontal, Play, RefreshCw, Tags } from 'lucide-react';
import type { DocumentRole } from '@/types/contract';
import type { AcceptOptions, Suggestion } from '@/services/reviewService';
import type { MatcherStatus, RunRequest } from '@/services/matcherService';
import { useContracts } from '@/contexts/ContractsContext';
import { useContractDialogs } from '@/contexts/ContractDialogsContext';
import { useFinderStatus } from '@/hooks/useFinder';
import { useMatcherRuns, useMatcherStatus } from '@/hooks/useMatcher';
import { useSuggestionActions, useSuggestions } from '@/hooks/useReview';
import { toast } from '@/hooks/use-toast';
import { documentTitle, explainRefusal, plural } from '@/lib/matching';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ToastAction } from '@/components/ui/toast';
import { ContractGroups, type Skipped } from '@/components/review/ContractGroups';
import { InboxSwitch } from '@/components/finder/InboxSwitch';
import { DecidedList } from '@/components/review/DecidedList';
import { HistoryDialog } from '@/components/review/HistoryDialog';
import { MatcherPanel } from '@/components/review/MatcherPanel';
import { ConfirmRunDialog, FindDocumentDialog, ReprocessContractDialog } from '@/components/review/RunDialogs';
import { SuggestionCard } from '@/components/review/SuggestionCard';
import { SuggestionList } from '@/components/review/SuggestionList';
import { TagImportDialog } from '@/components/review/TagImportDialog';

type OpenView = 'check' | 'links' | 'new';
type View = OpenView | 'rejected' | 'unrelated';

type OpenDialog =
  | { type: 'run'; scope: 'backlog' | 'outdated' }
  | { type: 'contract'; contractId?: string }
  | { type: 'find' }
  | { type: 'history'; documentId: number }
  | { type: 'tags' };

const Empty = ({ title, text }: { title: string; text: string }) => (
  <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-16 text-center">
    <Inbox className="h-8 w-8 text-muted-foreground" />
    <div>
      <p className="font-medium">{title}</p>
      <p className="text-sm text-muted-foreground">{text}</p>
    </div>
  </div>
);

/** An empty inbox is only good news if the matcher works and has run. */
const describeEmpty = (status: MatcherStatus | null | undefined, statusError: boolean): { title: string; text: string } => {
  const title = 'No open suggestions';
  if (!status || statusError) return { title, text: 'The matcher status is unknown, so documents may be missing here.' };
  if (!status.configured) return { title, text: 'The matcher is off, so nothing new will appear here.' };
  if (status.error) return { title, text: 'The matcher has a problem, so documents may be missing here. See above.' };
  if (status.running) return { title, text: 'The matcher is working. Results will appear here.' };
  if (status.counts.failed > 0) return { title, text: `${plural(status.counts.failed, 'document')} could not be matched. See above.` };
  if (!status.lastRun) return { title, text: 'The matcher has not run yet. Start with the backlog from the menu above.' };
  return {
    title: 'All done',
    text: status.automatic ? 'New suggestions appear here when documents arrive in Paperless.' : 'New documents are not matched automatically.',
  };
};

const Review = () => {
  const { contracts, loading, refresh } = useContracts();
  const { openAdd } = useContractDialogs();
  const { suggestions, available, hasNew, isLoading, isFetching, error, refetch } = useSuggestions();
  const { accept, acceptMany, reject, reopen, isPending } = useSuggestionActions();
  const matcher = useMatcherStatus();
  const finder = useFinderStatus();
  const runs = useMatcherRuns();
  const [chosen, setChosen] = useState<View | null>(null);
  // By contract. Kept here, so the reasons stay visible when a group is finished.
  const [skipped, setSkipped] = useState<Record<string, Skipped[]>>({});
  const [dialog, setDialog] = useState<OpenDialog | null>(null);

  const status = matcher.data;
  const canRun = !!status?.configured && !status.running && !runs.start.isPending;

  const loadNew = () => {
    void refetch();
    void refresh();
  };

  // A small run started here: the user is waiting for it, so load its results
  // without asking. Other runs only offer to load theirs.
  const waitingSince = useRef<string | null>(null);
  const finished = status?.lastRun;
  useEffect(() => {
    if (waitingSince.current === null || !finished?.finishedAt || finished.finishedAt === waitingSince.current) return;
    waitingSince.current = null;
    void refetch();
    if (finished.error || finished.failed > 0) {
      toast({ title: 'Reprocessing failed', description: finished.error ?? 'See the reason at the top of the page.', variant: 'destructive' });
    } else {
      toast({ title: 'Reprocessed', description: `${plural(finished.done, 'document')} matched again.` });
    }
  }, [finished, refetch]);
  const loadIntoEmpty = hasNew && suggestions.length === 0 && !error;
  useEffect(() => {
    if (loadIntoEmpty) void refetch();
  }, [loadIntoEmpty, refetch]);

  const start = (request: RunRequest) => {
    setDialog(null);
    const isSmall = request.scope === 'document' || request.scope === 'contract';
    waitingSince.current = isSmall ? (finished?.finishedAt ?? '') : null;
    runs.start.mutate(request, {
      onError: () => {
        waitingSince.current = null;
      },
    });
  };

  const handleAccept = (s: Suggestion, options: AcceptOptions, created = false) =>
    accept.mutate(
      { id: s.id, options },
      {
        onSuccess: () => {
          if (options.fields?.length) void refresh();
        },
        onError: (problem) => {
          if (!created) return;
          toast({
            title: 'Contract created, document not linked',
            description: `${problem.message}. Link the document from the page of the new contract.`,
            variant: 'destructive',
          });
        },
      },
    );
  const handleReject = (s: Suggestion) =>
    reject.mutate(s.id, {
      onSuccess: () =>
        toast({
          title: 'Suggestion rejected',
          description: documentTitle(s),
          duration: 10000,
          action: (
            <ToastAction altText="Undo reject" onClick={() => reopen.mutate(s.id)}>
              Undo
            </ToastAction>
          ),
        }),
    });
  // The contract is saved from the form; accepting afterwards links the document to it.
  const handleCreate = (s: Suggestion, role: DocumentRole) =>
    // The form needs an id; without a better one, use the same as the server does.
    openAdd({ contractId: `paperless-${s.documentId}`, ...s.proposedFields }, (contract) => handleAccept(s, { contractId: contract.id, role, fields: [] }, true));

  const handleAcceptGroup = (contractId: string, items: Suggestion[]) => {
    const titles = new Map(items.map((s) => [s.id, documentTitle(s)]));
    const setGroup = (entries: Skipped[]) => setSkipped((all) => ({ ...all, [contractId]: entries }));
    setGroup([]);
    acceptMany.mutate([...titles.keys()], {
      onSuccess: (result) => {
        setGroup(result.skipped.map(({ id, reason }) => ({ title: titles.get(id) ?? id, reason: explainRefusal(reason) })));
        toast({
          title: `${plural(result.accepted.length, 'document')} linked`,
          description: result.skipped.length > 0 ? `${result.skipped.length} skipped, see the reasons in the group.` : undefined,
        });
      },
    });
  };

  const showHistory = (documentId: number) => setDialog({ type: 'history', documentId });

  const card = (s: Suggestion, shortcuts = false) => (
    <SuggestionCard
      key={s.id}
      suggestion={s}
      contracts={contracts}
      shortcuts={shortcuts}
      busy={isPending}
      onAccept={(options) => handleAccept(s, options)}
      onCreate={(role) => handleCreate(s, role)}
      onReject={() => handleReject(s)}
      onHistory={() => showHistory(s.documentId)}
    />
  );

  const open: Record<OpenView, Suggestion[]> = { check: [], links: [], new: [] };
  for (const s of suggestions) open[s.check ? 'check' : s.kind === 'link' ? 'links' : 'new'].push(s);
  const tabs: { view: View; label: string; count: number }[] = [
    { view: 'check', label: 'To check', count: open.check.length },
    { view: 'links', label: 'By contract', count: open.links.length },
    { view: 'new', label: 'New contracts', count: open.new.length },
    { view: 'rejected', label: 'Rejected', count: status?.counts.rejected ?? 0 },
    { view: 'unrelated', label: 'Unrelated', count: status?.counts.unrelated ?? 0 },
  ];
  // Flagged ones come first. When a list is finished, go on with the next one.
  const isDecided = chosen === 'rejected' || chosen === 'unrelated';
  const next = (['check', 'links', 'new'] as const).find((v) => open[v].length > 0);
  const hasSkipped = Object.values(skipped).some((entries) => entries.length > 0);
  const canStay = isDecided || (chosen && open[chosen].length > 0) || (hasSkipped && (chosen === 'links' || !next));
  const view: View | undefined = canStay ? (chosen ?? 'links') : next;

  let content: ReactNode;
  if (isLoading || loading) {
    content = (
      <div className="flex min-h-[40vh] items-center justify-center gap-3 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" />
        Loading suggestions…
      </div>
    );
  } else if (error) {
    content = (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm">
        <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
        <span className="min-w-0 flex-1">
          <span className="font-medium">Suggestions could not be loaded.</span> {error.message}
        </span>
        <Button variant="outline" size="sm" disabled={isFetching} onClick={() => void refetch()}>
          Retry
        </Button>
      </div>
    );
  } else if (!available) {
    content = <Empty title="Not available yet" text="This server does not suggest document matches yet." />;
  } else {
    content = (
      <>
        <div role="group" aria-label="Show" className="-mx-4 flex [scrollbar-width:none] gap-1 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
          {tabs.map((tab) => (
            <button
              key={tab.view}
              type="button"
              aria-pressed={tab.view === view}
              disabled={tab.count === 0 && tab.view !== view}
              onClick={() => setChosen(tab.view)}
              className={cn(
                'h-9 shrink-0 whitespace-nowrap rounded-md px-3 text-sm font-medium text-muted-foreground hover:bg-accent disabled:pointer-events-none disabled:opacity-50 max-md:h-10',
                tab.view === view && 'bg-primary/10 text-primary hover:bg-primary/10',
              )}
            >
              {tab.label} <span className="tabular-nums">{tab.count.toLocaleString('en')}</span>
            </button>
          ))}
        </div>
        {view === undefined && <Empty {...describeEmpty(status, !!matcher.error)} />}
        {view === 'new' && finder.data && (
          <p className="text-sm text-muted-foreground">
            Single documents without a contract. For a list grouped by provider, see{' '}
            <Link to="/missing-contracts" className="text-primary underline">
              Missing contracts
            </Link>
            .
          </p>
        )}
        {(view === 'check' || view === 'new') && (
          <SuggestionList key={view} suggestions={open[view]} contracts={contracts} renderCard={card} />
        )}
        {view === 'links' && (
          <ContractGroups
            suggestions={open.links}
            contracts={contracts}
            actions={{
              busy: isPending,
              accepting: acceptMany.isPending,
              skipped,
              onDismissSkipped: (contractId) => setSkipped((all) => ({ ...all, [contractId]: [] })),
              onAcceptGroup: handleAcceptGroup,
              onReject: handleReject,
              onReprocess: canRun ? (contractId) => setDialog({ type: 'contract', contractId }) : undefined,
              renderCard: (s) => card(s),
            }}
          />
        )}
        {(view === 'rejected' || view === 'unrelated') && (
          <DecidedList
            key={view}
            status={view}
            contracts={contracts}
            busy={isPending}
            onReopen={(s) => reopen.mutate(s.id)}
            onHistory={showHistory}
          />
        )}
      </>
    );
  }

  return (
    <div className="space-y-5">
      <InboxSwitch />
      <header className="flex items-start justify-between gap-3 md:!mt-0">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Review</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {available && suggestions.length > 0
              ? `${suggestions.length.toLocaleString('en')} open. Nothing changes until you accept.`
              : 'Suggested matches between documents and contracts.'}
          </p>
        </div>
        {status && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="shrink-0">
                <MoreHorizontal />
                Matcher
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem disabled={!canRun} onSelect={() => setDialog({ type: 'run', scope: 'backlog' })}>
                <Play className="mr-2 h-4 w-4" />
                Match the backlog…
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!canRun} onSelect={() => setDialog({ type: 'run', scope: 'outdated' })}>
                <RefreshCw className="mr-2 h-4 w-4" />
                Reprocess outdated results…
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!canRun} onSelect={() => setDialog({ type: 'contract' })}>
                <RefreshCw className="mr-2 h-4 w-4" />
                Reprocess a contract…
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setDialog({ type: 'find' })}>
                <FileSearch className="mr-2 h-4 w-4" />
                Find a document…
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setDialog({ type: 'tags' })}>
                <Tags className="mr-2 h-4 w-4" />
                Import contract tags…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>

      <MatcherPanel status={status} error={matcher.error} onRetryStatus={() => void matcher.refetch()} runs={runs} onHistory={showHistory} />

      {hasNew && suggestions.length > 0 && !error && (
        <div role="status" className="flex items-center gap-3 rounded-lg border border-info/25 bg-info/10 px-4 py-2 text-sm">
          <span className="flex-1">The matcher has new results.</span>
          <Button variant="outline" size="sm" onClick={loadNew}>
            Load them
          </Button>
        </div>
      )}

      {content}

      {dialog?.type === 'run' && (
        <ConfirmRunDialog
          scope={dialog.scope}
          model={status?.model ?? 'an unknown model'}
          onConfirm={() => start({ scope: dialog.scope })}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === 'contract' && (
        <ReprocessContractDialog
          contracts={contracts}
          initialId={dialog.contractId}
          onConfirm={(contractId) => start({ scope: 'contract', contractId })}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === 'find' && <FindDocumentDialog onFind={showHistory} onClose={() => setDialog(null)} />}
      {dialog?.type === 'history' && (
        <HistoryDialog
          documentId={dialog.documentId}
          contracts={contracts}
          onReprocess={canRun ? () => start({ scope: 'document', documentId: dialog.documentId }) : undefined}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === 'tags' && <TagImportDialog onClose={() => setDialog(null)} onImported={() => void refresh()} />}
    </div>
  );
};

export default Review;
