import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Contract } from '@/types/contract';
import { useContracts } from '@/contexts/ContractsContext';
import { ContractForm } from '@/components/ContractForm';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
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

type FormMode = 'add' | 'edit' | 'copy';

interface FormRequest {
  mode: FormMode;
  initial?: Partial<Contract>;
  onCreated?: (contract: Contract) => void;
}

interface ContractDialogsValue {
  /** Opens an empty form, or one filled with suggested values. */
  openAdd: (initial?: Partial<Contract>, onCreated?: (contract: Contract) => void) => void;
  openEdit: (contract: Contract) => void;
  openCopy: (contract: Contract) => void;
  confirmDelete: (contract: Contract, onDeleted?: () => void) => void;
}

const ContractDialogsContext = createContext<ContractDialogsValue | null>(null);

const TITLES: Record<FormMode, string> = { add: 'Add contract', edit: 'Edit contract', copy: 'Copy contract' };

const toCopy = (contract: Contract): Partial<Contract> => ({
  ...contract,
  id: undefined,
  documents: undefined,
  terms: undefined, // The term belongs to the old contract
  contractId: `${contract.contractId}-copy`,
  name: `${contract.name} (Copy)`,
  reference: contract.reference ? `${contract.reference}-copy` : undefined,
  startDate: new Date().toISOString().split('T')[0],
  status: 'active',
  pinned: false,
  draft: false,
  needsMoreInfo: false,
});

export const ContractDialogsProvider = ({ children }: { children: ReactNode }) => {
  const { contracts, addContract, updateContract, deleteContract } = useContracts();
  const [form, setForm] = useState<FormRequest | null>(null);
  const [askDiscard, setAskDiscard] = useState(false);
  const [toDelete, setToDelete] = useState<{ contract: Contract; onDeleted?: () => void } | null>(null);
  const dirty = useRef(false);

  const open = useCallback((request: FormRequest) => {
    dirty.current = false;
    setForm(request);
  }, []);

  const value = useMemo<ContractDialogsValue>(
    () => ({
      openAdd: (initial, onCreated) => open({ mode: 'add', initial, onCreated }),
      openEdit: (contract) => open({ mode: 'edit', initial: contract }),
      openCopy: (contract) => open({ mode: 'copy', initial: toCopy(contract) }),
      confirmDelete: (contract, onDeleted) => setToDelete({ contract, onDeleted }),
    }),
    [open],
  );

  const requestClose = () => (dirty.current ? setAskDiscard(true) : setForm(null));

  const handleSubmit = async (data: Omit<Contract, 'id' | 'createdAt' | 'updatedAt'>) => {
    if (!form) return;
    try {
      if (form.mode === 'edit' && form.initial?.id) {
        await updateContract(form.initial.id, data);
        setForm(null);
      } else {
        // Not in the form, but known for a copy or a gap on the overview.
        const { needs, coveredPersons } = form.initial ?? {};
        const result = await addContract({ ...data, ...(needs && { needs }), ...(coveredPersons && { coveredPersons }) });
        if (!result.created) return;
        setForm(null);
        form.onCreated?.(result.contract);
      }
    } catch {
      // The contract state already showed the error; the form stays open.
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    try {
      await deleteContract(toDelete.contract.id);
      toDelete.onDeleted?.();
    } catch {
      // The contract state already showed the error.
    }
  };

  return (
    <ContractDialogsContext.Provider value={value}>
      {children}

      <Dialog open={!!form} onOpenChange={(next) => !next && requestClose()}>
        <DialogContent className="flex h-dvh max-h-dvh w-full max-w-3xl flex-col gap-0 p-0 sm:h-auto sm:max-h-[90vh]">
          <div className="border-b px-4 py-3 pr-12 sm:px-6">
            <DialogTitle>{form && TITLES[form.mode]}</DialogTitle>
            <DialogDescription className="sr-only">Contract fields</DialogDescription>
          </div>
          {form && (
            <ContractForm
              initial={form.initial}
              submitLabel={form.mode === 'edit' ? 'Save changes' : form.mode === 'copy' ? 'Create copy' : undefined}
              existingContracts={contracts}
              onSubmit={handleSubmit}
              onCancel={requestClose}
              onDirtyChange={(next) => {
                dirty.current = next;
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={askDiscard} onOpenChange={setAskDiscard}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard your changes?</AlertDialogTitle>
            <AlertDialogDescription>What you entered in this form has not been saved.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => setForm(null)}
            >
              Discard changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!toDelete} onOpenChange={(next) => !next && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{toDelete?.contract.name}”?</AlertDialogTitle>
            <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
            >
              Delete contract
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ContractDialogsContext.Provider>
  );
};

export const useContractDialogs = (): ContractDialogsValue => {
  const context = useContext(ContractDialogsContext);
  if (!context) throw new Error('useContractDialogs must be used within ContractDialogsProvider');
  return context;
};
