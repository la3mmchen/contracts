import { Link } from 'react-router-dom';
import { ExternalLink, Pencil } from 'lucide-react';
import { t } from '@/i18n';
import { errorText } from '@/i18n/errors';
import type { Contract } from '@/types/contract';
import type { Need, Proposal } from '@/services/overviewService';
import { getStatusDisplayName } from '@/config/statuses';
import { useContractDialogs } from '@/contexts/ContractDialogsContext';
import { useContracts } from '@/contexts/ContractsContext';
import { useOverviewActions } from '@/hooks/useOverview';
import { toast } from '@/hooks/use-toast';
import { formatPayment, isIncome } from '@/lib/cost';
import { formatDate } from '@/lib/dates';
import type { ContractLine, Double } from '@/lib/folder';
import { describeDeadline, describeNotice } from '@/lib/overview';
import { NativeSelect } from '@/components/overview/Parts';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { FolderDocuments } from './FolderDocuments';
import { Question } from './Question';

const askAbout = ({ kind, current, proposed }: Proposal): string => {
  const { questions } = t.folder;
  if (kind === 'price') return questions.price(formatPayment(proposed), current.amount ? formatPayment(current) : null);
  if (kind === 'ended') {
    const date = proposed.endDate ?? current.endDate;
    return questions.ended(date ? formatDate(date) : null);
  }
  return questions.terms(describeNotice(proposed.terms), proposed.terms?.termEnd ? formatDate(proposed.terms.termEnd) : null);
};

interface ContractSheetProps {
  contract: Contract;
  /** The same contract in every area it stands in. Empty: it has ended. */
  lines: ContractLine[];
  needs: Need[];
  isUnsorted: boolean;
  nameOf: (contractId: string) => string;
  onAcceptDouble: (double: Double) => void;
  onOpen: (contractId: string) => void;
  onClose: () => void;
}

export const ContractSheet = ({ contract, lines, needs, isUnsorted, nameOf, onAcceptDouble, onOpen, onClose }: ContractSheetProps) => {
  const { updateContract } = useContracts();
  const { openEdit } = useContractDialogs();
  const { accept, reject, classify, dismiss } = useOverviewActions();
  const line = lines[0];
  const doubles = lines.flatMap((l) => l.double ?? []);
  const deadline = line?.deadline && describeDeadline(line.deadline, contract.terms);
  const { email, phone, website } = contract.contactInfo ?? {};
  const onError = (error: Error) => toast({ title: t.overview.nothingChanged, description: errorText(error), variant: 'destructive' });
  const busy = accept.isPending || reject.isPending || dismiss.isPending || classify.isPending;
  // The context shows the error itself.
  const save = (updates: Partial<Contract>) => void updateContract(contract.id, updates).catch(() => undefined);

  const facts = [
    [t.folder.persons, line?.persons],
    [isIncome(contract) ? t.money.income : t.folder.cost, !!contract.amount && formatPayment(contract)],
    [t.folder.cancelling, deadline && <>{deadline.title}{deadline.detail && <span className="block text-muted-foreground">{deadline.detail}</span>}</>],
    [t.fields.startDate, contract.startDate && formatDate(contract.startDate)],
    [t.fields.endDate, contract.endDate && formatDate(contract.endDate)],
    [t.fields.status, contract.status !== 'active' && getStatusDisplayName(contract.status)],
    [t.folder.number, contract.reference],
    [t.fields.phone, phone && <a className="text-primary hover:underline" href={`tel:${phone}`}>{phone}</a>],
    [t.fields.email, email && <a className="text-primary hover:underline" href={`mailto:${email}`}>{email}</a>],
    [t.fields.website, website && /^https?:/i.test(website) && <a className="text-primary hover:underline" href={website} target="_blank" rel="noopener noreferrer">{website}</a>],
    [t.fields.notes, contract.notes && <span className="whitespace-pre-line">{contract.notes}</span>],
  ].filter(([, value]) => value);

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-lg">
        <div className="border-b px-5 py-4 pr-12">
          <SheetTitle className="break-words leading-snug">{contract.name}</SheetTitle>
          <SheetDescription>{contract.company}</SheetDescription>
        </div>
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {isUnsorted && (
            <section className="space-y-2">
              <Label htmlFor="folder-need">{t.folder.sortQuestion}</Label>
              <NativeSelect
                id="folder-need"
                value=""
                disabled={busy}
                onChange={(e) => {
                  const { value } = e.target;
                  if (!value) return;
                  classify.mutate(
                    [{ contractId: contract.id, needs: value === 'none' ? [] : [value], coveredPersons: contract.coveredPersons ?? [] }],
                    { onSuccess: () => toast({ title: t.folder.sorted, description: contract.name }), onError },
                  );
                }}
              >
                <option value="">{t.folder.choose}</option>
                {[...new Set(needs.map((n) => n.group))].map((group) => (
                  <optgroup key={group} label={group}>
                    {needs.filter((n) => n.group === group).map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
                <option value="none">{t.folder.noneOfThese}</option>
              </NativeSelect>
            </section>
          )}

          {line?.proposals.map((proposal) => (
            <Question
              key={proposal.id}
              text={askAbout(proposal)}
              yes={t.folder.questions.yesChange}
              no={t.folder.questions.noChange}
              busy={busy}
              onYes={() => accept.mutate({ proposal }, { onSuccess: () => toast({ title: t.proposal.updated, description: contract.name }), onError })}
              onNo={() => reject.mutate(proposal.id, { onSuccess: () => toast({ title: t.folder.questions.kept, description: contract.name }), onError })}
            >
              <p className="text-muted-foreground">
                {t.folder.questions.source}{' '}
                <a href={proposal.paperlessUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                  {proposal.documentTitle}, {formatDate(proposal.documentDate)}
                  <ExternalLink className="ml-1 inline h-3 w-3" aria-label={t.common.opensInPaperless} />
                </a>
                {!proposal.quoteFound && ` ${t.folder.questions.unsure}`}
              </p>
            </Question>
          ))}

          {line?.ended && (
            <Question
              text={line.ended === 'end-date' ? t.folder.questions.endDatePassed(formatDate(contract.endDate)) : t.folder.questions.silent}
              yes={t.folder.questions.stillRunning}
              no={t.folder.questions.isOver}
              busy={busy}
              onYes={() => {
                if (line.ended === 'end-date') save({ endDate: '' });
                else if (line.silentId) dismiss.mutate({ id: line.silentId, dismissed: true });
              }}
              onNo={() => save({ status: 'terminated' })}
            />
          )}

          {doubles.map((double) => {
            const others = double.contractIds.filter((id) => id !== contract.id);
            return (
              <Question
                key={double.key}
                text={t.folder.questions.double(double.need.label, double.persons.join(', '), others.map(nameOf).join(', '))}
                yes={t.folder.questions.keepBoth}
                no={t.folder.questions.lookAtOther}
                onYes={() => onAcceptDouble(double)}
                onNo={() => onOpen(others[0])}
              />
            );
          })}

          <dl className="space-y-2.5 text-sm">
            {facts.map(([label, value]) => (
              <div key={String(label)} className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="break-words">{value}</dd>
              </div>
            ))}
          </dl>

          <FolderDocuments contract={contract} />
        </div>
        <div className="pb-safe flex flex-wrap items-center gap-2 border-t px-5 py-3">
          <Button variant="outline" size="sm" className="max-md:h-10" onClick={() => openEdit(contract)}>
            <Pencil />
            {t.folder.edit}
          </Button>
          <Button variant="ghost" size="sm" className="max-md:h-10" asChild>
            <Link to={`/contract/${contract.id}`} state={{ from: 'folder' }}>{t.folder.allDetails}</Link>
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
};
