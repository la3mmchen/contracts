import { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp } from 'lucide-react';
import type { MatcherStatus, RunSummary } from '@/services/matcherService';
import type { useMatcherRuns } from '@/hooks/useMatcher';
import { formatDateTime } from '@/lib/dates';
import { formatCost, plural, SCOPE_LABELS } from '@/lib/matching';
import { Button } from '@/components/ui/button';
import { Fact, Failures, Notice, RunProgress } from '@/components/review/RunParts';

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

interface MatcherPanelProps {
  status?: MatcherStatus | null;
  error: Error | null;
  onRetryStatus: () => void;
  runs: ReturnType<typeof useMatcherRuns>;
  onHistory: (documentId: number) => void;
}

export const MatcherPanel = ({ status, error, onRetryStatus, runs, onHistory }: MatcherPanelProps) => {
  const [details, setDetails] = useState(false);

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
        <RunProgress label={SCOPE_LABELS[running.scope]} run={running} results={describeResults(running)} stop={runs.stop} />
      )}

      <Failures
        failures={failures}
        text={`${plural(counts.failed, 'document')} could not be matched.`}
        canRetry={status.configured && !running && !runs.start.isPending}
        onRetry={() => runs.start.mutate({ scope: 'failed' })}
        onSelect={onHistory}
      />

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
