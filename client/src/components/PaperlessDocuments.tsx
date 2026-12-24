import { useState, type ReactNode } from 'react';
import { AlertCircle, CloudOff, Copy, ExternalLink, FileText, FileX, Link2, Loader2, RefreshCw, Search, X } from 'lucide-react';
import { t } from '@/i18n';
import { errorText } from '@/i18n/errors';
import type { Contract, DocumentRole } from '@/types/contract';
import type { PaperlessDocument } from '@/services/paperlessApi';
import type { LinkedDocument } from '@/services/reviewService';
import { usePaperlessDiscovery, usePaperlessDocuments } from '@/hooks/usePaperlessDocuments';
import { useDocumentLinks } from '@/hooks/useReview';
import { toast } from '@/hooks/use-toast';
import { formatDate } from '@/lib/dates';
import { guessRole } from '@/lib/documentRoles';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/Panel';
import { RoleSelect } from '@/components/RoleSelect';

const Row = ({ icon, title, meta, children }: { icon: ReactNode; title: ReactNode; meta: string; children?: ReactNode }) => (
  <li className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:gap-3">
    <div className="flex min-w-0 flex-1 items-start gap-2.5">
      <span className="mt-0.5 text-muted-foreground [&_svg]:h-4 [&_svg]:w-4">{icon}</span>
      <div className="min-w-0">
        <div className="break-words text-sm font-medium">{title}</div>
        <div className="text-xs text-muted-foreground">{meta}</div>
      </div>
    </div>
    {children && <div className="flex items-center gap-1 max-sm:pl-6">{children}</div>}
  </li>
);

const DocumentTitle = ({ document }: { document: PaperlessDocument }) => (
  <a href={document.paperlessUrl} target="_blank" rel="noopener noreferrer" className="hover:text-primary hover:underline">
    {document.title}
    <ExternalLink className="ml-1.5 inline h-3 w-3 text-muted-foreground" aria-label={t.common.opensInPaperless} />
  </a>
);

const describe = (document: PaperlessDocument) =>
  [formatDate(document.created), document.correspondent, document.documentType].filter(Boolean).join(' · ');

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <div>
    <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
    <ul className="divide-y">{children}</ul>
  </div>
);

interface LinkedRowProps {
  link: LinkedDocument;
  busy: boolean;
  onRole: (role: DocumentRole) => void;
  onUnlink: () => void;
}

const LinkedRow = ({ link, busy, onRole, onUnlink }: LinkedRowProps) => {
  const { document, state } = link;
  const name = document?.title ?? t.common.document(link.documentId);
  const source = `${t.documents.source[link.source]}, ${formatDate(link.linkedAt)}`;
  const removeButton = (
    <Button variant="ghost" size="icon" disabled={busy} onClick={onUnlink} aria-label={t.documents.removeLinkTo(name)} title={t.documents.removeLink}>
      <X />
    </Button>
  );

  if (state === 'missing') {
    return (
      <Row icon={<FileX className="text-warning" />} title={name} meta={t.documents.deleted}>
        <Button variant="outline" size="sm" disabled={busy} onClick={onUnlink}>
          {t.documents.removeLink}
        </Button>
      </Row>
    );
  }
  if (state === 'unknown' || !document) {
    return (
      <Row icon={<CloudOff />} title={name} meta={t.documents.unreachable(source)}>
        <RoleSelect value={link.role} onChange={onRole} label={t.documents.roleOf(name)} disabled={busy} />
        {removeButton}
      </Row>
    );
  }
  return (
    <Row icon={<FileText />} title={<DocumentTitle document={document} />} meta={`${describe(document)} · ${source}`}>
      <RoleSelect value={link.role} onChange={onRole} label={t.documents.roleOf(name)} disabled={busy} />
      {removeButton}
    </Row>
  );
};

interface FoundRowProps {
  document: PaperlessDocument;
  canLink: boolean;
  busy: boolean;
  onLink: (role: DocumentRole) => void;
}

const FoundRow = ({ document, canLink, busy, onLink }: FoundRowProps) => {
  const [role, setRole] = useState<DocumentRole>(() => guessRole(document.documentType));
  return (
    <Row icon={<FileText />} title={<DocumentTitle document={document} />} meta={describe(document)}>
      {canLink && (
        <>
          <RoleSelect value={role} onChange={setRole} label={t.documents.roleOf(document.title)} disabled={busy} />
          <Button variant="outline" size="sm" disabled={busy} onClick={() => onLink(role)}>
            <Link2 />
            {t.documents.link}
          </Button>
        </>
      )}
    </Row>
  );
};

const Problem = ({ text, onRetry }: { text: string; onRetry: () => void }) => (
  <div className="flex flex-wrap items-center gap-2 text-sm">
    <AlertCircle className="h-4 w-4 text-warning" />
    <span className="flex-1">{text}</span>
    <Button variant="outline" size="sm" onClick={onRetry}>
      <RefreshCw />
      {t.common.retry}
    </Button>
  </div>
);

export const PaperlessDocuments = ({ contract }: { contract: Contract }) => {
  const { id, name, company, paperlessTag: customTag, paperlessCorrespondent: correspondent } = contract;
  const paperless = usePaperlessDocuments(id, customTag, correspondent);
  const stored = useDocumentLinks(id);
  const discovery = usePaperlessDiscovery();

  if (!paperless.statusLoading && !paperless.isConfigured && stored.links.length === 0) return null;

  const tag = paperless.tagName || customTag?.trim() || `c:${id.substring(0, 8)}`;
  const shownCorrespondent = paperless.correspondentName ?? correspondent?.trim();
  const linkedIds = new Set(stored.links.map((l) => l.documentId));
  const byTag = paperless.documents.filter((d) => !linkedIds.has(d.id));
  const knownIds = new Set([...linkedIds, ...byTag.map((d) => d.id)]);
  const discovered = discovery.suggestions.filter((d) => !knownIds.has(d.id));
  const loading = paperless.statusLoading || paperless.documentsLoading || stored.isLoading;
  const busy = stored.link.isPending || stored.setRole.isPending || stored.unlink.isPending;
  const link = (document: PaperlessDocument) => (role: DocumentRole) => stored.link.mutate({ document, role });

  const copyTag = async () => {
    try {
      await navigator.clipboard.writeText(tag);
      toast({ title: t.documents.tagCopied, description: tag });
    } catch {
      toast({ title: t.documents.tagNotCopied, description: t.documents.copyByHand(tag), variant: 'destructive' });
    }
  };

  return (
    <Panel
      title={t.documents.title}
      action={
        paperless.isAvailable && (
          <Button
            variant="ghost"
            size="sm"
            disabled={discovery.isLoading}
            onClick={() => discovery.discover({ contractId: id, name, company, customTag, correspondent })}
          >
            {discovery.isLoading ? <Loader2 className="animate-spin" /> : <Search />}
            {t.documents.findRelated}
          </Button>
        )
      }
    >
      <div className="space-y-4">
        {loading && <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" aria-label={t.documents.loading} />}

        {!loading && paperless.isConfigured && !paperless.isAvailable && (
          <Problem text={t.documents.offline} onRetry={() => void paperless.refetchStatus()} />
        )}
        {!loading && paperless.documentsError && <Problem text={t.documents.taggedFailed} onRetry={() => void paperless.refetch()} />}
        {!loading && stored.error && <Problem text={t.documents.linkedFailed} onRetry={() => void stored.refetch()} />}

        {stored.links.length > 0 && (
          <Group title={t.documents.linked}>
            {stored.links.map((l) => (
              <LinkedRow
                key={l.documentId}
                link={l}
                busy={busy}
                onRole={(role) => stored.setRole.mutate({ documentId: l.documentId, role })}
                onUnlink={() => stored.unlink.mutate(l.documentId)}
              />
            ))}
          </Group>
        )}

        {byTag.length > 0 && (
          <Group title={shownCorrespondent ? t.documents.byTagOrCorrespondent : t.documents.byTag}>
            {byTag.map((d) => (
              <FoundRow key={d.id} document={d} canLink={stored.available} busy={busy} onLink={link(d)} />
            ))}
          </Group>
        )}

        {!loading && paperless.isAvailable && !paperless.documentsError && stored.links.length + byTag.length === 0 && (
          <p className="text-sm text-muted-foreground">{t.documents.none}</p>
        )}

        {discovery.error && (
          <p role="alert" className="text-sm text-destructive">
            {t.documents.searchFailed(errorText(discovery.error))}
          </p>
        )}
        {discovered.length > 0 && (
          <Group title={t.documents.related}>
            {discovered.map((d) => (
              <FoundRow key={d.id} document={d} canLink={stored.available} busy={busy} onLink={link(d)} />
            ))}
          </Group>
        )}
        {discovery.hasRun && !discovery.isLoading && !discovery.error && discovered.length === 0 && (
          <p className="text-sm text-muted-foreground">{t.documents.noRelated}</p>
        )}

        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
          {t.fields.paperlessTag}
          <button
            type="button"
            onClick={() => void copyTag()}
            title={t.documents.copyTag}
            className="inline-flex items-center gap-1.5 rounded bg-muted px-2 py-1 font-mono text-foreground hover:bg-accent"
          >
            {tag}
            <Copy className="h-3 w-3" />
          </button>
          {shownCorrespondent && (
            <>
              {t.documents.correspondent} <span className="text-foreground">{shownCorrespondent}</span>
            </>
          )}
        </p>
      </div>
    </Panel>
  );
};
