import { useMemo } from 'react';
import { useContracts } from '@/contexts/ContractsContext';
import { useFinderStatus, useOpenCandidates } from '@/hooks/useFinder';
import { useOverview } from '@/hooks/useOverview';
import { useSuggestions } from '@/hooks/useReview';
import { buildTasks, loadLater } from '@/lib/focus';
import { buildFolder, loadAcceptedDoubles } from '@/lib/folder';

/** null until everything is loaded, so that a round does not start with half of the questions. */
export const useFocusTasks = () => {
  const { contracts, loading } = useContracts();
  const overview = useOverview();
  const finder = useFinderStatus();
  const candidates = useOpenCandidates(finder.data);
  const { suggestions, isLoading } = useSuggestions();
  const isWaiting = loading || overview.isLoading || finder.isLoading || candidates.isLoading || isLoading;
  const tasks = useMemo(
    () =>
      isWaiting || !overview.data
        ? null
        : buildTasks(buildFolder(overview.data, contracts, candidates.data?.candidates ?? [], loadAcceptedDoubles()), suggestions, loadLater()),
    [isWaiting, overview.data, contracts, candidates.data, suggestions],
  );
  return { tasks, isWaiting, error: overview.error };
};
