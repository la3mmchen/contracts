import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, ChevronUp, ExternalLink, Loader2, RefreshCw, X } from 'lucide-react';
import type { Contract } from '@/types/contract';
import type { Suggestion } from '@/services/reviewService';
import { formatDate } from '@/lib/dates';
import { DOCUMENT_ROLES } from '@/lib/documentRoles';
import { documentTitle, plural } from '@/lib/matching';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Evidence } from './Evidence';
import { ShowMore } from './ShowMore';

const STEP = 50;

export interface Skipped {
  title: string;
  reason: string;
}

export interface GroupActions {
  busy: boolean;
  accepting: boolean;
  /** What the last group accept left out, by contract. */
  skipped: Record<string, Skipped[]>;
  onDismissSkipped: (contractId: string) => void;
  onAcceptGroup: (contractId: string, items: Suggestion[]) => void;
  onReject: (suggestion: Suggestion) => void;
  /** Absent while no run can be started. */
  onReprocess?: (contractId: string) => void;
  renderCard: (suggestion: Suggestion) => ReactNode;
}

interface RowProps {
  suggestion: Suggestion;
  checked: boolean;
  selectable: boolean;
  actions: GroupActions;
  onCheckedChange: (checked: boolean) => void;
}

const Row = ({ suggestion: s, checked, selectable, actions, onCheckedChange }: RowProps) => {
  const [open, setOpen] = useState(false);
  const title = documentTitle(s);
  const inputId = `pick-${s.id}`;
  const role = DOCUMENT_ROLES.find((r) => r.value === s.role)?.label;
  return (
    <li className="px-3 py-2.5 sm:px-4">
      <div className="flex items-start gap-2 sm:gap-3">
        {selectable && (
          <Checkbox
            id={inputId}
            className="mt-1 max-md:h-5 max-md:w-5"
            checked={checked}
            disabled={actions.busy}
            onCheckedChange={(on) => onCheckedChange(on === true)}
          />
        )}
        <label htmlFor={inputId} className={cn('min-w-0 flex-1 space-y-1', selectable && 'cursor-pointer', selectable && !checked && 'opacity-60')}>
          <span className="block break-words text-sm font-medium">
            {title}
            {s.document && (
              <a
                href={s.document.paperlessUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="-my-2 inline-block px-2 py-2 align-middle text-muted-foreground hover:text-primary"
                aria-label={`Open ${title} in Paperless`}
                title="Open in Paperless"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </span>
          <span className="block text-xs text-muted-foreground">
            {[s.document && formatDate(s.document.created), s.document?.correspondent, role].filter(Boolean).join(' · ')}
          </span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <Evidence suggestion={s} />
            <span className="min-w-0 break-words">{s.reason}</span>
          </span>
        </label>
        <div className="flex shrink-0 max-sm:flex-col-reverse">
          <Button
            variant="ghost"
            size="icon"
            disabled={actions.busy}
            onClick={() => actions.onReject(s)}
            aria-label={`Reject ${title}`}
            title="Reject: does not belong here"
          >
            <X />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            aria-label={`Change contract or role of ${title}`}
            title="Change contract or role"
          >
            {open ? <ChevronUp /> : <ChevronDown />}
          </Button>
        </div>
      </div>
      {open && <div className="mt-3">{actions.renderCard(s)}</div>}
    </li>
  );
};

interface GroupProps {
  contractId: string;
  contract?: Contract;
  items: Suggestion[];
  actions: GroupActions;
}

const Group = ({ contractId, contract, items, actions }: GroupProps) => {
  const [open, setOpen] = useState(false);
  // The entries on screen. Later arrivals wait behind "Show more", so a group
  // accept never includes something that was not shown before the click.
  const [shownIds, setShownIds] = useState<string[]>([]);
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const skipped = actions.skipped[contractId] ?? [];

  const name = contract?.name ?? 'Contract no longer exists';
  const byId = new Map(items.map((s) => [s.id, s]));
  const rows = shownIds.map((id) => byId.get(id)).filter((s): s is Suggestion => !!s);
  const picked = contract ? rows.filter((s) => !unticked.has(s.id)) : [];
  const aiOnly = items.filter((s) => s.source === 'ai').length;

  const showMore = () => {
    const shown = new Set(shownIds);
    setShownIds([...shownIds, ...items.filter((s) => !shown.has(s.id)).slice(0, STEP).map((s) => s.id)]);
  };
  const toggle = () => {
    if (!open && rows.length === 0) showMore();
    setOpen(!open);
  };
  const setTicked = (ids: string[], ticked: boolean) => {
    const next = new Set(unticked);
    for (const id of ids) {
      if (ticked) next.delete(id);
      else next.add(id);
    }
    setUnticked(next);
  };

  // A finished group only stays while it still has something to say.
  if (items.length === 0 && skipped.length === 0) return null;

  return (
    <li className="rounded-lg border bg-card">
      <button type="button" aria-expanded={open} onClick={toggle} className="flex min-h-14 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-accent/60 sm:px-4">
        <span className="min-w-0 flex-1">
          <span className="block break-words text-sm font-medium">{name}</span>
          <span className="block text-xs text-muted-foreground">
            {[contract?.company, plural(items.length, 'document'), aiOnly > 0 && `${aiOnly} AI only`].filter(Boolean).join(' · ')}
          </span>
        </span>
        {open ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
      </button>

      {skipped.length > 0 && (
        <div role="status" className="border-t bg-warning/10 px-3 py-2.5 text-sm sm:px-4">
          <div className="flex items-center justify-between gap-2">
            <p className="font-medium">{plural(skipped.length, 'document')} skipped, not linked</p>
            <Button variant="ghost" size="sm" onClick={() => actions.onDismissSkipped(contractId)}>
              Dismiss
            </Button>
          </div>
          <ul className="max-h-60 space-y-1 overflow-y-auto">
            {skipped.map((s, i) => (
              <li key={i} className="break-words">
                {s.title}: <span className="text-muted-foreground">{s.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {open && items.length > 0 && (
        <div className="border-t">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-xs sm:px-4">
            {contract ? (
              <>
                <Link to={`/contract/${contract.id}`} className="py-1 text-primary hover:underline">
                  Open contract
                </Link>
                {rows.length > 0 && (
                  <button
                    type="button"
                    className="py-1 text-primary hover:underline"
                    disabled={actions.busy}
                    onClick={() => setTicked(rows.map((s) => s.id), picked.length === 0)}
                  >
                    {picked.length === 0 ? 'Tick all' : 'Untick all'}
                  </button>
                )}
                {actions.onReprocess && (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 py-1 text-primary hover:underline"
                    onClick={() => actions.onReprocess?.(contractId)}
                  >
                    <RefreshCw className="h-3 w-3" />
                    Reprocess
                  </button>
                )}
              </>
            ) : (
              <p className="text-muted-foreground">Choose another contract for each document, or reject it.</p>
            )}
          </div>
          <ul className="divide-y border-t">
            {rows.map((s) => (
              <Row
                key={s.id}
                suggestion={s}
                selectable={!!contract}
                checked={!unticked.has(s.id)}
                actions={actions}
                onCheckedChange={(on) => setTicked([s.id], on)}
              />
            ))}
          </ul>
          <div className="space-y-2 border-t p-3 sm:px-4">
            <ShowMore hidden={items.length - rows.length} step={STEP} onClick={showMore} />
            {contract && rows.length > 0 && (
              <Button className="w-full max-md:h-11" disabled={actions.busy || picked.length === 0} onClick={() => actions.onAcceptGroup(contractId, picked)}>
                {actions.accepting ? <Loader2 className="animate-spin" /> : <Check />}
                Accept {plural(picked.length, 'ticked link')}
              </Button>
            )}
          </div>
        </div>
      )}
    </li>
  );
};

interface ContractGroupsProps {
  suggestions: Suggestion[];
  contracts: Contract[];
  actions: GroupActions;
}

/** Unflagged links by contract. Closed groups only render their header, so 1,000 entries stay fast. */
export const ContractGroups = ({ suggestions, contracts, actions }: ContractGroupsProps) => {
  const [search, setSearch] = useState('');
  // Groups keep their place while the page is open, so results of a group accept stay visible.
  const [known, setKnown] = useState<string[]>([]);

  const groups = useMemo(() => {
    const map = new Map<string, Suggestion[]>();
    for (const s of suggestions) {
      const id = s.contractId ?? '';
      const items = map.get(id);
      if (items) items.push(s);
      else map.set(id, [s]);
    }
    return map;
  }, [suggestions]);

  const added = [...groups.keys()].filter((id) => !known.includes(id));
  if (added.length > 0) setKnown([...known, ...added]);

  const byId = useMemo(() => new Map(contracts.map((c) => [c.id, c])), [contracts]);
  const term = search.trim().toLowerCase();
  const nameOf = (id: string) => byId.get(id)?.name ?? '';
  const sorted = [...known].sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const matches = (id: string) => !term || `${nameOf(id)} ${byId.get(id)?.company ?? ''}`.toLowerCase().includes(term);

  return (
    <div className="space-y-3">
      {(groups.size > 8 || term) && (
        <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find a contract" aria-label="Find a contract" />
      )}
      {term && ![...groups.keys()].some(matches) && <p className="text-sm text-muted-foreground">No contract with open links matches.</p>}
      <ul className="space-y-2">
        {sorted.filter(matches).map((id) => (
          <Group key={id} contractId={id} contract={byId.get(id)} items={groups.get(id) ?? []} actions={actions} />
        ))}
      </ul>
    </div>
  );
};
