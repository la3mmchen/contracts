import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/hooks/use-toast';
import { reviewService, type AcceptOptions } from '@/services/reviewService';
import { ApiError } from '@/services/api';
import type { PaperlessDocument } from '@/services/paperlessApi';
import type { DocumentRole } from '@/types/contract';

const showError = (title: string) => (error: Error) => toast({ title, description: error.message, variant: 'destructive' });

export const useSuggestions = () => {
  const query = useQuery({
    queryKey: ['review', 'suggestions'],
    queryFn: () => reviewService.getOpenSuggestions(),
    staleTime: 60 * 1000,
  });
  return {
    suggestions: query.data?.suggestions ?? [],
    available: query.data?.available ?? false,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
};

export const useSuggestionActions = () => {
  const queryClient = useQueryClient();
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: ['review'] });
  // After a failure the list may be out of date, so load it again.
  const onError = (title: string) => (error: Error) => {
    void onSuccess();
    if (error instanceof ApiError && error.status === 409) {
      toast({ title: 'Already handled', description: 'This suggestion was changed elsewhere. The list is up to date again.' });
    } else {
      showError(title)(error);
    }
  };
  const accept = useMutation({
    mutationFn: ({ id, options }: { id: string; options?: AcceptOptions }) => reviewService.acceptSuggestion(id, options),
    onSuccess,
    onError: onError('Suggestion not accepted'),
  });
  const reject = useMutation({
    mutationFn: (id: string) => reviewService.rejectSuggestion(id),
    onSuccess,
    onError: onError('Suggestion not rejected'),
  });
  const reopen = useMutation({
    mutationFn: (id: string) => reviewService.reopenSuggestion(id),
    onSuccess,
    onError: onError('Suggestion not reopened'),
  });
  return { accept, reject, reopen, isPending: accept.isPending || reject.isPending || reopen.isPending };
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
