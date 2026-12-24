import { useMemo } from 'react';
import { t } from '@/i18n';
import type { Contract } from '@/types/contract';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface ContractSelectProps {
  id: string;
  contracts: Contract[];
  value: string;
  onChange: (contractId: string) => void;
  disabled?: boolean;
}

export const ContractSelect = ({ id, contracts, value, onChange, disabled }: ContractSelectProps) => {
  const sorted = useMemo(() => [...contracts].sort((a, b) => a.name.localeCompare(b.name)), [contracts]);
  return (
    <Select value={contracts.some((c) => c.id === value) ? value : ''} onValueChange={(next) => next && onChange(next)} disabled={disabled}>
      <SelectTrigger id={id} className="h-9 max-md:h-10">
        <SelectValue placeholder={t.suggestion.choose} />
      </SelectTrigger>
      <SelectContent>
        {sorted.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            {c.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};
