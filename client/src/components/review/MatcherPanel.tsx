import { useState, type ReactNode } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Loader2, RotateCcw, Square } from 'lucide-react';
import type { MatcherStatus, RunSummary } from '@/services/matcherService';
import type { useMatcherRuns } from '@/hooks/useMatcher';
import { formatDateTime } from '@/lib/dates';
import { formatCost, plural, SCOPE_LABELS } from '@/lib/matching';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { ShowMore } from './ShowMore';

const FAILURE_STEP = 20;

const describeResults = (run: RunSummary) =>
  [
    plural(run.link, 'link'),
    plural(run.newContract, 'new contract'),
    `${run.unrelated} unrelated`,
    run.check > 0 && `${run.check} to check`,
    run.failed > 0 && `${run.failed} failed`,
    formatCost(run.costUsd),
  ]
    .filter(Boolean)
    .join(', ');

const Notice = ({ tone, children, action }: { tone: 'danger' | 'warning'; children: ReactNode; action?: ReactNode }) => (
  <div
    role="alert"
    className={cn(
      'flex flex-wrap items-center gap-x-3 gap-y-2 border-t px-4 py-2.5 text-sm first:border-t-0',
      tone === 'danger' ? 'bg-destructive/10' : 'bg-warning/10',
    )}
  >
    {tone === 'danger' ? (
      <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
    ) : (
      <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
    )}
    <div className="min-w-0 flex-1 break-words">{children}</div>
    {action}
  </div>
);

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd>{children}</dd>
  </div>
);

interface MatcherPanelProps {
  status?: MatcherStatus | null;
  error: Error | null;
  onRetryStatus: () => void;
  runs: ReturnType<typeof useMatcherRuns>;
  onHistory: (documentId: number) => void;
}

export const MatcherPanel = ({ status, error, onRetryStatus, runs, onHistory }: MatcherPanelProps) => {
  const [details, setDetails] = useState(false);
  const [showFailures, setShowFailures] = useState(false);
  const [limit, setLimit] = useState(FAILURE_STEP);

  const statusProblem = error && (
    <Notice
      tone="danger"
      action={
        <Button variant="outline" size="sm" onClick={onRetryStatus}>
          Retry
        </Button>
      }
    >
      The matcher status could not be loaded: {error.message}
      {status && ' What you see below may be out of date.'}
    </Notice>
  );
  if (!status) return statusProblem ? <section className="overflow-hidden rounded-lg border bg-card">{statusProblem}</section> : null;

  const { running, lastRun, counts, failures } = status;
  const stoppedEarly = !!lastRun && !lastRun.error && lastRun.done < lastRun.total;
  const healthy = !error && !status.error && status.configured && counts.failed === 0;

  return (
    <section aria-label="Matcher" className="overflow-hidden rounded-lg border bg-card">
      {statusProblem}
      {!status.configured && (
        <Notice tone="warning">
          The matcher is off: the server has no Mistral key or no access to Paperless. New documents are not matched.
        </Notice>
      )}
      {status.error && (
        <Notice tone="danger">
          <span className="font-medium">The matcher has a problem.</span> {status.error}
        </Notice>
      )}

      {running && (
        <div className="space-y-2 border-t px-4 py-3 text-sm first:border-t-0">
          <div className="flex items-center gap-3">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
            <p className="min-w-0 flex-1">
              <span className="font-medium">{SCOPE_LABELS[running.scope]}:</span>{' '}
              {running.total > 0
                ? `${running.done.toLocaleString('en')} of ${running.total.toLocaleString('en')}`
                : 'looking for documents…'}
            </p>
            <Button variant="outline" size="sm" disabled={runs.stop.isPending} onClick={() => runs.stop.mutate()}>
              {runs.stop.isPending ? <Loader2 className="animate-spin" /> : <Square />}
              {runs.stop.isPending ? 'Stopping…' : 'Stop'}
            </Button>
          </div>
          <Progress className="h-2" value={running.total > 0 ? (running.done / running.total) * 100 : 0} aria-label="Progress of the run" />
          <p className="text-xs text-muted-foreground">{describeResults(running)}</p>
        </div>
      )}

      {counts.failed > 0 && (
        <Notice
          tone="warning"
          action={
            <>
              <Button variant="ghost" size="sm" aria-expanded={showFailures} onClick={() => setShowFailures(!showFailures)}>
                {showFailures ? 'Hide' : 'Show'}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!status.configured || !!running || runs.start.isPending}
                onClick={() => runs.start.mutate({ scope: 'failed' })}
              >
                <RotateCcw />
                Retry failed
              </Button>
            </>
          }
        >
          {plural(counts.failed, 'document')} could not be matched.
        </Notice>
      )}
      {showFailures && failures.length > 0 && (
        <div className="space-y-2 border-t px-4 py-3">
          <ul className="space-y-2 text-sm">
            {failures.slice(0, limit).map((f) => (
              <li key={f.documentId} className="break-words">
                <button type="button" className="font-medium text-primary hover:underline" onClick={() => onHistory(f.documentId)}>
                  Document {f.documentId}
                </button>
                : {f.message}
                <span className="block text-xs text-muted-foreground">
                  {plural(f.attempts, 'attempt')}, last on {formatDateTime(f.at)}
                </span>
              </li>
            ))}
          </ul>
          <ShowMore hidden={failures.length - limit} step={FAILURE_STEP} onClick={() => setLimit(limit + FAILURE_STEP)} />
        </div>
      )}

      <button
        type="button"
        aria-expanded={details}
        onClick={() => setDetails(!details)}
        className="flex min-h-11 w-full items-center gap-3 border-t px-4 py-2 text-left text-sm first:border-t-0 hover:bg-accent/60"
      >
        {healthy && !running && lastRun && !stoppedEarly && <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />}
        <span className="min-w-0 flex-1">
          {lastRun
            ? `Last run ${formatDateTime(lastRun.finishedAt ?? lastRun.startedAt)}: ${
                lastRun.error ? 'failed' : stoppedEarly ? 'stopped early' : lastRun.total === 0 ? 'nothing to do' : 'finished'
              }`
            : 'No run has finished yet'}
        </span>
        <span className="text-xs text-muted-foreground">{details ? 'Less' : 'Details'}</span>
        {details ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
      </button>
      {details && (
        <dl className="grid gap-x-6 gap-y-3 border-t px-4 py-3 text-sm sm:grid-cols-2">
          {lastRun && (
            <Fact label={`Last run (${SCOPE_LABELS[lastRun.scope].toLowerCase()})`}>
              {lastRun.done.toLocaleString('en')} of {plural(lastRun.total, 'document')}
              {lastRun.total > 0 && `: ${describeResults(lastRun)}`}
            </Fact>
          )}
          <Fact label="Open">
            {plural(counts.open, 'suggestion')}, {counts.flagged.toLocaleString('en')} of them flagged
          </Fact>
          <Fact label="Decided">
            {counts.accepted.toLocaleString('en')} accepted, {counts.rejected.toLocaleString('en')} rejected
          </Fact>
          <Fact label="New documents">
            {status.automatic ? `Matched automatically, every ${plural(status.intervalMinutes, 'minute')}` : 'Not matched automatically'}
          </Fact>
          <Fact label="Estimated cost so far">
            {formatCost(status.usage.costUsd)} ({status.model})
          </Fact>
        </dl>
      )}
    </section>
  );
};
