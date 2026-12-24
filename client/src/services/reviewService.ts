import type { Contract, DocumentLink, DocumentRole } from '@/types/contract';
import type { PaperlessDocument } from './paperlessApi';
import { demoLinks, demoSuggestions, type DemoLink } from './demoDocuments';
import { ApiError, apiRequest } from './api';
import { smartApi } from './smartApi';

/*
 * The only module that knows how document links and match suggestions are
 * stored. In demo mode both run on invented data.
 *
 * Links use the server's link endpoints. Suggestions have no endpoints yet, so
 * with a real server they report `available: false`; sample suggestions can
 * never change real contracts. The two are available independently.
 */

export interface LinkedDocument extends DocumentLink {
  /** missing: deleted in Paperless. unknown: Paperless could not be asked. */
  state: 'ok' | 'missing' | 'unknown';
  document: PaperlessDocument | null;
}

export interface Suggestion {
  id: string;
  documentId: number;
  document: PaperlessDocument | null;
  kind: 'link' | 'new-contract' | 'unrelated';
  /** Internal contract id (UUID), for kind 'link'. */
  contractId?: string;
  role?: DocumentRole;
  source: 'rule' | 'ai';
  /** 0..1 */
  confidence: number;
  reason: string;
  proposedFields?: Partial<Contract>;
  status: 'open' | 'accepted' | 'rejected';
  createdAt: string;
}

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

/** Finds a demo suggestion and checks its status the way the server will. */
const demoSuggestion = async (id: string, expected: Suggestion['status']): Promise<Suggestion> => {
  if (!(await smartApi.isDemoMode())) throw new Error('The server does not support suggestions yet');
  await pause();
  const suggestion = demoSuggestions.find((s) => s.id === id);
  if (!suggestion) throw new ApiError(404, 'Suggestion not found');
  if (suggestion.status !== expected) throw new ApiError(409, `Suggestion is ${suggestion.status}`);
  return suggestion;
};

const upsertLink = (contractId: string, link: DemoLink) => {
  const others = (demoLinks[contractId] ?? []).filter((l) => l.documentId !== link.documentId);
  demoLinks[contractId] = [...others, link];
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
    upsertLink(contractId, {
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

  async getOpenSuggestions(): Promise<{ available: boolean; suggestions: Suggestion[] }> {
    if (!(await smartApi.isDemoMode())) return { available: false, suggestions: [] };
    await pause();
    return { available: true, suggestions: demoSuggestions.filter((s) => s.status === 'open') };
  },

  async acceptSuggestion(id: string, options: AcceptOptions = {}): Promise<void> {
    const suggestion = await demoSuggestion(id, 'open');

    const contractId = options.contractId ?? suggestion.contractId;
    if (suggestion.kind !== 'unrelated' && contractId) {
      const proposed: Record<string, unknown> = { ...suggestion.proposedFields };
      const changes = Object.fromEntries((options.fields ?? []).filter((f) => f in proposed).map((f) => [f, proposed[f]]));
      if (Object.keys(changes).length > 0) await smartApi.updateContract(contractId, changes);
      upsertLink(contractId, {
        documentId: suggestion.documentId,
        role: options.role ?? suggestion.role ?? 'other',
        source: suggestion.source,
        linkedAt: new Date().toISOString(),
        state: 'ok',
        document: suggestion.document,
      });
    }
    suggestion.status = 'accepted';
  },

  async rejectSuggestion(id: string): Promise<void> {
    const suggestion = await demoSuggestion(id, 'open');
    suggestion.status = 'rejected';
  },

  /** Undoes a reject. An accepted link is undone by removing the link. */
  async reopenSuggestion(id: string): Promise<void> {
    const suggestion = await demoSuggestion(id, 'rejected');
    suggestion.status = 'open';
  },
};
