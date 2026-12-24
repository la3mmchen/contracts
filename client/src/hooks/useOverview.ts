import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from '@/i18n';
import { errorText } from '@/i18n/errors';
import { useContracts } from '@/contexts/ContractsContext';
import { retryUnlessAnswered } from '@/hooks/useMatcher';
import { toast } from '@/hooks/use-toast';
import { ApiError } from '@/services/api';
import { overviewService, type Analysis, type CellMark, type Correction, type Proposal } from '@/services/overviewService';
import { smartApi } from '@/services/smartApi';

const KEY = ['overview'];
const DATA_KEY = ['overview', 'data'];
const ANALYSIS_KEY = ['overview', 'analysis'];

/** Changes with every document that was read, so an overview loaded before is known to be out of date. */
const resultMarker = (analysis?: Analysis | null): string | null => {
  const run = analysis?.running ?? analysis?.lastRun;
  return run ? `${run.startedAt}/${run.done}/${run.finishedAt ?? ''}` : null;
};

/** null: a server without the overview. */
export const useOverview = () =>
  useQuery({
    queryKey: DATA_KEY,
    queryFn: () => overviewService.get(),
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: retryUnlessAnswered,
  });

/** Keeps the overview in step with the contracts, wherever they are changed. */
export const useOverviewSync = () => {
  const queryClient = useQueryClient();
  const { contracts, loading } = useContracts();
  const seen = useRef<typeof contracts | null>(null);
  useEffect(() => {
    if (loading) return;
    if (seen.current && seen.current !== contracts) void queryClient.invalidateQueries({ queryKey: DATA_KEY });
    seen.current = contracts;
  }, [contracts, loading, queryClient]);
};

/**
 * The overview for the start page. During a run only the progress is updated;
 * everything else stays in place until the user loads the new results.
 */
export const useStartPage = () => {
  const overview = useOverview();
  const { data, isFetching } = overview;

  const progress = useQuery({
    queryKey: ANALYSIS_KEY,
    queryFn: async () => (await overviewService.get())?.analysis ?? null,
    enabled: !!data,
    refetchInterval: (query) => (query.state.data?.running ? 2500 : 60 * 1000),
    retry: retryUnlessAnswered,
  });
  const isNewer = progress.dataUpdatedAt > overview.dataUpdatedAt;
  const analysis = (isNewer ? progress.data : null) ?? data?.analysis;
  const hasResults = !analysis?.running || analysis.running.done > 0;
  return {
    ...overview,
    analysis,
    hasNew: !!data && !isFetching && hasResults && resultMarker(analysis) !== resultMarker(data.analysis),
  };
};

const describe = (error: Error) => {
  const text = errorText(error);
  return /[.!?]$/.test(text) ? text : `${text}.`;
};

export const useAnalysisRuns = () => {
  const queryClient = useQueryClient();
  const onSettled = () => queryClient.invalidateQueries({ queryKey: ANALYSIS_KEY });
  const onError = (title: string) => (error: Error) => toast({ title, description: describe(error), variant: 'destructive' });
  const start = useMutation({ mutationFn: overviewService.startRun, onSettled, onError: onError(t.analysis.notStarted) });
  const stop = useMutation({ mutationFn: () => overviewService.stopRun(), onSettled, onError: onError(t.analysis.notStopped) });
  return { start, stop };
};

/** Errors that a dialog shows itself are left to it. */
export const useOverviewActions = () => {
  const queryClient = useQueryClient();
  const { contracts, refresh } = useContracts();
  const reload = () => queryClient.invalidateQueries({ queryKey: KEY });
  const reloadAll = () => {
    void refresh();
    // Accepting can link a document that was an open suggestion.
    void queryClient.invalidateQueries({ queryKey: ['review'] });
    return reload();
  };
  const accept = useMutation({
    mutationFn: async ({ proposal, correction }: { proposal: Proposal; correction?: Correction }) => {
      // Older income has a negative amount. The new one is positive, so keep the direction.
      const contract = contracts.find((c) => c.id === proposal.contractId);
      if (proposal.kind === 'price' && contract && (contract.amount ?? 0) < 0 && contract.direction !== 'income') {
        await smartApi.updateContract(contract.id, { direction: 'income' });
      }
      return overviewService.accept(proposal.id, correction);
    },
    onSettled: reloadAll,
  });
  const reject = useMutation({ mutationFn: overviewService.reject, onSettled: reload });
  const classify = useMutation({ mutationFn: overviewService.classify, onSettled: reloadAll });
  const configure = useMutation({ mutationFn: overviewService.configure, onSettled: reload });
  const onError = (error: Error) => toast({ title: t.overview.nothingChanged, description: describe(error), variant: 'destructive' });
  const dismiss = useMutation({
    mutationFn: ({ id, dismissed }: { id: string; dismissed: boolean }) => overviewService.dismiss(id, dismissed),
    onSettled: reload,
    onError,
  });
  const mark = useMutation({
    mutationFn: ({ needId, person, mark }: { needId: string; person: string | null; mark: CellMark | null }) =>
      overviewService.mark(needId, person, mark),
    onSettled: reload,
    onError,
  });
  return { accept, reject, classify, configure, dismiss, mark };
};

export const isGone = (error: Error) => error instanceof ApiError && error.status === 404;
