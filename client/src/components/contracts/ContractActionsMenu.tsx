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
import { t } from '@/i18n';
import { errorText } from '@/i18n/errors';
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
    toast({ title: t.actions.exported });
  } catch (error) {
    toast({
      title: t.actions.exportFailed,
      description: error instanceof Error ? errorText(error) : undefined,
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
          aria-label={t.actions.moreFor(contract.name)}
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {!detail && item(<Edit />, t.actions.edit, () => openEdit(contract))}
        {item(<Copy />, t.actions.copy, () => openCopy(contract))}
        {item(<Download />, t.actions.exportMarkdown, () => void exportMarkdown(contract))}
        <DropdownMenuSeparator />
        {!detail && item(<CheckCircle2 />, t.actions.checked, () => update({}))}
        {item(contract.pinned ? <PinOff /> : <Pin />, contract.pinned ? t.actions.unpin : t.actions.pin, () => update({ pinned: !contract.pinned }))}
        {item(<FileText />, contract.draft ? t.actions.removeDraft : t.actions.markDraft, () => update({ draft: !contract.draft }))}
        {item(<HelpCircle />, contract.needsMoreInfo ? t.actions.infoComplete : t.actions.needsInfo, () =>
          update({ needsMoreInfo: !contract.needsMoreInfo }),
        )}
        {item(<TrendingUp />, contract.optimizable ? t.actions.removeOptimize : t.actions.markOptimize, () =>
          update({ optimizable: !contract.optimizable }),
        )}
        {contract.status === 'expired' && item(<XCircle />, t.actions.closeContract, () => update({ status: 'closed' }))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => confirmDelete(contract, onDeleted)}
          className="gap-2 text-destructive focus:text-destructive max-md:py-2.5"
        >
          <Trash2 className="h-4 w-4" />
          {t.actions.delete}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
