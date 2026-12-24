import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import type { Contract } from '@/types/contract';
import type { HistoryEntry } from '@/services/matcherService';
import { useMatchRecord } from '@/hooks/useMatcher';
import { formatDate, formatDateTime } from '@/lib/dates';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const EVENTS: Record<HistoryEntry['event'], string> = {
  matched: 'Matched',
  accepted: 'Accepted',
  rejected: 'Rejected',
  reopened: 'Reopened',
};

interface HistoryDialogProps {
  documentId: number;
  contracts: Contract[];
  /** Absent while no run can be started. */
  onReprocess?: () => void;
  onClose: () => void;
}

export const HistoryDialog = ({ documentId, contracts, onReprocess, onClose }: HistoryDialogProps) => {
  const { data: record, isLoading, error } = useMatchRecord(documentId);

  const target = ({ kind, contractId }: HistoryEntry) => {
    if (contractId) return contracts.find((c) => c.id === contractId)?.name ?? 'a contract that no longer exists';
    return kind === 'new-contract' ? 'new contract' : 'not a contract document';
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[85dvh] flex-col">
        <DialogHeader>
          <DialogTitle className="break-words pr-6">{record?.document.title ?? `Document ${documentId}`}</DialogTitle>
          <DialogDescription>
            {record
              ? [`Document ${documentId}`, record.document.created && formatDate(record.document.created), record.document.correspondent]
                  .filter(Boolean)
                  .join(' · ')
              : 'What the matcher did with this document'}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto text-sm">
          {isLoading && <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading history" />}
          {error && (
            <p role="alert" className="text-destructive">
              The history could not be loaded: {error.message}
            </p>
          )}
          {record === null && <p>The matcher has not processed this document yet.</p>}
          {record?.failure && (
            <p className="flex items-start gap-2 rounded-md bg-destructive/10 px-3 py-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <span className="min-w-0 break-words">
                Last attempt failed on {formatDateTime(record.failure.at)}: {record.failure.message}
              </span>
            </p>
          )}
          {record && record.history.length > 0 && (
            <ol className="space-y-3">
              {[...record.history].reverse().map((entry, i) => (
                <li key={i} className="border-l-2 border-primary/40 pl-3">
                  <p className="break-words">
                    <span className="font-medium">{EVENTS[entry.event]}:</span> {target(entry)}
                  </p>
                  {entry.reason && <p className="break-words">{entry.reason}</p>}
                  <p className="text-xs text-muted-foreground">{[formatDateTime(entry.at), entry.model].filter(Boolean).join(' · ')}</p>
                </li>
              ))}
            </ol>
          )}
        </div>

        {onReprocess && (
          <DialogFooter className="items-center gap-2 border-t pt-4 sm:justify-between">
            <p className="text-xs text-muted-foreground">Sends the text of this document to Mistral. Confirmed links stay.</p>
            <Button variant="outline" className="shrink-0 max-sm:w-full" onClick={onReprocess}>
              <RefreshCw />
              {record?.history.length ? 'Reprocess' : 'Process now'}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
};
