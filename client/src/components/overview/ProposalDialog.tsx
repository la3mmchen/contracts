import { useState } from 'react';
import { AlertTriangle, ArrowRight, ExternalLink, Pencil } from 'lucide-react';
import type { Contract } from '@/types/contract';
import type { Correction, Proposal } from '@/services/overviewService';
import { getCurrencies } from '@/config/currencies';
import { getFrequencyDisplayName } from '@/config/frequencies';
import { getStatusDisplayName } from '@/config/statuses';
import { isGone, useOverviewActions } from '@/hooks/useOverview';
import { toast } from '@/hooks/use-toast';
import { formatPayment, getMonthlyAmount } from '@/lib/cost';
import { formatCurrency } from '@/lib/currencyFormatter';
import { formatDate } from '@/lib/dates';
import { checkTerms, cleanTerms, describeNotice, describeRenewal } from '@/lib/overview';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FormDialog } from './FormDialog';
import { NativeSelect } from './Parts';
import { TermsFields } from './TermsFields';

const TITLES: Record<Proposal['kind'], string> = { price: 'New price?', terms: 'Term and notice period?', ended: 'Has it ended?' };
const FREQUENCIES = ['weekly', 'bi-weekly', 'monthly', 'quarterly', 'yearly'] as const;
const END_STATUSES = ['cancelled', 'terminated', 'closed', 'expired'] as const;

const rowsOf = ({ kind, current, proposed }: Proposal): [label: string, current: string, proposed: string][] => {
  if (kind === 'price') return [['Payment', formatPayment(current), formatPayment(proposed)]];
  if (kind === 'ended') {
    return [
      ['Status', getStatusDisplayName(current.status ?? 'active'), getStatusDisplayName(proposed.status ?? 'cancelled')],
      ['End date', formatDate(current.endDate, 'None'), formatDate(proposed.endDate ?? current.endDate, 'None')],
    ];
  }
  const unknown = 'Not known';
  return [
    ['Term ends', formatDate(current.terms?.termEnd, unknown), formatDate(proposed.terms?.termEnd, unknown)],
    ['Notice', describeNotice(current.terms) ?? unknown, describeNotice(proposed.terms) ?? unknown],
    ['Renewal', describeRenewal(current.terms) ?? unknown, describeRenewal(proposed.terms) ?? unknown],
  ];
};

/** More income is good news, a higher cost is not. */
const PriceChange = ({ proposal, income }: { proposal: Proposal; income: boolean }) => {
  const { current, proposed } = proposal;
  if (!current.amount || current.currency !== proposed.currency) return null;
  const change = getMonthlyAmount(proposed as Contract) - getMonthlyAmount(current as Contract);
  if (Math.abs(change) < 0.005) return <p className="text-sm">No change per month.</p>;
  return (
    <p className={cn('text-sm font-medium', change > 0 === income ? 'text-success' : 'text-warning')}>
      {income ? 'You receive' : 'You pay'} {formatCurrency(Math.abs(change), proposed.currency!)} {change > 0 ? 'more' : 'less'} per month
    </p>
  );
};

interface StepProps {
  proposal: Proposal;
  contractName: string;
  income: boolean;
  /** For example "2 of 7", when several are reviewed one after the other. */
  position: string | null;
  onDone: () => void;
  onClose: () => void;
}

const Step = ({ proposal, contractName, income, position, onDone, onClose }: StepProps) => {
  const { kind, proposed, current } = proposal;
  const { accept, reject } = useOverviewActions();
  const [correcting, setCorrecting] = useState(false);
  const [amount, setAmount] = useState(String(proposed.amount ?? ''));
  const [currency, setCurrency] = useState(proposed.currency ?? 'EUR');
  const [frequency, setFrequency] = useState(proposed.frequency ?? 'monthly');
  const [status, setStatus] = useState(proposed.status ?? 'cancelled');
  const [endDate, setEndDate] = useState((proposed.endDate ?? current.endDate ?? '').slice(0, 10));
  const [terms, setTerms] = useState(proposed.terms ?? {});
  const [invalid, setInvalid] = useState<string | null>(null);

  const fail = (error: Error) => {
    if (!isGone(error)) return;
    toast({ title: 'Nothing was changed', description: 'This suggestion no longer exists. The page has been reloaded.', variant: 'destructive' });
    onClose();
  };
  const readCorrection = (): Correction | string => {
    if (kind === 'price') {
      const value = Number(amount);
      return value > 0 ? { amount: value, currency, frequency } : 'Enter an amount above 0. Whether it is income is set on the contract.';
    }
    if (kind === 'ended') {
      return proposed.endDate && !endDate ? 'Enter the end date.' : { status, ...(endDate && { endDate }) };
    }
    const cleaned = cleanTerms(terms);
    return checkTerms(cleaned) ?? { terms: cleaned };
  };
  const submit = () => {
    const correction = correcting ? readCorrection() : undefined;
    if (typeof correction === 'string') return setInvalid(correction);
    setInvalid(null);
    accept.mutate(
      { proposal, correction },
      {
        onSuccess: () => {
          toast({ title: 'Contract updated', description: contractName });
          onDone();
        },
        onError: fail,
      },
    );
  };

  const problem = accept.error ?? reject.error;
  const busy = accept.isPending || reject.isPending;
  return (
    <FormDialog
      title={`${contractName}: ${TITLES[kind]}`}
      description={`${position ? `${position} · ` : ''}Nothing changes until you accept.`}
      submitLabel={correcting ? 'Save corrected' : 'Accept'}
      busy={busy}
      error={invalid ?? problem?.message}
      onSubmit={submit}
      onClose={onClose}
      extra={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            title="This document will not be used for this suggestion again"
            onClick={() =>
              reject.mutate(proposal.id, {
                onSuccess: () => {
                  toast({ title: 'Rejected', description: `${contractName} was not changed.` });
                  onDone();
                },
                onError: fail,
              })
            }
          >
            Reject
          </Button>
          {!correcting && (
            <Button type="button" variant="outline" disabled={busy} onClick={() => setCorrecting(true)}>
              <Pencil />
              Correct
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        {!proposal.quoteFound && (
          <p role="alert" className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <span>
              <span className="font-medium">Check this in the document.</span> The quoted sentence is not in it word for word, so the AI may have
              made a mistake.
            </span>
          </p>
        )}

        {!correcting && (
          <>
            <dl className="divide-y rounded-md border text-sm">
              {rowsOf(proposal).map(([label, before, after]) => (
                <div key={label} className="px-3 py-2">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="mt-0.5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                    <span className="break-words">
                      <span className="sr-only">Now: </span>
                      {before}
                    </span>
                    <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden />
                    <span className={cn('break-words', before === after ? 'text-muted-foreground' : 'font-semibold')}>
                      <span className="sr-only">New: </span>
                      {before === after ? 'No change' : after}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
            {kind === 'price' && (
              <div className="space-y-1">
                <PriceChange proposal={proposal} income={income} />
                <p className="text-sm text-muted-foreground">
                  {[
                    proposal.validFrom && `Valid from ${formatDate(proposal.validFrom)}.`,
                    !!proposal.previousAmount && `Old price in the document: ${formatCurrency(proposal.previousAmount, proposed.currency ?? 'EUR')}.`,
                  ]
                    .filter(Boolean)
                    .join(' ')}
                </p>
              </div>
            )}
          </>
        )}

        {correcting && kind === 'price' && (
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="proposal-amount">Amount</Label>
              <Input id="proposal-amount" type="number" inputMode="decimal" step="0.01" min="0" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="proposal-currency">Currency</Label>
              <NativeSelect id="proposal-currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {[...new Set([...getCurrencies(), currency])].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="proposal-frequency">Billed</Label>
              <NativeSelect id="proposal-frequency" value={frequency} onChange={(e) => setFrequency(e.target.value as Contract['frequency'])}>
                {FREQUENCIES.map((f) => (
                  <option key={f} value={f}>
                    {getFrequencyDisplayName(f)}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>
        )}
        {correcting && kind === 'ended' && (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="proposal-status">Status</Label>
              <NativeSelect id="proposal-status" value={status} onChange={(e) => setStatus(e.target.value as Contract['status'])}>
                {END_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {getStatusDisplayName(s)}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="proposal-end">End date</Label>
              <Input id="proposal-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
          </div>
        )}
        {correcting && kind === 'terms' && <TermsFields value={terms} onChange={setTerms} />}

        <div className="space-y-2 text-sm">
          {proposal.quote && <blockquote className="break-words border-l-2 pl-3 italic">“{proposal.quote}”</blockquote>}
          <a
            href={proposal.paperlessUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex max-w-full items-center gap-1.5 py-1 text-primary hover:underline"
          >
            <span className="min-w-0 break-words">
              {proposal.documentTitle}, {formatDate(proposal.documentDate)}
            </span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
          </a>
          {!proposal.linkConfirmed && (
            <p className="text-muted-foreground">This document is only a suggestion for this contract so far. Accepting also links it.</p>
          )}
        </div>
      </div>
    </FormDialog>
  );
};

interface ProposalDialogProps {
  /** Reviewed one after the other. */
  queue: Proposal[];
  nameOf: (contractId: string) => string;
  isIncomeContract: (contractId: string) => boolean;
  onClose: () => void;
}

export const ProposalDialog = ({ queue, nameOf, isIncomeContract, onClose }: ProposalDialogProps) => {
  const [index, setIndex] = useState(0);
  const proposal = queue[index];
  return (
    <Step
      key={proposal.id}
      proposal={proposal}
      contractName={nameOf(proposal.contractId)}
      income={isIncomeContract(proposal.contractId)}
      position={queue.length > 1 ? `${index + 1} of ${queue.length}` : null}
      onDone={() => (index + 1 < queue.length ? setIndex(index + 1) : onClose())}
      onClose={onClose}
    />
  );
};
