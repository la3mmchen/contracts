import type { Suggestion } from '@/services/reviewService';
import { cn } from '@/lib/utils';

export const Confidence = ({ value, source }: { value: number; source: Suggestion['source'] }) => (
  <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
    <span className={cn('font-semibold tabular-nums', value >= 0.85 ? 'text-success' : 'text-warning')}>
      <span className="sr-only">Confidence </span>
      {Math.round(value * 100)}%
    </span>
    {source === 'ai' ? 'AI' : 'Rule'}
  </span>
);
