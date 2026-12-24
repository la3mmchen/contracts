import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Pencil, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface InlineEditProps {
  label: string;
  value: string;
  children: ReactNode;
  onSave: (value: string) => void;
  type?: 'text' | 'number';
  /** Return false to keep the old value. */
  isValid?: (value: string) => boolean;
}

/** Click to edit. Leaving the field saves, Escape restores the old value. */
export const InlineEdit = ({ label, value, children, onSave, type = 'text', isValid }: InlineEditProps) => {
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
        aria-label={`Edit ${label}`}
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
        type={type}
        step={type === 'number' ? '0.01' : undefined}
        min={type === 'number' ? '0' : undefined}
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
      <Button size="icon" variant="ghost" aria-label="Save" onMouseDown={keepFocus} onClick={commit}>
        <Check />
      </Button>
      <Button size="icon" variant="ghost" aria-label="Cancel" onMouseDown={keepFocus} onClick={() => setDraft(null)}>
        <X />
      </Button>
    </span>
  );
};
