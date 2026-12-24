import { useState, type ReactNode } from 'react';
import { AlertCircle, CloudOff, Copy, ExternalLink, FileText, FileX, Link2, Loader2, RefreshCw, Search, X } from 'lucide-react';
import type { Contract, DocumentLink, DocumentRole } from '@/types/contract';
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

const SOURCE_LABELS: Record<DocumentLink['source'], string> = {
  manual: 'Linked by hand',
  rule: 'Linked by rule',
  ai: 'Linked by AI',
};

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
    <ExternalLink className="ml-1.5 inline h-3 w-3 text-muted-foreground" aria-label="Opens in Paperless" />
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
  const name = document?.title ?? `Document ${link.documentId}`;
  const source = `${SOURCE_LABELS[link.source]}, ${formatDate(link.linkedAt)}`;
  const removeButton = (
    <Button variant="ghost" size="icon" disabled={busy} onClick={onUnlink} aria-label={`Remove link to ${name}`} title="Remove link">
      <X />
    </Button>
  );

  if (state === 'missing') {
    return (
      <Row icon={<FileX className="text-warning" />} title={name} meta="Deleted in Paperless, or not visible to this app.">
        <Button variant="outline" size="sm" disabled={busy} onClick={onUnlink}>
          Remove link
        </Button>
      </Row>
    );
  }
  if (state === 'unknown' || !document) {
    return (
      <Row icon={<CloudOff />} title={name} meta={`Paperless can't be reached right now. ${source}`}>
        <RoleSelect value={link.role} onChange={onRole} label={`Role of ${name}`} disabled={busy} />
        {removeButton}
      </Row>
    );
  }
  return (
    <Row icon={<FileText />} title={<DocumentTitle document={document} />} meta={`${describe(document)} · ${source}`}>
      <RoleSelect value={link.role} onChange={onRole} label={`Role of ${name}`} disabled={busy} />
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
          <RoleSelect value={role} onChange={setRole} label={`Role of ${document.title}`} disabled={busy} />
          <Button variant="outline" size="sm" disabled={busy} onClick={() => onLink(role)}>
            <Link2 />
            Link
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
      Retry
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
      toast({ title: 'Tag copied', description: tag });
    } catch {
      toast({ title: 'Tag not copied', description: `Copy it by hand: ${tag}`, variant: 'destructive' });
    }
  };

  return (
    <Panel
      title="Documents"
      action={
        paperless.isAvailable && (
          <Button
            variant="ghost"
            size="sm"
            disabled={discovery.isLoading}
            onClick={() => discovery.discover({ contractId: id, name, company, customTag, correspondent })}
          >
            {discovery.isLoading ? <Loader2 className="animate-spin" /> : <Search />}
            Find related
          </Button>
        )
      }
    >
      <div className="space-y-4">
        {loading && <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading documents" />}

        {!loading && paperless.isConfigured && !paperless.isAvailable && (
          <Problem text="Paperless can't be reached." onRetry={() => void paperless.refetchStatus()} />
        )}
        {!loading && paperless.documentsError && <Problem text="Tagged documents could not be loaded." onRetry={() => void paperless.refetch()} />}
        {!loading && stored.error && <Problem text="Linked documents could not be loaded." onRetry={() => void stored.refetch()} />}

        {stored.links.length > 0 && (
          <Group title="Linked">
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
          <Group title={shownCorrespondent ? 'Found by tag or correspondent' : 'Found by tag'}>
            {byTag.map((d) => (
              <FoundRow key={d.id} document={d} canLink={stored.available} busy={busy} onLink={link(d)} />
            ))}
          </Group>
        )}

        {!loading && paperless.isAvailable && !paperless.documentsError && stored.links.length + byTag.length === 0 && (
          <p className="text-sm text-muted-foreground">No documents yet. Search Paperless, or add the tag below to a document there.</p>
        )}

        {discovery.error && (
          <p role="alert" className="text-sm text-destructive">
            Search failed: {discovery.error.message}
          </p>
        )}
        {discovered.length > 0 && (
          <Group title="May be related">
            {discovered.map((d) => (
              <FoundRow key={d.id} document={d} canLink={stored.available} busy={busy} onLink={link(d)} />
            ))}
          </Group>
        )}
        {discovery.hasRun && !discovery.isLoading && !discovery.error && discovered.length === 0 && (
          <p className="text-sm text-muted-foreground">No other related documents found.</p>
        )}

        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
          Paperless tag
          <button
            type="button"
            onClick={() => void copyTag()}
            title="Copy tag"
            className="inline-flex items-center gap-1.5 rounded bg-muted px-2 py-1 font-mono text-foreground hover:bg-accent"
          >
            {tag}
            <Copy className="h-3 w-3" />
          </button>
          {shownCorrespondent && (
            <>
              Correspondent <span className="text-foreground">{shownCorrespondent}</span>
            </>
          )}
        </p>
      </div>
    </Panel>
  );
};
