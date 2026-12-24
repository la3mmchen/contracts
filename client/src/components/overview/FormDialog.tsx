import { useState, type FormEvent, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { t } from '@/i18n';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

interface FormDialogProps {
  title: string;
  description: ReactNode;
  submitLabel: string;
  canSubmit?: boolean;
  busy?: boolean;
  /** Asks before closing. */
  dirty?: boolean;
  error?: string | null;
  /** Extra buttons on the left of the footer. */
  extra?: ReactNode;
  /** Uses the full height of a phone and more width on a desktop. */
  large?: boolean;
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}

/** Title and buttons stay in place, the content scrolls. */
export const FormDialog = ({
  title,
  description,
  submitLabel,
  canSubmit = true,
  busy,
  dirty,
  error,
  extra,
  large,
  onSubmit,
  onClose,
  children,
}: FormDialogProps) => {
  const [asking, setAsking] = useState(false);
  const requestClose = () => {
    if (busy) return;
    if (dirty && !asking) setAsking(true);
    else onClose();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (canSubmit && !busy) onSubmit();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && requestClose()}>
      <DialogContent
        className={cn('flex max-h-[90dvh] flex-col gap-0 p-0', large && 'h-dvh max-h-dvh max-w-2xl sm:h-auto sm:max-h-[90dvh]')}
      >
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="border-b px-4 py-3 pr-12 sm:px-6">
            <DialogTitle className="break-words leading-snug">{title}</DialogTitle>
            <DialogDescription className="mt-1">{description}</DialogDescription>
          </div>
          <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">{children}</div>
          {error && (
            <p role="alert" className="break-words border-t bg-destructive/10 px-4 py-2 text-sm sm:px-6">
              {error}
            </p>
          )}
          {/* The keys matter: without them, “Keep editing” turns into the submit button during the click and saves. */}
          {asking ? (
            <div key="ask" role="alert" className="flex flex-wrap items-center justify-end gap-2 border-t px-4 py-3 sm:px-6">
              <span className="mr-auto text-sm font-medium">{t.form.discardTitle}</span>
              <Button type="button" variant="outline" onClick={() => setAsking(false)}>
                {t.form.keepEditing}
              </Button>
              <Button type="button" variant="destructive" onClick={onClose}>
                {t.form.discard}
              </Button>
            </div>
          ) : (
            <div key="actions" className="flex flex-wrap items-center justify-end gap-2 border-t px-4 py-3 sm:px-6">
              {extra}
              <Button type="submit" disabled={busy || !canSubmit}>
                {busy && <Loader2 className="animate-spin" />}
                {submitLabel}
              </Button>
            </div>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
};
