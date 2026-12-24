import { MatchDocument } from './types';

export interface ListedDocument {
  id: number;
  title: string;
  added: string;
  modified: string;
  tags: number[];
  documentType: string | null;
}

interface Named {
  id: number;
  name: string;
}

/** Read-only access to Paperless for the matcher. Only ever sends GET. */
export class PaperlessSource {
  private names?: Promise<{ correspondents: Map<number, string>; documentTypes: Map<number, string> }>;

  constructor(private readonly baseUrl: string, private readonly token: string) {}

  private async get<T>(endpoint: string): Promise<T> {
    const response = await fetch(`${this.baseUrl}/api${endpoint}`, {
      headers: { Authorization: `Token ${this.token}` },
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) throw new Error(`Paperless API error: ${response.status}`);
    return response.json() as Promise<T>;
  }

  private async listAll<T>(endpoint: string): Promise<T[]> {
    const all: T[] = [];
    for (let page = 1; ; page++) {
      const separator = endpoint.includes('?') ? '&' : '?';
      const data = await this.get<{ next: string | null; results: T[] }>(
        `${endpoint}${separator}page=${page}&page_size=100`
      );
      all.push(...data.results);
      if (!data.next) return all;
    }
  }

  private loadNames() {
    this.names ??= (async () => {
      const toMap = (list: Named[]) => new Map(list.map((entry) => [entry.id, entry.name]));
      const [correspondents, documentTypes] = await Promise.all([
        this.listAll<Named>('/correspondents/'),
        this.listAll<Named>('/document_types/'),
      ]);
      return { correspondents: toMap(correspondents), documentTypes: toMap(documentTypes) };
    })().catch((error) => {
      this.names = undefined;
      throw error;
    });
    return this.names;
  }

  /** Forget cached names, so a new run sees renamed or new ones. */
  reset(): void {
    this.names = undefined;
  }

  listTags(): Promise<Named[]> {
    return this.listAll<Named>('/tags/');
  }

  async listDocuments(): Promise<ListedDocument[]> {
    const { documentTypes } = await this.loadNames();
    const raw = await this.listAll<Omit<ListedDocument, 'documentType'> & { document_type: number | null }>(
      '/documents/?fields=id,title,added,modified,tags,document_type&ordering=id'
    );
    return raw.map(({ document_type, ...doc }) => ({
      ...doc,
      documentType: documentTypes.get(document_type ?? -1) ?? null,
    }));
  }

  // Tags are left out on purpose: the matcher must not see the contract tags.
  async getDocument(id: number): Promise<MatchDocument> {
    const { correspondents, documentTypes } = await this.loadNames();
    const raw = await this.get<{
      title: string;
      created: string;
      content: string | null;
      correspondent: number | null;
      document_type: number | null;
    }>(`/documents/${id}/`);
    return {
      id,
      title: raw.title,
      created: raw.created,
      content: raw.content ?? '',
      correspondent: correspondents.get(raw.correspondent ?? -1) ?? null,
      documentType: documentTypes.get(raw.document_type ?? -1) ?? null,
    };
  }
}
