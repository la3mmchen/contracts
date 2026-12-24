import { AlertTriangle, Clock, FileText, TrendingUp } from 'lucide-react';
import { Contract, ContractFilters } from '@/types/contract';
import { Chip, StatusChip } from '@/components/Chip';
import { getCategoryDisplayName } from '@/config/categories';
import { getFreshness } from '@/lib/dates';
import { isValidCategory } from '@/lib/utils';

export type FilterHandler = <K extends keyof ContractFilters>(key: K, value: ContractFilters[K]) => void;

/** Everything about a contract that differs from "active and complete". */
export const ContractFlags = ({ contract, onFilter }: { contract: Contract; onFilter: FilterHandler }) => {
  const freshness = getFreshness(contract.updatedAt);
  return (
    <>
      {contract.status !== 'active' && <StatusChip status={contract.status} onClick={() => onFilter('status', contract.status)} />}
      {contract.draft && (
        <Chip tone="info" onClick={() => onFilter('draft', true)} title="Filter by drafts">
          <FileText />
          Draft
        </Chip>
      )}
      {contract.needsMoreInfo && (
        <Chip tone="warning" onClick={() => onFilter('needsMoreInfo', true)} title="Filter by missing information">
          <AlertTriangle />
          Needs info
        </Chip>
      )}
      {contract.optimizable && (
        <Chip onClick={() => onFilter('optimizable', true)} title="Filter by contracts to optimize">
          <TrendingUp />
          Optimize
        </Chip>
      )}
      {freshness !== 'fresh' && (
        <Chip title={freshness === 'stale' ? 'Not checked for more than 6 months' : 'Not checked for more than 3 months'}>
          <Clock />
          {freshness === 'stale' ? 'Stale' : 'Old'}
        </Chip>
      )}
    </>
  );
};

export const CategoryChip = ({ contract, onFilter }: { contract: Contract; onFilter: FilterHandler }) => {
  const valid = isValidCategory(contract.category);
  return (
    <Chip
      tone={valid ? 'neutral' : 'danger'}
      onClick={() => onFilter('category', contract.category)}
      title={valid ? 'Filter by category' : 'This category no longer exists'}
    >
      {getCategoryDisplayName(contract.category)}
    </Chip>
  );
};
