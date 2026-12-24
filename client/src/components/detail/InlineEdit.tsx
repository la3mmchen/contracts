import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Pencil, X } from 'lucide-react';
import { t } from '@/i18n';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface InlineEditProps {
  label: string;
  /** What the button that starts editing says to screen readers. */
  editLabel: string;
  value: string;
  children: ReactNode;
  onSave: (value: string) => void;
  inputMode?: 'decimal';
  /** Return false to keep the old value. */
  isValid?: (value: string) => boolean;
}

/** Click to edit. Leaving the field saves, Escape restores the old value. */
export const InlineEdit = ({ label, editLabel, value, children, onSave, inputMode, isValid }: InlineEditProps) => {
  const [draft, setDraft] = useState<string | null>(null);
  const editing = draft !== null;

  const commit = () => {
    if (draft === null) return;
    const next = draft.trim();
    setDraft(null);
    if (next !== value && (!isValid || isValid(next))) onSave(next);
  };

  // Leaving the page removes the field without a blur event, so save then too.
  const commitRef = useRef(commit);
  commitRef.current = commit;
  useEffect(() => () => commitRef.current(), []);

  useEffect(() => {
    if (!editing) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [editing]);

  if (draft === null) {
    return (
      <button
        type="button"
        onClick={() => setDraft(value)}
        aria-label={editLabel}
        className="group/edit -mx-1.5 inline-flex max-w-full items-center gap-2 rounded px-1.5 text-left hover:bg-accent"
      >
        <span className="min-w-0 break-words">{children}</span>
        <Pencil className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover/edit:opacity-100 group-focus-visible/edit:opacity-100" />
      </button>
    );
  }

  // Keep focus in the field, so these buttons act before the blur handler does.
  const keepFocus = (event: React.MouseEvent) => event.preventDefault();
  return (
    <span className="flex max-w-md items-center gap-1">
      <Input
        autoFocus
        aria-label={label}
        inputMode={inputMode}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') {
            e.preventDefault();
            setDraft(null);
          }
        }}
      />
      <Button size="icon" variant="ghost" aria-label={t.common.save} onMouseDown={keepFocus} onClick={commit}>
        <Check />
      </Button>
      <Button size="icon" variant="ghost" aria-label={t.common.cancel} onMouseDown={keepFocus} onClick={() => setDraft(null)}>
        <X />
      </Button>
    </span>
  );
};
