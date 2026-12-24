import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ContractFilters } from '@/types/contract';
import { clearedFilters, parseFilters, serializeFilters } from '@/lib/contractFilters';

export const useContractFilters = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => parseFilters(searchParams), [searchParams]);

  const updateFilters = useCallback(
    (patch: Partial<ContractFilters>) =>
      setSearchParams((prev) => serializeFilters({ ...parseFilters(prev), ...patch }), { replace: true }),
    [setSearchParams],
  );

  /** Sets a filter, or removes it when it already has that value. */
  const toggleFilter = useCallback(
    <K extends keyof ContractFilters>(key: K, value: ContractFilters[K]) =>
      setSearchParams(
        (prev) => {
          const current = parseFilters(prev);
          const same = JSON.stringify(current[key]) === JSON.stringify(value);
          return serializeFilters({ ...current, [key]: same ? undefined : value });
        },
        { replace: true },
      ),
    [setSearchParams],
  );

  const clearFilters = useCallback(
    () => setSearchParams((prev) => serializeFilters(clearedFilters(parseFilters(prev))), { replace: true }),
    [setSearchParams],
  );

  return { filters, updateFilters, toggleFilter, clearFilters };
};
