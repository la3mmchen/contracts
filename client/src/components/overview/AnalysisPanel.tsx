import { AlertTriangle, Sparkles } from 'lucide-react';
import type { Analysis, AnalysisRun } from '@/services/overviewService';
import type { useAnalysisRuns } from '@/hooks/useOverview';
import { formatDateTime } from '@/lib/dates';
import { formatCost, plural } from '@/lib/matching';
import { Failures, Notice, RunProgress } from '@/components/review/RunParts';
import { Button } from '@/components/ui/button';
import { Disclosure } from './Parts';
import { FormDialog } from './FormDialog';

const describeEnd = (run: AnalysisRun) => {
  if (run.error) return 'failed';
  if (run.done < run.total) return 'stopped early';
  return run.total === 0 ? 'no new documents' : 'finished';
};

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
    <section aria-label="Analysis" className="overflow-hidden rounded-lg border bg-card">
      {isFirst && (
        <div className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
          <Sparkles className="h-4 w-4 shrink-0 text-primary" />
          <p className="min-w-0 flex-1 basis-56">
            <span className="font-medium">Your documents have not been read yet.</span> An analysis finds new prices, notice periods and
            cancellations, and suggests what each contract covers.
          </p>
          <Button size="sm" className="max-md:h-10" disabled={runs.start.isPending} onClick={onStart}>
            Analyse…
          </Button>
        </div>
      )}
      {error && (
        <Notice tone="danger">
          <span className="font-medium">The analysis has a problem.</span> {error}
        </Notice>
      )}
      {running && (
        <RunProgress
          label={running.scope === 'failed' ? 'Trying again' : 'Analysing'}
          run={running}
          results={[running.failed > 0 && `${running.failed} failed`, formatCost(running.costUsd)].filter(Boolean).join(', ')}
          stop={runs.stop}
        />
      )}
      {hasNew && (
        <div role="status" className="flex items-center gap-3 border-t px-4 py-2 text-sm first:border-t-0">
          <span className="flex-1">The analysis has new results.</span>
          <Button variant="outline" size="sm" className="max-md:h-10" disabled={loading} onClick={onLoad}>
            Load them
          </Button>
        </div>
      )}
      <Failures
        failures={failures}
        text={`${plural(failures.length, 'document')} could not be read.`}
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
    return <p className="text-sm text-muted-foreground">Documents are not analysed: the server has no Mistral key or no access to Paperless.</p>;
  }
  if (!lastRun) return null;
  return (
    <div className="flex flex-wrap items-start gap-x-4 text-sm text-muted-foreground">
      <Disclosure className="min-w-0 flex-1 basis-64" title={`Last analysis ${formatDateTime(lastRun.finishedAt ?? lastRun.startedAt)}: ${describeEnd(lastRun)}`}>
        <p>
          {lastRun.done.toLocaleString('en')} of {plural(lastRun.total, 'document')} read
          {lastRun.failed > 0 && `, ${lastRun.failed} failed`}, {formatCost(lastRun.costUsd)}. {plural(pending, 'document')} not read yet.
        </p>
        <p>
          Estimated cost so far: {formatCost(usage.costUsd)} ({model})
        </p>
      </Disclosure>
      <Button variant="outline" size="sm" className="max-md:h-10" disabled={!canStart} onClick={onStart}>
        Analyse…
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
    title="Analyse contracts and documents?"
    description={`${plural(analysis.pending, 'document')} not read yet. Only the newest ones of each active contract are read.`}
    submitLabel={gap ? 'Send to Mistral anyway' : 'Send to Mistral and analyse'}
    onSubmit={onStart}
    onClose={onClose}
    extra={
      <Button type="button" variant="outline" onClick={onClose}>
        Cancel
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
        <span className="font-medium">
          The text of these documents, and the names, companies and references of your contracts, are sent to Mistral ({analysis.model}). That costs
          money.
        </span>{' '}
        You can stop at any time.
      </p>
      {automatic && !analysis.lastRun && (
        <p>This server works automatically: after this first analysis, new documents are analysed by themselves, which also costs money.</p>
      )}
      <p className="text-muted-foreground">You get suggestions only. No contract changes until you accept one.</p>
    </div>
  </FormDialog>
);
