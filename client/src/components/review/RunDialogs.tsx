import { useState, type FormEvent } from 'react';
import { t } from '@/i18n';
import type { Contract } from '@/types/contract';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ContractSelect } from './ContractSelect';

interface ConfirmRunDialogProps {
  scope: 'backlog' | 'outdated';
  model: string;
  onConfirm: () => void;
  onClose: () => void;
}

export const ConfirmRunDialog = ({ scope, model, onConfirm, onClose }: ConfirmRunDialogProps) => (
  <AlertDialog open onOpenChange={(open) => !open && onClose()}>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{scope === 'backlog' ? t.runDialogs.backlogTitle : t.runDialogs.outdatedTitle}</AlertDialogTitle>
        <AlertDialogDescription asChild>
          <div className="space-y-2 text-left">
            <p>{scope === 'backlog' ? t.runDialogs.backlogText : t.runDialogs.outdatedText}</p>
            <p className="font-medium text-foreground">{t.runDialogs.costs}</p>
            <p>{t.runDialogs.estimate(model)}</p>
          </div>
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
        <AlertDialogAction onClick={onConfirm}>{t.runDialogs.start}</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
);

interface ReprocessContractDialogProps {
  contracts: Contract[];
  initialId?: string;
  onConfirm: (contractId: string) => void;
  onClose: () => void;
}

export const ReprocessContractDialog = ({ contracts, initialId = '', onConfirm, onClose }: ReprocessContractDialogProps) => {
  const [contractId, setContractId] = useState(initialId);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.runDialogs.contractTitle}</DialogTitle>
          <DialogDescription>{t.runDialogs.contractText}</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="reprocess-contract">{t.common.contract}</Label>
          <ContractSelect id="reprocess-contract" contracts={contracts} value={contractId} onChange={setContractId} />
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button disabled={!contractId} onClick={() => onConfirm(contractId)}>
            {t.runDialogs.start}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export const FindDocumentDialog = ({ onFind, onClose }: { onFind: (documentId: number) => void; onClose: () => void }) => {
  const [value, setValue] = useState('');
  const documentId = /^[1-9]\d{0,14}$/.test(value.trim()) ? Number(value) : null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (documentId) onFind(documentId);
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t.runDialogs.findTitle}</DialogTitle>
            <DialogDescription>{t.runDialogs.findText}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="find-document">{t.runDialogs.findLabel}</Label>
            <Input id="find-document" inputMode="numeric" value={value} onChange={(event) => setValue(event.target.value)} />
            <p className="text-xs text-muted-foreground">{t.runDialogs.findHint}</p>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={!documentId}>
              {t.runDialogs.showHistory}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
