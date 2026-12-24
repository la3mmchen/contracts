import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from '@/i18n';
import { errorText } from '@/i18n/errors';
import { toast } from '@/hooks/use-toast';
import { ApiError } from '@/services/api';
import { matcherService, type MatcherStatus } from '@/services/matcherService';

export const MATCHER_STATUS_KEY = ['review', 'status'];
const recordKey = (documentId: number) => ['review', 'record', documentId];

/** An answer from the server is final; only a lost connection is worth another try. */
export const retryUnlessAnswered = (count: number, error: Error) => !(error instanceof ApiError) && count < 2;

/**
 * Names the results of the current or last run. When it changes, a list loaded
 * before is out of date. null: the run has no results.
 */
export const resultMarker = (status?: MatcherStatus | null): string | null => {
  const run = status?.running ?? status?.lastRun;
  const results = run ? run.link + run.newContract + run.unrelated : 0;
  return run && results > 0 ? `${run.startedAt}/${results}` : null;
};

export const useMatcherStatus = () =>
  useQuery({
    queryKey: MATCHER_STATUS_KEY,
    queryFn: () => matcherService.getStatus(),
    refetchInterval: (query) => (query.state.data?.running ? 2000 : 60 * 1000),
    retry: retryUnlessAnswered,
  });

export const useMatchRecord = (documentId: number) =>
  useQuery({
    queryKey: recordKey(documentId),
    queryFn: () => matcherService.getRecord(documentId),
    staleTime: 0,
    retry: retryUnlessAnswered,
  });

export const useMatcherRuns = () => {
  const queryClient = useQueryClient();
  const onSettled = () => queryClient.invalidateQueries({ queryKey: MATCHER_STATUS_KEY });
  const onError = (title: string) => (error: Error) => toast({ title, description: errorText(error), variant: 'destructive' });
  const start = useMutation({ mutationFn: matcherService.startRun, onSettled, onError: onError(t.runs.notStarted) });
  const stop = useMutation({ mutationFn: () => matcherService.stopRun(), onSettled, onError: onError(t.runs.notStopped) });
  return { start, stop };
};

export const useTagImport = () => {
  const queryClient = useQueryClient();
  const preview = useMutation({ mutationFn: () => matcherService.importTags(true) });
  const run = useMutation({
    mutationFn: () => matcherService.importTags(false),
    // Also after an error: some links may exist already.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['review', 'links'] }),
  });
  return { preview, run };
};
