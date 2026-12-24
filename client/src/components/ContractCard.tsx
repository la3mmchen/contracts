import { Link, useLocation } from 'react-router-dom';
import { Pin, User } from 'lucide-react';
import { t } from '@/i18n';
import { Contract } from '@/types/contract';
import { Chip } from '@/components/Chip';
import { getFrequencyDisplayName } from '@/config/frequencies';
import { isIncome } from '@/lib/cost';
import { formatRelativeTime } from '@/lib/utils';
import { ContractActionsMenu } from '@/components/contracts/ContractActionsMenu';
import { ContractAmount } from '@/components/contracts/ContractAmount';
import { CategoryChip, ContractFlags, type FilterHandler } from '@/components/contracts/ContractChips';
import { EndDate } from '@/components/contracts/EndDate';

/** Grid view of a contract. */
export const ContractCard = ({ contract, onFilter }: { contract: Contract; onFilter: FilterHandler }) => {
  const { search } = useLocation();
  const frequency = getFrequencyDisplayName(contract.frequency).toLowerCase();

  return (
    <li className="relative flex flex-col gap-3 rounded-lg border bg-card p-4 transition-colors hover:border-primary/50">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Link
            to={{ pathname: `/contract/${contract.id}`, search }}
            className="font-medium leading-snug after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {contract.pinned && <Pin className="mr-1.5 inline h-3.5 w-3.5 fill-current text-primary" aria-label={t.fields.pinned} />}
            {contract.name}
          </Link>
          {contract.company && (
            <button
              type="button"
              className="relative z-10 block max-w-full truncate text-left text-sm text-muted-foreground hover:text-foreground hover:underline"
              onClick={() => onFilter('company', contract.company.trim())}
              title={t.chips.byCompany}
            >
              {contract.company}
            </button>
          )}
        </div>
        <ContractActionsMenu contract={contract} />
      </div>

      <div>
        <ContractAmount contract={contract} className="text-xl font-semibold" />{' '}
        <span className="text-sm text-muted-foreground">
          {isIncome(contract) ? t.money.everyIncome(frequency) : frequency}
        </span>
        <EndDate contract={contract} className="block text-sm" />
      </div>

      {contract.notes && <p className="line-clamp-2 text-sm text-muted-foreground">{contract.notes}</p>}

      <div className="mt-auto flex flex-wrap items-center gap-1.5">
        <CategoryChip contract={contract} onFilter={onFilter} />
        {contract.familyMember && (
          <Chip onClick={() => onFilter('familyMember', contract.familyMember!.trim())} title={t.chips.byPerson}>
            <User />
            {contract.familyMember}
          </Chip>
        )}
        <ContractFlags contract={contract} onFilter={onFilter} />
      </div>
      <p className="text-xs text-muted-foreground">{t.list.updated(formatRelativeTime(contract.updatedAt))}</p>
    </li>
  );
};
