import { useState, type FormEvent } from 'react';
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

const LARGE_RUNS = {
  backlog: {
    title: 'Match the whole backlog?',
    what: 'This processes every document in Paperless that has no result and no link yet.',
  },
  outdated: {
    title: 'Reprocess outdated results?',
    what: 'This processes documents again if their result came from another model or an older matcher. Open suggestions are replaced; confirmed links stay.',
  },
};

interface ConfirmRunDialogProps {
  scope: keyof typeof LARGE_RUNS;
  model: string;
  onConfirm: () => void;
  onClose: () => void;
}

export const ConfirmRunDialog = ({ scope, model, onConfirm, onClose }: ConfirmRunDialogProps) => (
  <AlertDialog open onOpenChange={(open) => !open && onClose()}>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{LARGE_RUNS[scope].title}</AlertDialogTitle>
        <AlertDialogDescription asChild>
          <div className="space-y-2 text-left">
            <p>{LARGE_RUNS[scope].what}</p>
            <p className="font-medium text-foreground">The text of these documents is sent to Mistral, and that costs money.</p>
            <p>
              Rough estimate: $3 for 3,200 documents with the small model. This server uses {model}. You can stop the run at any time.
            </p>
          </div>
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <AlertDialogAction onClick={onConfirm}>Send to Mistral and start</AlertDialogAction>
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
          <DialogTitle>Reprocess a contract</DialogTitle>
          <DialogDescription>
            Matches all documents again that are suggested for or linked to this contract. Their text is sent to Mistral, and that costs a little
            money. Open suggestions are replaced; confirmed links stay.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="reprocess-contract">Contract</Label>
          <ContractSelect id="reprocess-contract" contracts={contracts} value={contractId} onChange={setContractId} />
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!contractId} onClick={() => onConfirm(contractId)}>
            Send to Mistral and start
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
            <DialogTitle>Find a document</DialogTitle>
            <DialogDescription>Shows what the matcher did with it. From there you can process it again.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="find-document">Paperless document number</Label>
            <Input id="find-document" inputMode="numeric" value={value} onChange={(event) => setValue(event.target.value)} />
            <p className="text-xs text-muted-foreground">The number in the address of the document page in Paperless.</p>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!documentId}>
              Show history
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
