import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { t } from '@/i18n';
import { errorText } from '@/i18n/errors';
import { useTagImport } from '@/hooks/useMatcher';
import { toast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/** Step 1 shows what would be linked, step 2 asks again before anything is changed. */
export const TagImportDialog = ({ onClose, onImported }: { onClose: () => void; onImported: () => void }) => {
  const { preview, run } = useTagImport();
  const [confirming, setConfirming] = useState(false);
  const { mutate: loadPreview } = preview;
  useEffect(() => loadPreview(), [loadPreview]);

  const found = preview.data;
  const total = found ? t.tagImport.total(found.links, found.contracts.length) : '';
  const error = run.error ?? preview.error;

  const importNow = () =>
    run.mutate(undefined, {
      onSuccess: (result) => {
        toast({ title: t.tagImport.done, description: t.tagImport.doneText(result.links) });
        onImported();
        onClose();
      },
    });

  return (
    <Dialog open onOpenChange={(open) => !open && !run.isPending && onClose()}>
      <DialogContent className="flex max-h-[85dvh] flex-col">
        <DialogHeader>
          <DialogTitle>{confirming ? t.tagImport.confirmTitle(total) : t.tagImport.title}</DialogTitle>
          <DialogDescription>
            {confirming ? t.tagImport.confirmText : t.tagImport.text}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto text-sm">
          {preview.isPending && (
            <p className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t.tagImport.reading}
            </p>
          )}
          {error && (
            <p role="alert" className="break-words text-destructive">
              {run.error ? t.tagImport.failed(errorText(error)) : t.tagImport.previewFailed(errorText(error))}
            </p>
          )}
          {found && found.links === 0 && <p>{t.tagImport.nothing}</p>}
          {found && found.links > 0 && (
            <>
              <p className="flex items-start gap-2 rounded-md bg-warning/10 px-3 py-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                <span>{t.tagImport.warning}</span>
              </p>
              {!confirming && (
                <>
                  <p className="font-medium">{total}</p>
                  <ul className="divide-y rounded-md border">
                    {found.contracts.map((c) => (
                      <li key={c.contractId} className="flex items-start justify-between gap-3 px-3 py-2">
                        <span className="min-w-0 break-words">
                          {c.name}
                          <span className="block font-mono text-xs text-muted-foreground">{c.tag}</span>
                        </span>
                        <span className="shrink-0 tabular-nums">{t.tagImport.links(c.newLinks)}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" disabled={run.isPending} onClick={confirming ? () => setConfirming(false) : onClose}>
            {confirming ? t.common.back : found?.links ? t.common.cancel : t.common.close}
          </Button>
          {preview.error && !preview.isPending && <Button onClick={() => loadPreview()}>{t.common.retry}</Button>}
          {found && found.links > 0 && (
            <Button disabled={run.isPending} onClick={confirming ? importNow : () => setConfirming(true)}>
              {run.isPending && <Loader2 className="animate-spin" />}
              {confirming ? t.tagImport.add(found.links) : t.tagImport.continue}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
