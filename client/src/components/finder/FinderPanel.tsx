import { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp } from 'lucide-react';
import { t } from '@/i18n';
import { errorText } from '@/i18n/errors';
import type { FinderRunSummary, FinderStatus } from '@/services/finderService';
import type { useFinderRuns } from '@/hooks/useFinder';
import { formatDateTime } from '@/lib/dates';
import { describePeriod } from '@/lib/finder';
import { formatCost, getRunEnd } from '@/lib/matching';
import { Fact, Failures, Notice, RunProgress } from '@/components/review/RunParts';
import { Button } from '@/components/ui/button';

const describeResults = (run: FinderRunSummary) =>
  [
    t.finderPanel.found(run.found),
    run.failed > 0 && t.runs.failed(run.failed),
    formatCost(run.costUsd),
  ]
    .filter(Boolean)
    .join(', ');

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
    <section aria-label={t.finderPanel.title} className="overflow-hidden rounded-lg border bg-card">
      {error && (
        <Notice
          tone="danger"
          action={
            <Button variant="outline" size="sm" onClick={onRetryStatus}>
              {t.common.retry}
            </Button>
          }
        >
          {t.finderPanel.statusFailed(errorText(error))}
        </Notice>
      )}
      {!status.configured && (
        <Notice tone="warning">{t.finderPanel.off}</Notice>
      )}
      {status.error && (
        <Notice tone="danger">
          <span className="font-medium">{t.finderPanel.problem}</span> {errorText(status.error)}
        </Notice>
      )}
      {running && (
        <RunProgress
          label={running.scope === 'new' ? t.finderPanel.searching : t.runs.tryingAgain}
          run={running}
          results={describeResults(running)}
          stop={runs.stop}
        />
      )}
      <Failures
        failures={status.failures}
        text={t.finderPanel.failed(counts.failed)}
        canRetry={status.configured && !running && !runs.start.isPending}
        onRetry={() => runs.start.mutate({ scope: 'failed', months: status.months })}
      />
      {counts.bankStatements > 0 && (
        <p className="border-t px-4 py-2.5 text-sm first:border-t-0">
          {t.finderPanel.bankStatements(counts.bankStatements)}{' '}
          <span className="text-muted-foreground">{t.finderPanel.bankStatementsHint}</span>
        </p>
      )}

      <button
        type="button"
        aria-expanded={details}
        onClick={() => setDetails(!details)}
        className="flex min-h-11 w-full items-center gap-3 border-t px-4 py-2 text-left text-sm first:border-t-0 hover:bg-accent/60"
      >
        {healthy && !running && lastRun && getRunEnd(lastRun) !== 'stopped' && (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
        )}
        <span className="min-w-0 flex-1">
          {lastRun ? t.finderPanel.lastSearchEnd(formatDateTime(lastRun.finishedAt ?? lastRun.startedAt), getRunEnd(lastRun)) : t.finderPanel.noSearch}
        </span>
        <span className="text-xs text-muted-foreground">{details ? t.common.less : t.common.details}</span>
        {details ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
      </button>
      {details && (
        <dl className="grid gap-x-6 gap-y-3 border-t px-4 py-3 text-sm sm:grid-cols-2">
          {lastRun && (
            <Fact label={t.finderPanel.lastSearch}>
              {t.matcher.doneOf(lastRun.done, lastRun.total)}: {describeResults(lastRun)}
            </Fact>
          )}
          {lastRun && (
            <Fact label={t.finderPanel.notSearched}>
              {t.finderPanel.pending(counts.pending, describePeriod(status.months))}
            </Fact>
          )}
          <Fact label={t.finderPanel.onList}>
            {t.finderPanel.onListCounts(counts.open, counts.active)}
          </Fact>
          <Fact label={t.runs.costSoFar}>
            {formatCost(status.usage.costUsd)} ({status.model})
          </Fact>
        </dl>
      )}
    </section>
  );
};
