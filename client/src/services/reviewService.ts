import type { Contract, DocumentLink, DocumentRole } from '@/types/contract';
import type { PaperlessDocument } from './paperlessApi';
import { demoLinks, demoSuggestions, upsertDemoLink } from './demoDocuments';
import { recordDemoEvent } from './demoMatcher';
import { ApiError, apiRequest, postJson } from './api';
import { smartApi } from './smartApi';

/*
 * The only module that knows how document links and match suggestions are
 * stored. In demo mode both run on invented data. Runs of the matcher itself
 * are in matcherService.
 */

export interface LinkedDocument extends DocumentLink {
  /** missing: deleted in Paperless. unknown: Paperless could not be asked. */
  state: 'ok' | 'missing' | 'unknown';
  document: PaperlessDocument | null;
}

export type SuggestionStatus = 'open' | 'accepted' | 'rejected' | 'unrelated';

/** Why a person has to decide. Flagged suggestions are never accepted in a group. */
export type MatchCheck = 'number-and-ai-disagree' | 'two-contracts-possible' | 'differs-from-link';

export interface Suggestion {
  /** New for every result: after reprocessing, the old id is unknown (404). */
  id: string;
  documentId: number;
  document: PaperlessDocument | null;
  kind: 'link' | 'new-contract' | 'unrelated';
  /** Internal contract id (UUID), for kind 'link'. */
  contractId?: string;
  role?: DocumentRole;
  /** rule: a number was found and the AI agrees. */
  source: 'rule' | 'ai';
  /** Claimed by the model and not reliable: do not show, sort or filter by it. */
  confidence: number;
  reason: string;
  check?: MatchCheck;
  /** The other candidate, if there is one. */
  alternativeContractId?: string;
  proposedFields?: Partial<Contract>;
  status: SuggestionStatus;
  createdAt: string;
}

export interface BulkResult {
  accepted: string[];
  skipped: { id: string; reason: string }[];
}

/** The server takes at most this many ids per call. */
const BULK_LIMIT = 500;

export interface AcceptOptions {
  contractId?: string;
  role?: DocumentRole;
  /** Names from proposedFields to apply. Nothing is applied when omitted. */
  fields?: string[];
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 200));

const linkPath = (contractId: string, documentId?: number) =>
  `/contracts/${encodeURIComponent(contractId)}/documents${documentId === undefined ? '' : `/${documentId}`}`;

const putLink = (contractId: string, documentId: number, role: DocumentRole) =>
  apiRequest(linkPath(contractId, documentId), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role }),
  });

const suggestionPath = (id: string) => `/suggestions/${encodeURIComponent(id)}`;

/** Finds a demo suggestion and checks its status the way the server will. */
const demoSuggestion = async (id: string, expected: Suggestion['status']): Promise<Suggestion> => {
  await pause();
  const suggestion = demoSuggestions.find((s) => s.id === id);
  if (!suggestion) throw new ApiError(404, 'Suggestion not found');
  if (suggestion.status !== expected) throw new ApiError(409, `Suggestion is ${suggestion.status}`);
  return suggestion;
};

const acceptDemo = async (suggestion: Suggestion, options: AcceptOptions) => {
  const contractId = options.contractId ?? suggestion.contractId;
  if (contractId) {
    const proposed: Record<string, unknown> = { ...suggestion.proposedFields };
    const changes = Object.fromEntries((options.fields ?? []).filter((f) => f in proposed).map((f) => [f, proposed[f]]));
    if (Object.keys(changes).length > 0) await smartApi.updateContract(contractId, changes);
    upsertDemoLink(contractId, {
      documentId: suggestion.documentId,
      role: options.role ?? suggestion.role ?? 'other',
      source: contractId === suggestion.contractId ? suggestion.source : 'manual',
      linkedAt: new Date().toISOString(),
      state: 'ok',
      document: suggestion.document,
    });
  }
  suggestion.status = 'accepted';
  recordDemoEvent(suggestion, 'accepted', contractId);
};

const acceptManyDemo = async (ids: string[]): Promise<BulkResult> => {
  const result: BulkResult = { accepted: [], skipped: [] };
  for (const id of ids) {
    const suggestion = demoSuggestions.find((s) => s.id === id);
    if (!suggestion) result.skipped.push({ id, reason: 'Suggestion not found, it may have been replaced by a newer one' });
    else if (suggestion.status !== 'open') result.skipped.push({ id, reason: `Suggestion is ${suggestion.status}` });
    else if (suggestion.check) result.skipped.push({ id, reason: 'Needs to be checked individually' });
    else if (suggestion.kind !== 'link') result.skipped.push({ id, reason: 'Only links can be accepted together' });
    else {
      await acceptDemo(suggestion, {});
      result.accepted.push(id);
    }
  }
  return result;
};

export const reviewService = {
  async getLinks(contractId: string): Promise<{ available: boolean; links: LinkedDocument[] }> {
    if (!(await smartApi.isDemoMode())) {
      try {
        const { links } = (await (await apiRequest(linkPath(contractId))).json()) as { links: LinkedDocument[] };
        return { available: true, links };
      } catch (error) {
        // A server without the link endpoints.
        if (error instanceof ApiError && error.status === 404) return { available: false, links: [] };
        throw error;
      }
    }
    await pause();
    return { available: true, links: [...(demoLinks[contractId] ?? [])] };
  },

  async linkDocument(contractId: string, document: PaperlessDocument, role: DocumentRole): Promise<void> {
    if (!(await smartApi.isDemoMode())) {
      await putLink(contractId, document.id, role);
      return;
    }
    await pause();
    upsertDemoLink(contractId, {
      documentId: document.id,
      role,
      source: 'manual',
      linkedAt: new Date().toISOString(),
      state: 'ok',
      document,
    });
  },

  async setRole(contractId: string, documentId: number, role: DocumentRole): Promise<void> {
    if (!(await smartApi.isDemoMode())) {
      await putLink(contractId, documentId, role);
      return;
    }
    await pause();
    demoLinks[contractId] = (demoLinks[contractId] ?? []).map((l) => (l.documentId === documentId ? { ...l, role } : l));
  },

  async unlinkDocument(contractId: string, documentId: number): Promise<void> {
    if (!(await smartApi.isDemoMode())) {
      await apiRequest(linkPath(contractId, documentId), { method: 'DELETE' });
      return;
    }
    await pause();
    demoLinks[contractId] = (demoLinks[contractId] ?? []).filter((l) => l.documentId !== documentId);
  },

  async getSuggestions(status: SuggestionStatus): Promise<{ available: boolean; suggestions: Suggestion[] }> {
    if (!(await smartApi.isDemoMode())) {
      try {
        const response = await apiRequest(`/suggestions?status=${status}`);
        const { suggestions } = (await response.json()) as { suggestions: Suggestion[] };
        return { available: true, suggestions };
      } catch (error) {
        // A server without the review inbox. Anything else is a real problem.
        if (error instanceof ApiError && error.status === 404) return { available: false, suggestions: [] };
        throw error;
      }
    }
    await pause();
    // Copies, so a later change here is not mistaken for unchanged data.
    return { available: true, suggestions: demoSuggestions.filter((s) => s.status === status).map((s) => ({ ...s })) };
  },

  async acceptSuggestion(id: string, options: AcceptOptions = {}): Promise<void> {
    if (!(await smartApi.isDemoMode())) {
      await postJson(`${suggestionPath(id)}/accept`, options);
      return;
    }
    await acceptDemo(await demoSuggestion(id, 'open'), options);
  },

  /** Accepts links as they are. Whatever the server leaves out is in `skipped`, with the reason. */
  async acceptSuggestions(ids: string[]): Promise<BulkResult> {
    if (await smartApi.isDemoMode()) {
      await pause();
      return acceptManyDemo(ids);
    }
    const result: BulkResult = { accepted: [], skipped: [] };
    for (let start = 0; start < ids.length; start += BULK_LIMIT) {
      const part = ids.slice(start, start + BULK_LIMIT);
      try {
        const { accepted, skipped } = await postJson<BulkResult>('/suggestions/accept', { ids: part });
        result.accepted.push(...accepted);
        result.skipped.push(...skipped);
      } catch (error) {
        if (start === 0) throw error;
        // Earlier parts are already linked, so report them instead of failing as a whole.
        const reason = `Not confirmed: ${error instanceof Error ? error.message : 'request failed'}`;
        result.skipped.push(...ids.slice(start).map((id) => ({ id, reason })));
        break;
      }
    }
    return result;
  },

  async rejectSuggestion(id: string): Promise<void> {
    if (!(await smartApi.isDemoMode())) {
      await postJson(`${suggestionPath(id)}/reject`);
      return;
    }
    const suggestion = await demoSuggestion(id, 'open');
    suggestion.status = 'rejected';
    recordDemoEvent(suggestion, 'rejected');
  },

  /** Undoes a reject. An accepted link is undone by removing the link. */
  async reopenSuggestion(id: string): Promise<Suggestion> {
    if (!(await smartApi.isDemoMode())) {
      return (await postJson<{ suggestion: Suggestion }>(`${suggestionPath(id)}/reopen`)).suggestion;
    }
    const suggestion = await demoSuggestion(id, 'rejected');
    suggestion.status = 'open';
    recordDemoEvent(suggestion, 'reopened');
    return { ...suggestion };
  },
};
