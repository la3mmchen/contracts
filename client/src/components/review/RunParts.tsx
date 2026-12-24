import { useState, type ReactNode } from 'react';
import { AlertCircle, AlertTriangle, Loader2, RotateCcw, Square } from 'lucide-react';
import { t } from '@/i18n';
import { errorText } from '@/i18n/errors';
import type { MatchFailure } from '@/services/matcherService';
import { formatDateTime } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { ShowMore } from './ShowMore';

// Building blocks for the status of a background run, used by the matcher and the contract finder.

interface NoticeProps {
  tone: 'danger' | 'warning';
  children: ReactNode;
  action?: ReactNode;
}

export const Notice = ({ tone, children, action }: NoticeProps) => (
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
    <div className="min-w-0 flex-1 basis-20 break-words">{children}</div>
    {action}
  </div>
);

export const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd>{children}</dd>
  </div>
);

interface RunProgressProps {
  label: string;
  run: { done: number; total: number };
  results: string;
  stop: { isPending: boolean; mutate: () => void };
}

export const RunProgress = ({ label, run, results, stop }: RunProgressProps) => (
  <div className="space-y-2 border-t px-4 py-3 text-sm first:border-t-0">
    <div className="flex items-center gap-3">
      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
      <p className="min-w-0 flex-1">
        <span className="font-medium">{label}:</span>{' '}
        {run.total > 0 ? t.common.progress(run.done, run.total) : t.runs.looking}
      </p>
      <Button variant="outline" size="sm" disabled={stop.isPending} onClick={() => stop.mutate()}>
        {stop.isPending ? <Loader2 className="animate-spin" /> : <Square />}
        {stop.isPending ? t.runs.stopping : t.runs.stop}
      </Button>
    </div>
    <Progress className="h-2" value={run.total > 0 ? (run.done / run.total) * 100 : 0} aria-label={t.runs.progress} />
    <p className="text-xs text-muted-foreground">{results}</p>
  </div>
);

const FAILURE_STEP = 20;

interface FailuresProps {
  failures: MatchFailure[];
  text: string;
  canRetry: boolean;
  onRetry: () => void;
  onSelect?: (documentId: number) => void;
}

export const Failures = ({ failures, text, canRetry, onRetry, onSelect }: FailuresProps) => {
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(FAILURE_STEP);
  if (failures.length === 0) return null;
  return (
    <>
      <Notice
        tone="warning"
        action={
          <>
            <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? t.runs.hide : t.runs.show}
            </Button>
            <Button variant="outline" size="sm" disabled={!canRetry} onClick={onRetry}>
              <RotateCcw />
              {t.runs.retryFailed}
            </Button>
          </>
        }
      >
        {text}
      </Notice>
      {open && (
        <div className="space-y-2 border-t px-4 py-3">
          <ul className="space-y-2 text-sm">
            {failures.slice(0, limit).map((f) => (
              <li key={f.documentId} className="break-words">
                {onSelect ? (
                  <button type="button" className="font-medium text-primary hover:underline" onClick={() => onSelect(f.documentId)}>
                    {t.common.document(f.documentId)}
                  </button>
                ) : (
                  <span className="font-medium">{t.common.document(f.documentId)}</span>
                )}
                : {errorText(f.message)}
                <span className="block text-xs text-muted-foreground">
                  {t.runs.attempts(f.attempts, formatDateTime(f.at))}
                </span>
              </li>
            ))}
          </ul>
          <ShowMore hidden={failures.length - limit} step={FAILURE_STEP} onClick={() => setLimit(limit + FAILURE_STEP)} />
        </div>
      )}
    </>
  );
};
