import { useEffect, useState } from 'react';
import { AlertCircle, Inbox, Loader2 } from 'lucide-react';
import type { DocumentRole } from '@/types/contract';
import type { AcceptOptions, Suggestion } from '@/services/reviewService';
import { useContracts } from '@/contexts/ContractsContext';
import { useContractDialogs } from '@/contexts/ContractDialogsContext';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useSuggestionActions, useSuggestions } from '@/hooks/useReview';
import { toast } from '@/hooks/use-toast';
import { shouldIgnoreShortcut } from '@/lib/keyboard';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { ToastAction } from '@/components/ui/toast';
import { Confidence } from '@/components/review/Confidence';
import { SuggestionCard } from '@/components/review/SuggestionCard';

const Empty = ({ title, text }: { title: string; text: string }) => (
  <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-16 text-center">
    <Inbox className="h-8 w-8 text-muted-foreground" />
    <div>
      <p className="font-medium">{title}</p>
      <p className="text-sm text-muted-foreground">{text}</p>
    </div>
  </div>
);

const Review = () => {
  const { contracts, loading, refresh } = useContracts();
  const { openAdd } = useContractDialogs();
  const { suggestions, available, isLoading, error, refetch } = useSuggestions();
  const { accept, reject, reopen, isPending } = useSuggestionActions();
  const isWide = useMediaQuery('(min-width: 1024px)');

  // Remember the position too, so handling one item moves on to the next.
  const [selection, setSelection] = useState<{ id?: string; index: number }>({ index: 0 });
  const found = suggestions.findIndex((s) => s.id === selection.id);
  const index = found >= 0 ? found : Math.max(0, Math.min(selection.index, suggestions.length - 1));
  const selected: Suggestion | undefined = suggestions[index];

  useEffect(() => {
    if (!isWide) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (shouldIgnoreShortcut(event)) return;
      const step = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 }[event.key];
      const next = step ? suggestions[index + step] : undefined;
      if (!next) return;
      event.preventDefault();
      setSelection({ id: next.id, index: index + step! });
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isWide, suggestions, index]);

  const contractName = (s: Suggestion) => contracts.find((c) => c.id === s.contractId)?.name ?? 'Unknown contract';

  const card = (s: Suggestion, shortcuts = false) => {
    const position = suggestions.indexOf(s);
    const handled = () => setSelection({ index: position });
    const handleAccept = (options: AcceptOptions) =>
      accept.mutate(
        { id: s.id, options },
        {
          onSuccess: () => {
            handled();
            if (options.fields?.length) void refresh();
          },
        },
      );
    const handleReject = () =>
      reject.mutate(s.id, {
        onSuccess: () => {
          handled();
          const undo = () => {
            reopen.mutate(s.id);
            setSelection({ id: s.id, index: position });
          };
          toast({
            title: 'Suggestion rejected',
            description: s.document?.title,
            duration: 10000,
            action: (
              <ToastAction altText="Undo reject" onClick={undo}>
                Undo
              </ToastAction>
            ),
          });
        },
      });
    // The contract is saved from the form; accepting afterwards links the document to it.
    const handleCreate = (role: DocumentRole) =>
      openAdd(s.proposedFields, (created) => handleAccept({ contractId: created.id, role, fields: [] }));

    return (
      <SuggestionCard
        key={s.id}
        suggestion={s}
        contracts={contracts}
        shortcuts={shortcuts}
        busy={isPending}
        onAccept={handleAccept}
        onCreate={handleCreate}
        onReject={handleReject}
      />
    );
  };

  let content;
  if (isLoading || loading) {
    content = (
      <div className="flex min-h-[40vh] items-center justify-center gap-3 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" />
        Loading suggestions…
      </div>
    );
  } else if (error) {
    content = (
      <div className="flex items-center gap-3 rounded-lg border px-4 py-3 text-sm">
        <AlertCircle className="h-4 w-4 text-warning" />
        <span className="flex-1">Suggestions could not be loaded.</span>
        <Button variant="outline" size="sm" onClick={() => void refetch()}>
          Retry
        </Button>
      </div>
    );
  } else if (!available) {
    content = <Empty title="Not available yet" text="This server does not suggest document matches yet." />;
  } else if (!selected) {
    content = <Empty title="All done" text="New suggestions appear here when documents arrive in Paperless." />;
  } else if (isWide) {
    content = (
      <div className="grid grid-cols-[18rem_minmax(0,1fr)] items-start gap-5">
        <ul className="divide-y overflow-hidden rounded-lg border bg-card">
          {suggestions.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                aria-current={s.id === selected.id ? 'true' : undefined}
                onClick={() => setSelection({ id: s.id, index: i })}
                className={cn('w-full px-4 py-3 text-left hover:bg-accent/60', s.id === selected.id && 'bg-primary/10 hover:bg-primary/10')}
              >
                <span className="line-clamp-2 text-sm font-medium">{s.document?.title ?? `Document ${s.documentId}`}</span>
                <span className="mt-1 flex items-center justify-between gap-2">
                  <span className="truncate text-xs text-muted-foreground">
                    {s.kind === 'link' ? contractName(s) : s.kind === 'new-contract' ? 'New contract' : 'Not a contract document'}
                  </span>
                  <Confidence value={s.confidence} source={s.source} />
                </span>
              </button>
            </li>
          ))}
        </ul>
        {card(selected, true)}
      </div>
    );
  } else {
    content = <div className="space-y-4">{suggestions.map((s) => card(s))}</div>;
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Review</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {available && suggestions.length > 0
            ? `${suggestions.length} open. Nothing changes until you accept.`
            : 'Suggested matches between documents and contracts.'}
        </p>
      </header>
      {content}
    </div>
  );
};

export default Review;
