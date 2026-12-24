import { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp } from 'lucide-react';
import { t } from '@/i18n';
import { errorText } from '@/i18n/errors';
import type { MatcherStatus, RunSummary } from '@/services/matcherService';
import type { useMatcherRuns } from '@/hooks/useMatcher';
import { formatDateTime } from '@/lib/dates';
import { formatCost, getRunEnd } from '@/lib/matching';
import { Button } from '@/components/ui/button';
import { Fact, Failures, Notice, RunProgress } from '@/components/review/RunParts';

const describeResults = (run: RunSummary) =>
  [
    t.matcher.results(run.link, run.newContract, run.unrelated),
    run.check > 0 && t.matcher.toCheck(run.check),
    run.failed > 0 && t.runs.failed(run.failed),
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
          {t.common.retry}
        </Button>
      }
    >
      {t.matcher.statusFailed(errorText(error))}
      {status && ` ${t.runs.outdatedView}`}
    </Notice>
  );
  if (!status) return statusProblem ? <section className="overflow-hidden rounded-lg border bg-card">{statusProblem}</section> : null;

  const { running, lastRun, counts, failures } = status;
  const stoppedEarly = !!lastRun && getRunEnd(lastRun) === 'stopped';
  const healthy = !error && !status.error && status.configured && counts.failed === 0;

  return (
    <section aria-label={t.matcher.title} className="overflow-hidden rounded-lg border bg-card">
      {statusProblem}
      {!status.configured && (
        <Notice tone="warning">{t.matcher.off}</Notice>
      )}
      {status.error && (
        <Notice tone="danger">
          <span className="font-medium">{t.matcher.problem}</span> {errorText(status.error)}
        </Notice>
      )}

      {running && (
        <RunProgress label={t.matcher.scopes[running.scope]} run={running} results={describeResults(running)} stop={runs.stop} />
      )}

      <Failures
        failures={failures}
        text={t.matcher.notMatched(counts.failed)}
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
            ? t.matcher.lastRun(formatDateTime(lastRun.finishedAt ?? lastRun.startedAt), getRunEnd(lastRun))
            : t.matcher.noRun}
        </span>
        <span className="text-xs text-muted-foreground">{details ? t.common.less : t.common.details}</span>
        {details ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
      </button>
      {details && (
        <dl className="grid gap-x-6 gap-y-3 border-t px-4 py-3 text-sm sm:grid-cols-2">
          {lastRun && (
            <Fact label={t.matcher.lastRunLabel(t.matcher.scopes[lastRun.scope])}>
              {t.matcher.doneOf(lastRun.done, lastRun.total)}
              {lastRun.total > 0 && `: ${describeResults(lastRun)}`}
            </Fact>
          )}
          <Fact label={t.matcher.open}>
            {t.matcher.openCounts(counts.open, counts.flagged)}
          </Fact>
          <Fact label={t.matcher.decided}>
            {t.matcher.decidedCounts(counts.accepted, counts.rejected)}
          </Fact>
          <Fact label={t.matcher.newDocuments}>
            {status.automatic ? t.matcher.automatic(status.intervalMinutes) : t.matcher.notAutomatic}
          </Fact>
          <Fact label={t.runs.costSoFar}>
            {formatCost(status.usage.costUsd)} ({status.model})
          </Fact>
        </dl>
      )}
    </section>
  );
};
