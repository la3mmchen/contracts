import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from '@/i18n';
import { errorText } from '@/i18n/errors';
import { retryUnlessAnswered } from '@/hooks/useMatcher';
import { toast } from '@/hooks/use-toast';
import { useContracts } from '@/contexts/ContractsContext';
import {
  finderService,
  type Candidate,
  type CandidateStatus,
  type FinderStatus,
  type NewContractInput,
} from '@/services/finderService';

const STATUS_KEY = ['finder', 'status'];
const OPEN_KEY = ['finder', 'candidates', 'open'];

/** Changes with every document that points to a contract, so an older list is known to be out of date. */
const resultMarker = (status?: FinderStatus | null): string | null => {
  const run = status?.running ?? status?.lastRun;
  return run && run.found > 0 ? `${run.startedAt}/${run.found}` : null;
};

export const useFinderStatus = () =>
  useQuery({
    queryKey: STATUS_KEY,
    queryFn: () => finderService.getStatus(),
    refetchInterval: (query) => (query.state.data?.running ? 2000 : 60 * 1000),
    retry: retryUnlessAnswered,
  });

/** The open entries. During a run the list stays as it is until the user loads the new results. */
export const useOpenCandidates = (status?: FinderStatus | null) => {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: OPEN_KEY,
    queryFn: async (): Promise<{ candidates: Candidate[]; marker: string | null }> => {
      // Read the status first, so results that arrive in between count as new.
      const current = await finderService.getStatus().catch(() => null);
      if (current) queryClient.setQueryData(STATUS_KEY, current);
      return { candidates: await finderService.getCandidates('open'), marker: resultMarker(current) };
    },
    enabled: !!status,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: retryUnlessAnswered,
  });
  const marker = resultMarker(status);
  return { ...query, hasNew: !!query.data && !query.isFetching && marker !== null && marker !== query.data.marker };
};

export const useDecidedCandidates = (status: 'dismissed' | 'ended') =>
  useQuery({
    queryKey: ['finder', 'candidates', status],
    queryFn: () => finderService.getCandidates(status),
    retry: retryUnlessAnswered,
  });

export const useFinderRuns = () => {
  const queryClient = useQueryClient();
  const onSettled = () => queryClient.invalidateQueries({ queryKey: STATUS_KEY });
  const onError = (title: string) => (error: Error) => toast({ title, description: errorText(error), variant: 'destructive' });
  const start = useMutation({ mutationFn: finderService.startRun, onSettled, onError: onError(t.finder.searchNotStarted) });
  const stop = useMutation({ mutationFn: () => finderService.stopRun(), onSettled, onError: onError(t.finder.searchNotStopped) });
  return { start, stop };
};

/** Errors of create and link are shown by the dialog that is open; both may be half done, so everything is reloaded. */
export const useCandidateActions = () => {
  const queryClient = useQueryClient();
  const { refresh } = useContracts();
  const reload = () => queryClient.invalidateQueries({ queryKey: ['finder'] });
  const reloadAll = () => {
    void refresh();
    // The matcher closes its own suggestions for these documents.
    void queryClient.invalidateQueries({ queryKey: ['review'] });
    return reload();
  };
  const create = useMutation({
    mutationFn: ({ id, input }: { id: string; input: NewContractInput }) => finderService.createContract(id, input),
    onSettled: reloadAll,
  });
  const link = useMutation({
    mutationFn: ({ id, contractId, documentIds }: { id: string; contractId: string; documentIds: number[] }) =>
      finderService.linkToContract(id, contractId, documentIds),
    onSettled: reloadAll,
  });
  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: CandidateStatus }) => finderService.setStatus(id, status),
    onSettled: reload,
    onError: (error) =>
      toast({ title: t.finder.entryNotChanged, description: t.finder.reloaded(errorText(error)), variant: 'destructive' }),
  });
  return { create, link, setStatus, isPending: create.isPending || link.isPending || setStatus.isPending };
};
