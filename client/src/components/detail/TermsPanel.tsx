import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { t } from '@/i18n';
import { errorText } from '@/i18n/errors';
import { Contract, ContractTerms } from '@/types/contract';
import { useOverview } from '@/hooks/useOverview';
import { formatDate } from '@/lib/dates';
import { checkTerms, cleanTerms, describeDeadline, describeNotice, describeRenewal, hasTerms } from '@/lib/overview';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { FormDialog } from '@/components/overview/FormDialog';
import { TermsFields } from '@/components/overview/TermsFields';
import { Panel } from '@/components/Panel';

interface TermsPanelProps {
  contract: Contract;
  onUpdate: (id: string, updates: Partial<Contract>) => Promise<void>;
}

const TermsDialog = ({ contract, onUpdate, onClose }: TermsPanelProps & { onClose: () => void }) => {
  const [terms, setTerms] = useState<ContractTerms>({ ...contract.terms });
  const [initial] = useState(() => JSON.stringify(terms));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const cleaned = cleanTerms(terms);
    const problem = checkTerms(cleaned);
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      await onUpdate(contract.id, { terms: cleaned });
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? errorText(failure) : t.detail.notSaved);
      setBusy(false);
    }
  };
  return (
    <FormDialog
      title={t.detail.termAndNotice}
      description={t.detail.termsHint}
      submitLabel={t.common.save}
      dirty={JSON.stringify(terms) !== initial}
      busy={busy}
      error={error}
      onSubmit={() => void save()}
      onClose={onClose}
    >
      <TermsFields value={terms} onChange={setTerms} />
    </FormDialog>
  );
};

export const TermsPanel = ({ contract, onUpdate }: TermsPanelProps) => {
  const [editing, setEditing] = useState(false);
  const { data: overview } = useOverview();
  const { terms } = contract;
  const deadline = hasTerms(contract) ? overview?.deadlines.find((d) => d.contractId === contract.id) : undefined;
  const next = deadline && describeDeadline(deadline, terms);
  const rows = [
    [t.terms.rows.end, terms?.termEnd && formatDate(terms.termEnd)],
    [t.terms.rows.notice, describeNotice(terms)],
    [t.terms.rows.renewal, describeRenewal(terms)],
  ].filter(([, value]) => value);

  return (
    <Panel
      title={t.detail.termAndNotice}
      action={
        <Button variant="ghost" size="icon" aria-label={t.detail.editTerms} onClick={() => setEditing(true)}>
          <Pencil />
        </Button>
      }
    >
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t.detail.notKnownYet}</p>
      ) : (
        <div className="space-y-3 text-sm">
          {next && (
            <div>
              <p className={cn('font-medium', next.urgent && 'text-warning')}>{next.title}</p>
              {/* With no fixed term, the rows below say the same. */}
              {next.detail && !deadline?.anyTime && <p className="text-muted-foreground">{next.detail}</p>}
            </div>
          )}
          <dl className="space-y-1">
            {rows.map(([label, value]) => (
              <div key={label} className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2">
                <dt className="text-muted-foreground">{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {editing && <TermsDialog contract={contract} onUpdate={onUpdate} onClose={() => setEditing(false)} />}
    </Panel>
  );
};
