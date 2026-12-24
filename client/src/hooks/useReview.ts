import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/hooks/use-toast';
import { MATCHER_STATUS_KEY, resultMarker, retryUnlessAnswered, useMatcherStatus } from '@/hooks/useMatcher';
import { explainRefusal } from '@/lib/matching';
import { ApiError } from '@/services/api';
import { matcherService, type MatcherStatus } from '@/services/matcherService';
import { reviewService, type AcceptOptions, type Suggestion } from '@/services/reviewService';
import type { PaperlessDocument } from '@/services/paperlessApi';
import type { DocumentRole } from '@/types/contract';

const NONE: Suggestion[] = [];

const showError = (title: string) => (error: Error) => toast({ title, description: error.message, variant: 'destructive' });

const OPEN_KEY = ['review', 'suggestions', 'open'];

interface OpenList {
  available: boolean;
  suggestions: Suggestion[];
  /** The matcher results this list includes, see resultMarker. */
  marker: string | null;
}

/**
 * The open suggestions. The list only changes when the user acts or asks for
 * new results: entries that move during a run would lead to wrong clicks.
 */
export const useSuggestions = () => {
  const queryClient = useQueryClient();
  const status = useMatcherStatus();
  const query = useQuery({
    queryKey: OPEN_KEY,
    queryFn: async (): Promise<OpenList> => {
      // Read the status first, so results that arrive in between count as new.
      const current = await matcherService.getStatus().catch(() => null);
      if (current) queryClient.setQueryData(MATCHER_STATUS_KEY, current);
      return { ...(await reviewService.getSuggestions('open')), marker: resultMarker(current) };
    },
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: retryUnlessAnswered,
  });

  const { data } = query;
  const suggestions = data?.suggestions ?? NONE;
  const marker = resultMarker(status.data);
  const open = status.data?.counts.open;
  const hasNew =
    !!data?.available && !query.isFetching && ((marker !== null && marker !== data.marker) || (open ?? 0) > suggestions.length);

  return {
    suggestions,
    available: data?.available ?? false,
    /** For the menu: also counts results that are not in the list yet. */
    openCount: data?.available ? (open ?? suggestions.length) : 0,
    hasNew,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error,
    refetch: query.refetch,
  };
};

/** Suggestions that are no longer open, loaded only when shown. */
export const useDecidedSuggestions = (status: 'rejected' | 'unrelated') =>
  useQuery({
    queryKey: ['review', 'suggestions', status],
    queryFn: () => reviewService.getSuggestions(status),
    retry: retryUnlessAnswered,
  });

const newestFirst = (a: Suggestion, b: Suggestion) => b.createdAt.localeCompare(a.createdAt) || b.documentId - a.documentId;

export const useSuggestionActions = () => {
  const queryClient = useQueryClient();

  /** Changes the loaded list in place: fetching 1,000 entries after every click would be slow. */
  const updateOpen = async (change: (list: Suggestion[]) => Suggestion[]) => {
    await queryClient.cancelQueries({ queryKey: OPEN_KEY });
    const before = queryClient.getQueryData<OpenList>(OPEN_KEY);
    if (before) {
      const suggestions = change(before.suggestions);
      const flagged = (list: Suggestion[]) => list.filter((s) => s.check).length;
      queryClient.setQueryData<OpenList>(OPEN_KEY, { ...before, suggestions });
      queryClient.setQueryData<MatcherStatus | null>(
        MATCHER_STATUS_KEY,
        (status) =>
          status && {
            ...status,
            counts: {
              ...status.counts,
              open: status.counts.open + suggestions.length - before.suggestions.length,
              flagged: status.counts.flagged + flagged(suggestions) - flagged(before.suggestions),
            },
          },
      );
    }
    for (const part of ['status', 'links', 'record']) void queryClient.invalidateQueries({ queryKey: ['review', part] });
    for (const status of ['rejected', 'unrelated']) {
      void queryClient.invalidateQueries({ queryKey: ['review', 'suggestions', status] });
    }
  };
  const remove = (ids: string[]) => {
    const gone = new Set(ids);
    return updateOpen((list) => list.filter((s) => !gone.has(s.id)));
  };

  // After a failure the list may be out of date, so load it again.
  const onError = (title: string) => (error: Error) => {
    void queryClient.invalidateQueries({ queryKey: ['review'] });
    if (error instanceof ApiError && error.status === 404) {
      toast({
        title: 'This suggestion was replaced',
        description: 'The document was processed again in the meantime. Nothing was changed, and the list has been reloaded.',
      });
    } else if (error instanceof ApiError && error.status === 409) {
      toast({ title, description: `${explainRefusal(error.message)} The list has been reloaded.` });
    } else {
      showError(title)(error);
    }
  };
  const accept = useMutation({
    mutationFn: ({ id, options }: { id: string; options?: AcceptOptions }) => reviewService.acceptSuggestion(id, options),
    onSuccess: (_, { id }) => remove([id]),
    onError: onError('Suggestion not accepted'),
  });
  const acceptMany = useMutation({
    mutationFn: (ids: string[]) => reviewService.acceptSuggestions(ids),
    onSuccess: async ({ accepted, skipped }) => {
      await remove(accepted);
      if (skipped.length > 0) void queryClient.invalidateQueries({ queryKey: OPEN_KEY });
    },
    onError: onError('Links not accepted'),
  });
  const reject = useMutation({
    mutationFn: (id: string) => reviewService.rejectSuggestion(id),
    onSuccess: (_, id) => remove([id]),
    onError: onError('Suggestion not rejected'),
  });
  const reopen = useMutation({
    mutationFn: (id: string) => reviewService.reopenSuggestion(id),
    onSuccess: (suggestion) =>
      updateOpen((list) => [...list.filter((s) => s.id !== suggestion.id), suggestion].sort(newestFirst)),
    onError: onError('Suggestion not reopened'),
  });
  const isPending = accept.isPending || acceptMany.isPending || reject.isPending || reopen.isPending;
  return { accept, acceptMany, reject, reopen, isPending };
};

export const useDocumentLinks = (contractId: string) => {
  const queryClient = useQueryClient();
  const queryKey = ['review', 'links', contractId];
  const query = useQuery({ queryKey, queryFn: () => reviewService.getLinks(contractId), staleTime: 60 * 1000 });
  const onSuccess = () => queryClient.invalidateQueries({ queryKey });

  const link = useMutation({
    mutationFn: ({ document, role }: { document: PaperlessDocument; role: DocumentRole }) =>
      reviewService.linkDocument(contractId, document, role),
    onSuccess,
    onError: showError('Document not linked'),
  });
  const setRole = useMutation({
    mutationFn: ({ documentId, role }: { documentId: number; role: DocumentRole }) =>
      reviewService.setRole(contractId, documentId, role),
    onSuccess,
    onError: showError('Role not changed'),
  });
  const unlink = useMutation({
    mutationFn: (documentId: number) => reviewService.unlinkDocument(contractId, documentId),
    onSuccess,
    onError: showError('Link not removed'),
  });

  return {
    links: query.data?.links ?? [],
    available: query.data?.available ?? false,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
    link,
    setRole,
    unlink,
  };
};
