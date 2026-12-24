import { Link, useLocation } from 'react-router-dom';
import { Pin, Users } from 'lucide-react';
import { Contract } from '@/types/contract';
import { getFrequencyDisplayName } from '@/config/frequencies';
import { isIncome } from '@/lib/cost';
import { ContractActionsMenu } from './ContractActionsMenu';
import { ContractAmount } from './ContractAmount';
import { CategoryChip, ContractFlags, type FilterHandler } from './ContractChips';
import { EndDate } from './EndDate';

export const ContractRow = ({ contract, onFilter }: { contract: Contract; onFilter: FilterHandler }) => {
  const { search } = useLocation();

  return (
    <li className="relative flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-accent/50 sm:px-4 lg:gap-4">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          {contract.pinned && <Pin className="h-3.5 w-3.5 shrink-0 fill-current text-primary" aria-label="Pinned" />}
          <Link
            to={{ pathname: `/contract/${contract.id}`, search }}
            className="font-medium max-sm:line-clamp-2 sm:truncate after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
          >
            {contract.name}
          </Link>
          {contract.paperlessCorrespondent && (
            <span title={`Paperless correspondent: ${contract.paperlessCorrespondent}`} className="relative z-10 shrink-0">
              <Users className="h-3.5 w-3.5 text-muted-foreground" aria-label={`Paperless correspondent: ${contract.paperlessCorrespondent}`} />
            </span>
          )}
        </div>
        <div className="truncate text-sm text-muted-foreground">{contract.company || 'No company'}</div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 lg:hidden">
          <EndDate contract={contract} className="text-xs md:hidden" />
          <ContractFlags contract={contract} onFilter={onFilter} />
        </div>
      </div>

      <div className="hidden shrink-0 items-center gap-1.5 lg:flex">
        <ContractFlags contract={contract} onFilter={onFilter} />
      </div>
      <div className="hidden w-28 shrink-0 items-center lg:flex">
        <CategoryChip contract={contract} onFilter={onFilter} />
      </div>
      <EndDate contract={contract} className="hidden w-36 shrink-0 text-sm md:block" />
      <div className="w-24 shrink-0 text-right">
        <ContractAmount contract={contract} className="block font-medium" />
        <div className="text-xs text-muted-foreground">
          {isIncome(contract) && 'Income, '}
          {isIncome(contract) ? getFrequencyDisplayName(contract.frequency).toLowerCase() : getFrequencyDisplayName(contract.frequency)}
        </div>
      </div>
      <ContractActionsMenu contract={contract} />
    </li>
  );
};
