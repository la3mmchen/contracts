import type { ReactNode } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  Edit,
  FileText,
  HelpCircle,
  MoreHorizontal,
  Pin,
  PinOff,
  Trash2,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { Contract } from '@/types/contract';
import { useContracts } from '@/contexts/ContractsContext';
import { useContractDialogs } from '@/contexts/ContractDialogsContext';
import { toast } from '@/hooks/use-toast';
import { smartApi } from '@/services/smartApi';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const exportMarkdown = async (contract: Contract) => {
  try {
    await smartApi.exportContractToMarkdown(contract.id);
    toast({ title: 'Markdown file downloaded' });
  } catch (error) {
    toast({
      title: 'Markdown export failed',
      description: error instanceof Error ? error.message : undefined,
      variant: 'destructive',
    });
  }
};

interface ContractActionsMenuProps {
  contract: Contract;
  /** On the detail page Edit and Checked have their own buttons. */
  detail?: boolean;
  onDeleted?: () => void;
}

export const ContractActionsMenu = ({ contract, detail, onDeleted }: ContractActionsMenuProps) => {
  const { updateContract } = useContracts();
  const { openEdit, openCopy, confirmDelete } = useContractDialogs();

  // Failures already show a toast.
  const update = (patch: Partial<Contract>) => void updateContract(contract.id, patch).catch(() => undefined);
  const item = (icon: ReactNode, label: string, onSelect: () => void) => (
    <DropdownMenuItem onSelect={onSelect} className="gap-2 max-md:py-2.5 [&_svg]:h-4 [&_svg]:w-4">
      {icon}
      {label}
    </DropdownMenuItem>
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant={detail ? 'outline' : 'ghost'}
          size="icon"
          className={detail ? 'shrink-0 md:h-10 md:w-10' : 'relative z-10 shrink-0'}
          aria-label={`More actions for ${contract.name}`}
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {!detail && item(<Edit />, 'Edit', () => openEdit(contract))}
        {item(<Copy />, 'Copy', () => openCopy(contract))}
        {item(<Download />, 'Export as Markdown', () => void exportMarkdown(contract))}
        <DropdownMenuSeparator />
        {!detail && item(<CheckCircle2 />, 'Checked, nothing to do', () => update({}))}
        {item(contract.pinned ? <PinOff /> : <Pin />, contract.pinned ? 'Unpin' : 'Pin to top', () => update({ pinned: !contract.pinned }))}
        {item(<FileText />, contract.draft ? 'Remove draft status' : 'Mark as draft', () => update({ draft: !contract.draft }))}
        {item(<HelpCircle />, contract.needsMoreInfo ? 'Information complete' : 'Needs more information', () =>
          update({ needsMoreInfo: !contract.needsMoreInfo }),
        )}
        {item(<TrendingUp />, contract.optimizable ? 'Remove optimize mark' : 'Mark to optimize', () =>
          update({ optimizable: !contract.optimizable }),
        )}
        {contract.status === 'expired' && item(<XCircle />, 'Close contract', () => update({ status: 'closed' }))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => confirmDelete(contract, onDeleted)}
          className="gap-2 text-destructive focus:text-destructive max-md:py-2.5"
        >
          <Trash2 className="h-4 w-4" />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
