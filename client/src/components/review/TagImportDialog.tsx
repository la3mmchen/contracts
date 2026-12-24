import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { useTagImport } from '@/hooks/useMatcher';
import { toast } from '@/hooks/use-toast';
import { plural } from '@/lib/matching';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/** Step 1 shows what would be linked, step 2 asks again before anything is changed. */
export const TagImportDialog = ({ onClose, onImported }: { onClose: () => void; onImported: () => void }) => {
  const { preview, run } = useTagImport();
  const [confirming, setConfirming] = useState(false);
  const { mutate: loadPreview } = preview;
  useEffect(() => loadPreview(), [loadPreview]);

  const found = preview.data;
  const total = found ? `${plural(found.links, 'link')} on ${plural(found.contracts.length, 'contract')}` : '';
  const error = run.error ?? preview.error;

  const importNow = () =>
    run.mutate(undefined, {
      onSuccess: (result) => {
        toast({ title: 'Tags imported', description: `${plural(result.links, 'link')} added.` });
        onImported();
        onClose();
      },
    });

  return (
    <Dialog open onOpenChange={(open) => !open && !run.isPending && onClose()}>
      <DialogContent className="flex max-h-[85dvh] flex-col">
        <DialogHeader>
          <DialogTitle>{confirming ? `Add ${total}?` : 'Import contract tags'}</DialogTitle>
          <DialogDescription>
            {confirming
              ? 'There is no undo for the whole import. Wrong links have to be removed one by one on the contract page.'
              : 'Turns the contract tags in Paperless into links. This is a preview, nothing has been changed yet.'}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto text-sm">
          {preview.isPending && (
            <p className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Reading tags from Paperless…
            </p>
          )}
          {error && (
            <p role="alert" className="break-words text-destructive">
              {run.error ? 'The import failed, some links may have been added' : 'The preview could not be loaded'}: {error.message}
            </p>
          )}
          {found && found.links === 0 && <p>Nothing to import. Every tagged document is already linked.</p>}
          {found && found.links > 0 && (
            <>
              <p className="flex items-start gap-2 rounded-md bg-warning/10 px-3 py-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                <span>
                  All of these become confirmed links, as if you had set them yourself. That includes tags that another tool set automatically,
                  even if they are wrong.
                </span>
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
                        <span className="shrink-0 tabular-nums">{plural(c.newLinks, 'link')}</span>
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
            {confirming ? 'Back' : found?.links ? 'Cancel' : 'Close'}
          </Button>
          {preview.error && !preview.isPending && <Button onClick={() => loadPreview()}>Retry</Button>}
          {found && found.links > 0 && (
            <Button disabled={run.isPending} onClick={confirming ? importNow : () => setConfirming(true)}>
              {run.isPending && <Loader2 className="animate-spin" />}
              {confirming ? `Add ${plural(found.links, 'link')}` : 'Continue…'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
