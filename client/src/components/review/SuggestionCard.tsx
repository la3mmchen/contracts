import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ExternalLink, FilePlus2, Loader2, X } from 'lucide-react';
import type { Contract, DocumentRole } from '@/types/contract';
import type { AcceptOptions, Suggestion } from '@/services/reviewService';
import { getFieldChanges } from '@/lib/fieldChanges';
import { formatDate } from '@/lib/dates';
import { shouldIgnoreShortcut } from '@/lib/keyboard';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { RoleSelect } from '@/components/RoleSelect';
import { Confidence } from './Confidence';

const HEADINGS: Record<Suggestion['kind'], string> = {
  link: 'Belongs to a contract',
  'new-contract': 'New contract',
  unrelated: 'Not a contract document',
};

interface SuggestionCardProps {
  suggestion: Suggestion;
  contracts: Contract[];
  busy: boolean;
  /** Listen for A and R; only for the one card shown on desktop. */
  shortcuts?: boolean;
  onAccept: (options: AcceptOptions) => void;
  onCreate: (role: DocumentRole) => void;
  onReject: () => void;
}

export const SuggestionCard = ({ suggestion, contracts, busy, shortcuts, onAccept, onCreate, onReject }: SuggestionCardProps) => {
  const { document: doc, kind } = suggestion;
  const [contractId, setContractId] = useState(suggestion.contractId ?? '');
  const [role, setRole] = useState<DocumentRole>(suggestion.role ?? 'other');
  const [skipped, setSkipped] = useState<string[]>([]);

  const contract = contracts.find((c) => c.id === contractId);
  const changes = getFieldChanges(suggestion.proposedFields, kind === 'link' ? contract : undefined);
  const fields = changes.map((c) => c.key).filter((key) => !skipped.includes(key));
  const title = doc?.title ?? `Document ${suggestion.documentId}`;
  // Without the document or the contract there is nothing to judge or to link.
  const canAccept = !busy && !!doc && (kind !== 'link' || !!contract);

  const accept = () => {
    if (!canAccept) return;
    if (kind === 'new-contract') onCreate(role);
    else if (kind === 'unrelated') onAccept({});
    else onAccept({ contractId, role, fields });
  };

  const handlers = useRef({ accept, onReject, busy });
  handlers.current = { accept, onReject, busy };
  useEffect(() => {
    if (!shortcuts) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (shouldIgnoreShortcut(event) || event.repeat || handlers.current.busy) return;
      if (event.key === 'a') handlers.current.accept();
      if (event.key === 'r') handlers.current.onReject();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [shortcuts]);

  const acceptLabel =
    kind === 'new-contract'
      ? 'Create contract…'
      : kind === 'unrelated'
        ? 'Confirm'
        : fields.length === 0
          ? 'Accept link'
          : `Accept link + ${fields.length} ${fields.length === 1 ? 'change' : 'changes'}`;

  return (
    <article className="rounded-lg border bg-card" aria-label={title}>
      <div className="space-y-4 p-4 sm:p-5">
        <div>
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="font-medium text-primary">{HEADINGS[kind]}</span>
            <Confidence value={suggestion.confidence} source={suggestion.source} />
          </div>
          <h2 className="mt-1.5 break-words text-lg font-semibold leading-snug">
            {doc ? (
              <a href={doc.paperlessUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">
                {title}
                <ExternalLink className="ml-2 inline h-3.5 w-3.5 text-muted-foreground" aria-label="Opens in Paperless" />
              </a>
            ) : (
              title
            )}
          </h2>
          <p className="text-sm text-muted-foreground">
            {doc
              ? [formatDate(doc.created), doc.correspondent, doc.documentType].filter(Boolean).join(' · ')
              : "This document can't be loaded from Paperless right now."}
          </p>
        </div>

        <p className="border-l-2 border-primary/40 pl-3 text-sm">{suggestion.reason}</p>

        {kind !== 'unrelated' && (
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
            {kind === 'link' && (
              <div className="min-w-0 space-y-1.5">
                <div className="flex items-baseline justify-between">
                  <Label htmlFor={`contract-${suggestion.id}`}>Contract</Label>
                  {contract && (
                    <Link to={`/contract/${contract.id}`} className="text-xs text-primary hover:underline">
                      Open
                    </Link>
                  )}
                </div>
                <Select value={contract ? contractId : ''} onValueChange={(next) => next && setContractId(next)} disabled={busy}>
                  <SelectTrigger id={`contract-${suggestion.id}`} className="h-9 max-md:h-10">
                    <SelectValue placeholder="Choose a contract" />
                  </SelectTrigger>
                  <SelectContent>
                    {[...contracts]
                      .sort((a, b) => a.name.localeCompare(b.name))
                      .map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1.5">
              <p className="text-sm font-medium leading-none">Role</p>
              <RoleSelect value={role} onChange={setRole} label="Role" disabled={busy} className="max-sm:w-full" />
            </div>
          </div>
        )}

        {kind !== 'unrelated' && changes.length > 0 && (
          <div>
            <h3 className="text-sm font-medium">{kind === 'link' ? 'Changes to the contract' : 'Suggested values'}</h3>
            <ul className="mt-1.5 divide-y rounded-md border">
              {changes.map((change) => {
                const id = `${suggestion.id}-${change.key}`;
                const values = (
                  <span className="min-w-0 flex-1 gap-x-3 sm:flex">
                    <span className="block w-32 shrink-0 text-muted-foreground">{change.label}</span>
                    <span className="flex min-w-0 flex-wrap items-center gap-x-2">
                      {kind === 'link' && (
                        <>
                          <span className="text-muted-foreground line-through">{change.from}</span>
                          <ArrowRight className="h-3 w-3 text-muted-foreground" aria-label="becomes" />
                        </>
                      )}
                      <span className="break-words font-medium">{change.to}</span>
                    </span>
                  </span>
                );
                return (
                  <li key={change.key}>
                    {kind === 'link' ? (
                      <label htmlFor={id} className="flex cursor-pointer items-start gap-3 px-3 py-2.5 text-sm">
                        <Checkbox
                          id={id}
                          className="mt-0.5"
                          disabled={busy}
                          checked={!skipped.includes(change.key)}
                          onCheckedChange={(on) =>
                            setSkipped(on === true ? skipped.filter((k) => k !== change.key) : [...skipped, change.key])
                          }
                        />
                        {values}
                      </label>
                    ) : (
                      <div className="flex px-3 py-2 text-sm">{values}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      <div className="flex gap-2 border-t p-3 sm:justify-end sm:px-5">
        <Button variant="outline" className="max-sm:flex-1" disabled={busy} onClick={onReject}>
          <X />
          Reject
          {shortcuts && <kbd className="text-xs text-muted-foreground">R</kbd>}
        </Button>
        <Button className="max-sm:flex-[2]" disabled={!canAccept} onClick={accept}>
          {busy ? <Loader2 className="animate-spin" /> : kind === 'new-contract' ? <FilePlus2 /> : <Check />}
          {acceptLabel}
          {shortcuts && <kbd className="text-xs opacity-75">A</kbd>}
        </Button>
      </div>
    </article>
  );
};
