import { ExternalLink, FileText, Loader2 } from 'lucide-react';
import { t } from '@/i18n';
import type { Contract } from '@/types/contract';
import { usePaperlessDocuments } from '@/hooks/usePaperlessDocuments';
import { useDocumentLinks } from '@/hooks/useReview';
import { formatDate } from '@/lib/dates';

/** All documents of a contract to read, newest first. Sorting them is left to the full page. */
export const FolderDocuments = ({ contract }: { contract: Contract }) => {
  const stored = useDocumentLinks(contract.id);
  const paperless = usePaperlessDocuments(contract.id, contract.paperlessTag, contract.paperlessCorrespondent);
  const loading = stored.isLoading || paperless.statusLoading || paperless.documentsLoading;
  const failed = !!stored.error || !!paperless.documentsError || stored.links.some((l) => l.state === 'unknown');

  const linked = stored.links.flatMap(({ document, state, role }) =>
    document && state !== 'missing' ? [{ ...document, type: role === 'other' ? document.documentType : t.documentRoles[role] }] : [],
  );
  const tagged = paperless.documents.filter((d) => !stored.links.some((l) => l.documentId === d.id)).map((d) => ({ ...d, type: d.documentType }));
  const documents = [...linked, ...tagged].sort((a, b) => (b.created ?? '').localeCompare(a.created ?? ''));

  return (
    <section>
      <h3 className="text-sm font-semibold">{t.documents.title}</h3>
      {loading && <Loader2 className="my-3 h-5 w-5 animate-spin text-muted-foreground" aria-label={t.documents.loading} />}
      <ul className="divide-y">
        {documents.map((d) => (
          <li key={d.id}>
            <a href={d.paperlessUrl} target="_blank" rel="noopener noreferrer" className="group flex min-h-11 items-start gap-2.5 py-2.5 text-sm">
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="block break-words font-medium group-hover:text-primary group-hover:underline">{d.title}</span>
                <span className="block text-xs text-muted-foreground">{[d.type, formatDate(d.created)].filter(Boolean).join(' · ')}</span>
              </span>
              <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label={t.common.opensInPaperless} />
            </a>
          </li>
        ))}
      </ul>
      {!loading && failed && <p className="py-2 text-sm text-muted-foreground">{t.folder.documentsIncomplete}</p>}
      {!loading && !failed && documents.length === 0 && <p className="py-2 text-sm text-muted-foreground">{t.folder.noDocuments}</p>}
    </section>
  );
};
