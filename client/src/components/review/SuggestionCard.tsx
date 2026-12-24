import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ExternalLink, FilePlus2, History, Loader2, X } from 'lucide-react';
import { t } from '@/i18n';
import type { Contract, DocumentRole } from '@/types/contract';
import type { AcceptOptions, Suggestion } from '@/services/reviewService';
import { getFieldChanges } from '@/lib/fieldChanges';
import { formatDate } from '@/lib/dates';
import { guessRole } from '@/lib/documentRoles';
import { shouldIgnoreShortcut } from '@/lib/keyboard';
import { documentTitle, explainCheck } from '@/lib/matching';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { RoleSelect } from '@/components/RoleSelect';
import { StatusChip } from '@/components/Chip';
import { cn } from '@/lib/utils';
import { ContractSelect } from './ContractSelect';
import { Evidence } from './Evidence';

/** Which of two candidates is which, where the matcher knows it. */
const candidateNote = (suggestion: Suggestion, contractId: string): string | null => {
  if (suggestion.check !== 'number-and-ai-disagree') return null;
  return contractId === suggestion.contractId ? t.suggestion.numberPointsHere : t.suggestion.pickedByAi;
};

interface CandidateProps {
  contract: Contract;
  name: string;
  note: string | null;
  linked: boolean;
  checked: boolean;
  disabled: boolean;
  onSelect: () => void;
}

const Candidate = ({ contract, name, note, linked, checked, disabled, onSelect }: CandidateProps) => (
  <label
    className={cn(
      'flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm hover:bg-accent/60',
      checked && 'border-primary bg-primary/10 hover:bg-primary/10',
    )}
  >
    <input type="radio" name={name} className="mt-1 accent-primary" checked={checked} disabled={disabled} onChange={onSelect} />
    <span className="min-w-0 space-y-1">
      <span className="block break-words font-medium">{contract.name}</span>
      <span className="block break-words text-xs text-muted-foreground">
        {[contract.company, contract.reference, contract.familyMember, t.suggestion.period(formatDate(contract.startDate), formatDate(contract.endDate, t.suggestion.openEnd))]
          .filter(Boolean)
          .join(' · ')}
      </span>
      <span className="flex flex-wrap items-center gap-2 text-xs">
        <StatusChip status={contract.status} />
        {note && <span className="text-muted-foreground">{note}</span>}
        {linked && <span className="text-muted-foreground">{t.suggestion.linkedNow}</span>}
      </span>
    </span>
  </label>
);

interface SuggestionCardProps {
  suggestion: Suggestion;
  contracts: Contract[];
  busy: boolean;
  /** Listen for A and R; only for the one card shown on desktop. */
  shortcuts?: boolean;
  onAccept: (options: AcceptOptions) => void;
  onCreate: (role: DocumentRole) => void;
  onReject: () => void;
  onHistory: () => void;
}

export const SuggestionCard = ({ suggestion, contracts, busy, shortcuts, onAccept, onCreate, onReject, onHistory }: SuggestionCardProps) => {
  const { document: doc, kind } = suggestion;
  const candidates = (kind === 'link' ? [suggestion.contractId, suggestion.alternativeContractId] : [])
    .map((id) => contracts.find((c) => c.id === id))
    .filter((c): c is Contract => !!c);
  const mustChoose = candidates.length > 1;
  // With two candidates nothing is selected, so that A or a quick tap can't accept the wrong one.
  const [contractId, setContractId] = useState(mustChoose ? '' : (suggestion.contractId ?? ''));
  const [role, setRole] = useState<DocumentRole>(suggestion.role ?? guessRole(doc?.documentType ?? null));
  const [skipped, setSkipped] = useState<string[]>([]);

  const contract = contracts.find((c) => c.id === contractId);
  const changes = getFieldChanges(suggestion.proposedFields, kind === 'link' ? contract : undefined);
  const fields = changes.map((c) => c.key).filter((key) => !skipped.includes(key));
  const title = documentTitle(suggestion);
  const warning = explainCheck(suggestion);
  const linkedTo = contracts.filter((c) => c.documents?.some((link) => link.documentId === suggestion.documentId));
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
      ? t.suggestion.createContract
      : kind === 'unrelated'
        ? t.suggestion.confirm
        : mustChoose && !contract
          ? t.suggestion.choose
          : fields.length === 0
            ? t.suggestion.acceptLink
            : t.suggestion.acceptWithChanges(fields.length);

  return (
    <article className="rounded-lg border bg-card" aria-label={title}>
      <div className="space-y-4 p-4 sm:p-5">
        <div>
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="font-medium text-primary">{t.suggestion.kinds[kind]}</span>
            <Evidence suggestion={suggestion} />
          </div>
          <h2 className="mt-1.5 break-words text-lg font-semibold leading-snug">
            {doc ? (
              <a href={doc.paperlessUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">
                {title}
                <ExternalLink className="ml-2 inline h-3.5 w-3.5 text-muted-foreground" aria-label={t.common.opensInPaperless} />
              </a>
            ) : (
              title
            )}
          </h2>
          <p className="text-sm text-muted-foreground">
            {doc
              ? [formatDate(doc.created), doc.correspondent, doc.documentType].filter(Boolean).join(' · ')
              : t.suggestion.notLoaded}
          </p>
        </div>

        {warning && (
          <div className="space-y-1 rounded-md border border-warning/25 bg-warning/10 px-3 py-2.5 text-sm">
            <p>{warning}</p>
            {suggestion.check === 'differs-from-link' && linkedTo.length > 0 && (
              <p>
                {t.suggestion.linkedNowTo}{' '}
                {linkedTo.map((c, i) => (
                  <span key={c.id}>
                    {i > 0 && ', '}
                    <Link to={`/contract/${c.id}`} className="font-medium underline">
                      {c.name}
                    </Link>
                  </span>
                ))}
              </p>
            )}
          </div>
        )}

        <div className="border-l-2 border-primary/40 pl-3 text-sm">
          <p className="text-xs text-muted-foreground">{t.suggestion.reason}</p>
          <p className="break-words">{suggestion.reason}</p>
        </div>

        {mustChoose && (
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">{t.suggestion.which}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {candidates.map((c) => (
                <Candidate
                  key={c.id}
                  contract={c}
                  name={`candidate-${suggestion.id}`}
                  note={candidateNote(suggestion, c.id)}
                  linked={linkedTo.includes(c)}
                  checked={contractId === c.id}
                  disabled={busy}
                  onSelect={() => setContractId(c.id)}
                />
              ))}
            </div>
          </fieldset>
        )}

        {kind !== 'unrelated' && (
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
            {kind === 'link' && (
              <div className="min-w-0 space-y-1.5">
                <div className="flex items-baseline justify-between">
                  <Label htmlFor={`contract-${suggestion.id}`}>{mustChoose ? t.common.orAnotherContract : t.common.contract}</Label>
                  {contract && (
                    <Link to={`/contract/${contract.id}`} className="text-xs text-primary hover:underline">
                      {t.common.open}
                    </Link>
                  )}
                </div>
                <ContractSelect
                  id={`contract-${suggestion.id}`}
                  contracts={contracts}
                  value={contractId}
                  onChange={setContractId}
                  disabled={busy}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <p className="text-sm font-medium leading-none">{t.suggestion.role}</p>
              <RoleSelect value={role} onChange={setRole} label={t.suggestion.role} disabled={busy} className="max-sm:w-full" />
            </div>
          </div>
        )}

        {kind !== 'unrelated' && changes.length > 0 && (
          <div>
            <h3 className="text-sm font-medium">{kind === 'link' ? t.suggestion.changes : t.suggestion.values}</h3>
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
                          <ArrowRight className="h-3 w-3 text-muted-foreground" aria-label={t.suggestion.becomes} />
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

      <div className="flex gap-2 border-t p-3 sm:px-5">
        <Button variant="ghost" size="icon" className="sm:mr-auto" onClick={onHistory} aria-label={t.common.historyOf(title)} title={t.common.history}>
          <History />
        </Button>
        <Button variant="outline" className="max-sm:flex-1" disabled={busy} onClick={onReject}>
          <X />
          {t.suggestion.reject}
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
