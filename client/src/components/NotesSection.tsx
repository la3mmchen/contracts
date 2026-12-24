import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { t } from '@/i18n';
import { Contract } from '@/types/contract';
import { formatDateTime } from '@/lib/dates';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Panel } from '@/components/Panel';

interface NotesSectionProps {
  contract: Contract;
  onUpdate: (id: string, updates: Partial<Contract>) => Promise<void>;
}

const HISTORY_LIMIT = 5;

export const NotesSection = ({ contract, onUpdate }: NotesSectionProps) => {
  const [draft, setDraft] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const history = contract.notesHistory ?? [];

  const save = async () => {
    if (draft === null) return;
    const next = draft.trim();
    if (next === (contract.notes || '')) return setDraft(null);
    setIsSaving(true);
    try {
      await onUpdate(contract.id, { notes: next });
      setDraft(null);
    } catch {
      // The contract state already showed the error; the text stays in the field.
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Panel
      title={t.fields.notes}
      action={
        draft === null && (
          <Button variant="ghost" size="icon" aria-label={t.notes.edit} onClick={() => setDraft(contract.notes || '')}>
            <Pencil />
          </Button>
        )
      }
    >
      {draft !== null ? (
        <div className="space-y-2">
          <Textarea
            autoFocus
            aria-label={t.fields.notes}
            rows={5}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void save();
            }}
          />
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void save()} disabled={isSaving}>
              {isSaving ? t.notes.saving : t.common.save}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setDraft(null)} disabled={isSaving}>
              {t.common.cancel}
            </Button>
            {draft && (
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setDraft('')} disabled={isSaving}>
                {t.notes.clear}
              </Button>
            )}
          </div>
        </div>
      ) : contract.notes ? (
        <p className="whitespace-pre-wrap break-words text-sm">{contract.notes}</p>
      ) : (
        <p className="text-sm text-muted-foreground">{t.notes.none}</p>
      )}

      {history.length > 0 && (
        <details className="mt-3 border-t pt-3 text-sm">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">{t.notes.history(history.length)}</summary>
          <ol className="mt-2 space-y-3">
            {history
              .slice(-HISTORY_LIMIT)
              .reverse()
              .map((entry) => (
                <li key={entry.timestamp}>
                  <div className="text-xs text-muted-foreground">{formatDateTime(entry.timestamp, entry.timestamp)}</div>
                  <p className="whitespace-pre-wrap break-words">{entry.notes || <i>{t.notes.cleared}</i>}</p>
                </li>
              ))}
          </ol>
          {history.length > HISTORY_LIMIT && (
            <p className="mt-2 text-xs text-muted-foreground">
              {t.notes.latest(HISTORY_LIMIT, history.length)}
            </p>
          )}
        </details>
      )}
    </Panel>
  );
};
