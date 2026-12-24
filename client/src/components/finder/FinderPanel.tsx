import { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp } from 'lucide-react';
import type { FinderRunSummary, FinderStatus } from '@/services/finderService';
import type { useFinderRuns } from '@/hooks/useFinder';
import { formatDateTime } from '@/lib/dates';
import { describePeriod } from '@/lib/finder';
import { formatCost, plural } from '@/lib/matching';
import { Fact, Failures, Notice, RunProgress } from '@/components/review/RunParts';
import { Button } from '@/components/ui/button';

const describeResults = (run: FinderRunSummary) =>
  [
    `${plural(run.found, 'document')} with signs of a contract`,
    run.failed > 0 && `${run.failed} failed`,
    formatCost(run.costUsd),
  ]
    .filter(Boolean)
    .join(', ');

const describeEnd = (run: FinderRunSummary) => {
  if (run.error) return 'failed';
  if (run.done < run.total) return 'stopped early';
  return run.total === 0 ? 'no new documents to search' : 'finished';
};

interface FinderPanelProps {
  status: FinderStatus;
  error: Error | null;
  onRetryStatus: () => void;
  runs: ReturnType<typeof useFinderRuns>;
}

export const FinderPanel = ({ status, error, onRetryStatus, runs }: FinderPanelProps) => {
  const [details, setDetails] = useState(false);
  const { running, lastRun, counts } = status;
  const healthy = !error && !status.error && status.configured && counts.failed === 0;

  return (
    <section aria-label="Contract finder" className="overflow-hidden rounded-lg border bg-card">
      {error && (
        <Notice
          tone="danger"
          action={
            <Button variant="outline" size="sm" onClick={onRetryStatus}>
              Retry
            </Button>
          }
        >
          The status could not be loaded: {error.message} What you see below may be out of date.
        </Notice>
      )}
      {!status.configured && (
        <Notice tone="warning">The contract finder is off: the server has no Mistral key or no access to Paperless.</Notice>
      )}
      {status.error && (
        <Notice tone="danger">
          <span className="font-medium">The contract finder has a problem.</span> {status.error}
        </Notice>
      )}
      {running && (
        <RunProgress
          label={running.scope === 'new' ? 'Searching' : 'Trying again'}
          run={running}
          results={describeResults(running)}
          stop={runs.stop}
        />
      )}
      <Failures
        failures={status.failures}
        text={`${plural(counts.failed, 'document')} could not be searched.`}
        canRetry={status.configured && !running && !runs.start.isPending}
        onRetry={() => runs.start.mutate({ scope: 'failed', months: status.months })}
      />
      {counts.bankStatements > 0 && (
        <p className="border-t px-4 py-2.5 text-sm first:border-t-0">
          {plural(counts.bankStatements, 'bank or card statement')} recognized.{' '}
          <span className="text-muted-foreground">
            Their bookings are not analysed yet, so a contract that only shows up there is not on this list.
          </span>
        </p>
      )}

      <button
        type="button"
        aria-expanded={details}
        onClick={() => setDetails(!details)}
        className="flex min-h-11 w-full items-center gap-3 border-t px-4 py-2 text-left text-sm first:border-t-0 hover:bg-accent/60"
      >
        {healthy && !running && lastRun && describeEnd(lastRun) !== 'stopped early' && (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
        )}
        <span className="min-w-0 flex-1">
          {lastRun ? `Last search ${formatDateTime(lastRun.finishedAt ?? lastRun.startedAt)}: ${describeEnd(lastRun)}` : 'No search has finished yet'}
        </span>
        <span className="text-xs text-muted-foreground">{details ? 'Less' : 'Details'}</span>
        {details ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
      </button>
      {details && (
        <dl className="grid gap-x-6 gap-y-3 border-t px-4 py-3 text-sm sm:grid-cols-2">
          {lastRun && (
            <Fact label="Last search">
              {lastRun.done.toLocaleString('en')} of {plural(lastRun.total, 'document')}: {describeResults(lastRun)}
            </Fact>
          )}
          {lastRun && (
            <Fact label="Not searched yet">
              {plural(counts.pending, 'document')}, counting only the age limit of the last search ({describePeriod(status.months)})
            </Fact>
          )}
          <Fact label="On the list">
            {plural(counts.open, 'entry', 'entries')}, {counts.active.toLocaleString('en')} probably still active
          </Fact>
          <Fact label="Estimated cost so far">
            {formatCost(status.usage.costUsd)} ({status.model})
          </Fact>
        </dl>
      )}
    </section>
  );
};
