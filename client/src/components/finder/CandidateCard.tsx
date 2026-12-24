import { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, FilePlus2, Link2, RotateCcw } from 'lucide-react';
import type { Candidate, CandidateStatus } from '@/services/finderService';
import { formatCurrency } from '@/lib/currencyFormatter';
import { formatDate } from '@/lib/dates';
import { ACTIVITY, describePayment, FINDING_LABELS, SIGNAL_LABELS } from '@/lib/finder';
import { plural } from '@/lib/matching';
import { cn } from '@/lib/utils';
import { Chip } from '@/components/Chip';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';

interface CandidateCardProps {
  candidate: Candidate;
  busy: boolean;
  onCreate: (documentIds: number[]) => void;
  onLink: (documentIds: number[]) => void;
  onStatus: (status: CandidateStatus) => void;
}

export const CandidateCard = ({ candidate: c, busy, onCreate, onLink, onStatus }: CandidateCardProps) => {
  const [open, setOpen] = useState(false);
  // null: not touched yet. Several subjects may be several contracts, so then nothing is preselected.
  const [ticked, setTicked] = useState<number[] | null>(null);

  const isOpen = c.status === 'open';
  const isWeak = c.strength === 'weak';
  const isMixed = c.subjects.length > 1;
  const allIds = c.documents.map((d) => d.documentId);
  const picked = ticked ? allIds.filter((id) => ticked.includes(id)) : isMixed ? [] : allIds;
  const activity = ACTIVITY[c.activity];
  const payment = describePayment(c);

  const groups = [...c.subjects, ...(c.documents.some((d) => !d.subject) ? [null] : [])].map((subject) => ({
    label: subject ?? 'Without a subject',
    ids: c.documents.filter((d) => d.subject === subject).map((d) => d.documentId),
  }));
  const isPicked = (ids: number[]) => ids.length === picked.length && ids.every((id) => picked.includes(id));

  return (
    <li className={cn('rounded-lg border bg-card', isWeak && 'border-dashed bg-transparent')}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-start gap-3 rounded-lg px-3 py-3 text-left hover:bg-accent/60 sm:px-4"
      >
        <span className="min-w-0 flex-1 space-y-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={cn('min-w-0 break-words font-medium', isWeak && 'font-normal text-muted-foreground')}>{c.provider}</span>
            <Chip tone={isWeak ? 'neutral' : activity.tone} title={activity.hint}>
              {activity.label}
            </Chip>
            {isWeak && <Chip title="A single document without a clear sign of a contract">Weak hint</Chip>}
          </span>
          <span className={cn('block break-words text-sm', isWeak && 'text-muted-foreground')}>
            {[c.subjects.join(', ') || FINDING_LABELS[c.category], payment && isMixed ? `latest: ${payment}` : payment].filter(Boolean).join(' · ')}
          </span>
          <span className="block text-xs text-muted-foreground">
            {[
              FINDING_LABELS[c.category],
              plural(c.documents.length, 'document'),
              c.firstSeen === c.lastSeen ? `seen ${formatDate(c.lastSeen)}` : `${formatDate(c.firstSeen)} to ${formatDate(c.lastSeen)}`,
            ].join(' · ')}
          </span>
        </span>
        {open ? <ChevronUp className="mt-1 h-4 w-4 shrink-0" /> : <ChevronDown className="mt-1 h-4 w-4 shrink-0" />}
      </button>

      {open && (
        <div className="border-t">
          {isOpen && isMixed && (
            <div className="space-y-2 px-3 py-3 text-sm sm:px-4">
              <p>This may be more than one contract. Pick the documents of one, the rest stays on the list.</p>
              <div className="flex flex-wrap gap-2">
                {groups.map((group) => (
                  <Button
                    key={group.label}
                    variant="outline"
                    size="sm"
                    aria-pressed={isPicked(group.ids)}
                    className={cn('h-auto min-h-9 whitespace-normal py-1.5 text-left', isPicked(group.ids) && 'border-primary bg-primary/10')}
                    onClick={() => setTicked(group.ids)}
                  >
                    {group.label} ({group.ids.length})
                  </Button>
                ))}
                <Button
                  variant="outline"
                  size="sm"
                  aria-pressed={isPicked(allIds)}
                  className={cn(isPicked(allIds) && 'border-primary bg-primary/10')}
                  onClick={() => setTicked(allIds)}
                >
                  All ({allIds.length})
                </Button>
              </div>
            </div>
          )}

          <ul className="max-h-96 divide-y overflow-y-auto border-t first:border-t-0">
            {c.documents.map((d) => {
              const inputId = `finder-${c.id}-${d.documentId}`;
              return (
                <li key={d.documentId} className="flex items-start gap-3 px-3 py-2.5 sm:px-4">
                  {isOpen && (
                    <Checkbox
                      id={inputId}
                      className="mt-0.5 max-md:h-5 max-md:w-5"
                      disabled={busy}
                      checked={picked.includes(d.documentId)}
                      onCheckedChange={(on) =>
                        setTicked(on === true ? [...picked, d.documentId] : picked.filter((id) => id !== d.documentId))
                      }
                    />
                  )}
                  <label htmlFor={inputId} className={cn('min-w-0 flex-1 space-y-0.5', isOpen && 'cursor-pointer')}>
                    <span className="block break-words text-sm font-medium">{d.title}</span>
                    <span className="block break-words text-xs text-muted-foreground">
                      {[
                        formatDate(d.created),
                        SIGNAL_LABELS[d.signal],
                        d.subject,
                        d.amount !== null && formatCurrency(d.amount, d.currency ?? 'EUR'),
                        d.reference && `No. ${d.reference}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    <span className="block break-words text-xs">{d.reason}</span>
                  </label>
                  <a
                    href={d.paperlessUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="-m-2 p-3 text-muted-foreground hover:text-primary"
                    aria-label={`Open ${d.title} in Paperless`}
                    title="Open in Paperless"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>
                </li>
              );
            })}
          </ul>

          {isOpen ? (
            <div className="space-y-3 border-t p-3 sm:px-4">
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  {picked.length === 0 ? 'Tick the documents that belong to one contract.' : `${picked.length} of ${allIds.length} documents ticked`}
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button disabled={busy || picked.length === 0} onClick={() => onCreate(picked)}>
                    <FilePlus2 />
                    Create contract…
                  </Button>
                  <Button variant="outline" disabled={busy || picked.length === 0} onClick={() => onLink(picked)}>
                    <Link2 />
                    Link to existing contract…
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                <p className="text-xs text-muted-foreground max-sm:w-full">Or put the whole entry aside:</p>
                <Button variant="ghost" size="sm" disabled={busy} title="Comes back when a newer document arrives" onClick={() => onStatus('ended')}>
                  Has ended
                </Button>
                <Button variant="ghost" size="sm" disabled={busy} title="Stays away for good" onClick={() => onStatus('dismissed')}>
                  Not a contract
                </Button>
              </div>
            </div>
          ) : (
            <div className="border-t p-3 sm:px-4">
              <Button variant="outline" disabled={busy} onClick={() => onStatus('open')}>
                <RotateCcw />
                Put back on the list
              </Button>
            </div>
          )}
        </div>
      )}
    </li>
  );
};
