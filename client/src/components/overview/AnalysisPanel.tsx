import { AlertTriangle, Sparkles } from 'lucide-react';
import { t } from '@/i18n';
import { errorText } from '@/i18n/errors';
import type { Analysis } from '@/services/overviewService';
import type { useAnalysisRuns } from '@/hooks/useOverview';
import { formatDateTime } from '@/lib/dates';
import { formatCost, getRunEnd } from '@/lib/matching';
import { Failures, Notice, RunProgress } from '@/components/review/RunParts';
import { Button } from '@/components/ui/button';
import { Disclosure } from './Parts';
import { FormDialog } from './FormDialog';

interface AnalysisPanelProps {
  analysis: Analysis;
  runs: ReturnType<typeof useAnalysisRuns>;
  hasNew: boolean;
  loading: boolean;
  onLoad: () => void;
  onStart: () => void;
}

/** Only what needs a look or a decision. Empty most of the time. */
export const AnalysisPanel = ({ analysis, runs, hasNew, loading, onLoad, onStart }: AnalysisPanelProps) => {
  const { running, lastRun, failures, configured, error } = analysis;
  const isFirst = configured && !lastRun && !running;
  if (!running && !error && !hasNew && failures.length === 0 && !isFirst) return null;
  return (
    <section aria-label={t.analysis.title} className="overflow-hidden rounded-lg border bg-card">
      {isFirst && (
        <div className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
          <Sparkles className="h-4 w-4 shrink-0 text-primary" />
          <p className="min-w-0 flex-1 basis-56">
            <span className="font-medium">{t.analysis.first}</span> {t.analysis.firstText}
          </p>
          <Button size="sm" className="max-md:h-10" disabled={runs.start.isPending} onClick={onStart}>
            {t.analysis.analyse}
          </Button>
        </div>
      )}
      {error && (
        <Notice tone="danger">
          <span className="font-medium">{t.analysis.problem}</span> {errorText(error)}
        </Notice>
      )}
      {running && (
        <RunProgress
          label={running.scope === 'failed' ? t.runs.tryingAgain : t.analysis.analysing}
          run={running}
          results={[running.failed > 0 && t.runs.failed(running.failed), formatCost(running.costUsd)].filter(Boolean).join(', ')}
          stop={runs.stop}
        />
      )}
      {hasNew && (
        <div role="status" className="flex items-center gap-3 border-t px-4 py-2 text-sm first:border-t-0">
          <span className="flex-1">{t.analysis.hasNew}</span>
          <Button variant="outline" size="sm" className="max-md:h-10" disabled={loading} onClick={onLoad}>
            {t.common.loadThem}
          </Button>
        </div>
      )}
      <Failures
        failures={failures}
        text={t.analysis.notRead(failures.length)}
        canRetry={configured && !running && !runs.start.isPending}
        onRetry={() => runs.start.mutate('failed')}
      />
    </section>
  );
};

/** The quiet line at the end of the page. */
export const AnalysisFooter = ({ analysis, canStart, onStart }: { analysis: Analysis; canStart: boolean; onStart: () => void }) => {
  const { lastRun, configured, usage, model, pending } = analysis;
  if (!configured) {
    return <p className="text-sm text-muted-foreground">{t.analysis.off}</p>;
  }
  if (!lastRun) return null;
  return (
    <div className="flex flex-wrap items-start gap-x-4 text-sm text-muted-foreground">
      <Disclosure className="min-w-0 flex-1 basis-64" title={t.analysis.last(formatDateTime(lastRun.finishedAt ?? lastRun.startedAt), getRunEnd(lastRun))}>
        <p>
          {t.analysis.read(lastRun.done, lastRun.total, lastRun.failed, formatCost(lastRun.costUsd))} {t.analysis.pending(pending)}
        </p>
        <p>{t.analysis.cost(formatCost(usage.costUsd), model)}</p>
      </Disclosure>
      <Button variant="outline" size="sm" className="max-md:h-10" disabled={!canStart} onClick={onStart}>
        {t.analysis.analyse}
      </Button>
    </div>
  );
};

interface AnalyseDialogProps {
  analysis: Analysis;
  /** Why a run makes little sense right now. */
  gap: string | null;
  /** The server matches new documents by itself. */
  automatic: boolean;
  onStart: () => void;
  onClose: () => void;
}

export const AnalyseDialog = ({ analysis, gap, automatic, onStart, onClose }: AnalyseDialogProps) => (
  <FormDialog
    title={t.analysis.dialogTitle}
    description={t.analysis.dialogText(analysis.pending)}
    submitLabel={gap ? t.analysis.startAnyway : t.analysis.start}
    onSubmit={onStart}
    onClose={onClose}
    extra={
      <Button type="button" variant="outline" onClick={onClose}>
        {t.common.cancel}
      </Button>
    }
  >
    <div className="space-y-3 text-sm">
      {gap && (
        <p role="alert" className="flex items-start gap-2 rounded-md bg-warning/10 px-3 py-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <span>{gap}</span>
        </p>
      )}
      <p>
        <span className="font-medium">{t.analysis.costs(analysis.model)}</span> {t.analysis.canStop}
      </p>
      {automatic && !analysis.lastRun && (
        <p>{t.analysis.automatic}</p>
      )}
      <p className="text-muted-foreground">{t.analysis.onlySuggestions}</p>
    </div>
  </FormDialog>
);
