import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { t } from '@/i18n';
import { Contract } from '@/types/contract';
import { useOverview } from '@/hooks/useOverview';
import { fromAssignment, fromContract, type ClassifyEntry } from '@/lib/classify';
import { isSharedPerson } from '@/lib/overview';
import { Button } from '@/components/ui/button';
import { ClassifyDialog } from '@/components/overview/ClassifyDialog';
import { Panel } from '@/components/Panel';

/** What the contract covers and for whom. Hidden on a server without the overview. */
export const CoversPanel = ({ contract }: { contract: Contract }) => {
  const { data: overview } = useOverview();
  const [entry, setEntry] = useState<ClassifyEntry | null>(null);
  if (!overview) return null;
  const { needs, people } = overview.coverage;
  const confirmed = contract.needs !== undefined;
  const assignment = confirmed ? undefined : overview.assignments.find((a) => a.contractId === contract.id);
  const ids = contract.needs ?? (assignment?.analysed ? assignment.needs : []);
  const labels = ids.flatMap((id) => needs.find((n) => n.id === id)?.label ?? []);
  const covered = isSharedPerson(people, contract.familyMember)
    ? t.detail.everyone
    : [contract.familyMember, ...(contract.coveredPersons ?? [])].filter(Boolean).join(', ');

  return (
    <Panel
      title={t.detail.covers}
      action={
        <Button
          variant="ghost"
          size="icon"
          aria-label={t.detail.editCovers}
          onClick={() => setEntry(assignment ? fromAssignment(assignment, contract, people) : fromContract(contract))}
        >
          <Pencil />
        </Button>
      }
    >
      <div className="text-sm">
        {confirmed || assignment?.analysed ? (
          <>
            <p>{labels.length > 0 ? labels.join(', ') : t.detail.coversNothing}</p>
            {labels.length > 0 && <p className="text-muted-foreground">{t.detail.coversFor(covered)}</p>}
            {!confirmed && <p className="mt-1 text-info">{t.detail.coversSuggested}</p>}
          </>
        ) : (
          <p className="text-muted-foreground">{t.detail.notKnownYet}</p>
        )}
      </div>
      {entry && <ClassifyDialog entries={[entry]} needs={needs} people={people} onClose={() => setEntry(null)} />}
    </Panel>
  );
};
