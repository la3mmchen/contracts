import { useEffect, useState, type ReactNode } from 'react';
import type { Contract } from '@/types/contract';
import type { Suggestion } from '@/services/reviewService';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { shouldIgnoreShortcut } from '@/lib/keyboard';
import { documentTitle } from '@/lib/matching';
import { cn } from '@/lib/utils';
import { Evidence } from './Evidence';
import { ShowMore } from './ShowMore';

const STEP_WIDE = 50;
const STEP_NARROW = 10;

interface SuggestionListProps {
  suggestions: Suggestion[];
  contracts: Contract[];
  renderCard: (suggestion: Suggestion, shortcuts: boolean) => ReactNode;
}

/** Suggestions that are decided one by one: list and details side by side, or cards on a phone. */
export const SuggestionList = ({ suggestions, contracts, renderCard }: SuggestionListProps) => {
  const isWide = useMediaQuery('(min-width: 1024px)');
  const step = isWide ? STEP_WIDE : STEP_NARROW;
  const [limit, setLimit] = useState(step);

  // Remember the position too, so handling one item moves on to the next.
  const [selection, setSelection] = useState<{ id?: string; index: number }>({ index: 0 });
  const found = suggestions.findIndex((s) => s.id === selection.id);
  const index = found >= 0 ? found : Math.max(0, Math.min(selection.index, suggestions.length - 1));
  const selected: Suggestion | undefined = suggestions[index];
  // Keep id and position together, also when entries above were handled elsewhere.
  if (selected && (selection.id !== selected.id || selection.index !== index)) setSelection({ id: selected.id, index });

  useEffect(() => {
    if (!isWide) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (shouldIgnoreShortcut(event)) return;
      const move = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 }[event.key];
      const next = move ? suggestions[index + move] : undefined;
      if (!next) return;
      event.preventDefault();
      setSelection({ id: next.id, index: index + move! });
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isWide, suggestions, index]);

  const describe = (s: Suggestion) => {
    if (s.kind === 'new-contract') return 'New contract';
    if (s.kind === 'unrelated') return 'Not a contract document';
    return contracts.find((c) => c.id === s.contractId)?.name ?? 'Unknown contract';
  };

  const visible = suggestions.slice(0, isWide ? Math.max(limit, index + 1) : limit);
  const more = <ShowMore hidden={suggestions.length - visible.length} step={step} onClick={() => setLimit(visible.length + step)} />;

  if (!selected) return null;
  if (!isWide) {
    return (
      <div className="space-y-4">
        {visible.map((s) => renderCard(s, false))}
        {more}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-[18rem_minmax(0,1fr)] items-start gap-5">
      <div className="space-y-3">
        <ul className="divide-y overflow-hidden rounded-lg border bg-card">
          {visible.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                aria-current={s.id === selected.id ? 'true' : undefined}
                onClick={() => setSelection({ id: s.id, index: i })}
                className={cn('w-full space-y-1 px-4 py-3 text-left hover:bg-accent/60', s.id === selected.id && 'bg-primary/10 hover:bg-primary/10')}
              >
                <span className="line-clamp-2 text-sm font-medium">{documentTitle(s)}</span>
                <span className="block truncate text-xs text-muted-foreground">{describe(s)}</span>
                <Evidence suggestion={s} />
              </button>
            </li>
          ))}
        </ul>
        {more}
      </div>
      <div className="sticky top-5">{renderCard(selected, true)}</div>
    </div>
  );
};
