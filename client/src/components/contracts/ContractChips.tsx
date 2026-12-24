import { AlertTriangle, Clock, FileText, TrendingUp } from 'lucide-react';
import { t } from '@/i18n';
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
        <Chip tone="info" onClick={() => onFilter('draft', true)} title={t.chips.byDrafts}>
          <FileText />
          {t.fields.draft}
        </Chip>
      )}
      {contract.needsMoreInfo && (
        <Chip tone="warning" onClick={() => onFilter('needsMoreInfo', true)} title={t.chips.byMissingInfo}>
          <AlertTriangle />
          {t.chips.needsInfo}
        </Chip>
      )}
      {contract.optimizable && (
        <Chip onClick={() => onFilter('optimizable', true)} title={t.chips.byOptimize}>
          <TrendingUp />
          {t.chips.optimize}
        </Chip>
      )}
      {freshness !== 'fresh' && (
        <Chip title={freshness === 'stale' ? t.chips.staleHint : t.chips.oldHint}>
          <Clock />
          {freshness === 'stale' ? t.chips.stale : t.chips.old}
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
      title={valid ? t.chips.byCategory : t.chips.goneCategory}
    >
      {getCategoryDisplayName(contract.category)}
    </Chip>
  );
};
