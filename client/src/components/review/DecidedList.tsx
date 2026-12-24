import { useState } from 'react';
import { AlertCircle, History, Loader2, RotateCcw } from 'lucide-react';
import type { Contract } from '@/types/contract';
import type { Suggestion } from '@/services/reviewService';
import { useDecidedSuggestions } from '@/hooks/useReview';
import { formatDate } from '@/lib/dates';
import { documentTitle } from '@/lib/matching';
import { Button } from '@/components/ui/button';
import { ShowMore } from './ShowMore';

const STEP = 50;

interface DecidedListProps {
  status: 'rejected' | 'unrelated';
  contracts: Contract[];
  busy: boolean;
  onReopen: (suggestion: Suggestion) => void;
  onHistory: (documentId: number) => void;
}

export const DecidedList = ({ status, contracts, busy, onReopen, onHistory }: DecidedListProps) => {
  const { data, isLoading, error, refetch } = useDecidedSuggestions(status);
  const [limit, setLimit] = useState(STEP);

  if (isLoading) return <Loader2 className="mx-auto my-10 h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading" />;
  if (error) {
    return (
      <div role="alert" className="flex items-center gap-3 rounded-lg border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm">
        <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
        <span className="flex-1">This list could not be loaded: {error.message}</span>
        <Button variant="outline" size="sm" onClick={() => void refetch()}>
          Retry
        </Button>
      </div>
    );
  }

  const suggestions = data?.suggestions ?? [];
  const describe = (s: Suggestion) => {
    if (s.kind === 'new-contract') return 'Suggested as a new contract';
    if (s.kind === 'unrelated') return 'Not a contract document';
    return `Suggested for ${contracts.find((c) => c.id === s.contractId)?.name ?? 'a contract that no longer exists'}`;
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {status === 'rejected'
          ? 'What you rejected. Reopen an entry to decide again.'
          : 'The matcher found no contract for these. If one is wrong, open the document in Paperless or link it from the contract page.'}
      </p>
      {suggestions.length === 0 && <p className="text-sm">Nothing here.</p>}
      {suggestions.length > 0 && (
        <ul className="divide-y rounded-lg border bg-card">
          {suggestions.slice(0, limit).map((s) => (
            <li key={s.id} className="flex items-start gap-2 px-3 py-2.5 sm:px-4">
              <div className="min-w-0 flex-1 text-sm">
                {s.document ? (
                  <a href={s.document.paperlessUrl} target="_blank" rel="noopener noreferrer" className="break-words font-medium hover:underline">
                    {documentTitle(s)}
                  </a>
                ) : (
                  <span className="font-medium">{documentTitle(s)}</span>
                )}
                <p className="text-xs text-muted-foreground">
                  {[s.document && formatDate(s.document.created), s.document?.correspondent, describe(s)].filter(Boolean).join(' · ')}
                </p>
                <p className="break-words text-xs">{s.reason}</p>
              </div>
              {status === 'rejected' && (
                <Button variant="outline" size="sm" disabled={busy} onClick={() => onReopen(s)}>
                  <RotateCcw />
                  Reopen
                </Button>
              )}
              <Button variant="ghost" size="icon" onClick={() => onHistory(s.documentId)} aria-label={`History of ${documentTitle(s)}`} title="History">
                <History />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ShowMore hidden={suggestions.length - limit} step={STEP} onClick={() => setLimit(limit + STEP)} />
    </div>
  );
};
