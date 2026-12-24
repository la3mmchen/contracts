import { useState } from 'react';
import type { Contract } from '@/types/contract';
import type { Deadline } from '@/services/overviewService';
import { describeDeadline } from '@/lib/overview';
import { plural } from '@/lib/matching';
import { cn } from '@/lib/utils';
import { Panel } from '@/components/Panel';
import { ContractLink } from './Parts';

const PREVIEW = 5;

export const DeadlineSection = ({ deadlines, contracts }: { deadlines: Deadline[]; contracts: Contract[] }) => {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? deadlines : deadlines.slice(0, PREVIEW);
  const unknown = contracts.filter((c) => c.status === 'active' && !deadlines.some((d) => d.contractId === c.id)).length;
  return (
    <Panel title="Next chances to cancel" flush>
      <ul className="divide-y">
        {visible.map((deadline) => {
          const { title, detail, urgent } = describeDeadline(deadline, contracts.find((c) => c.id === deadline.contractId)?.terms);
          return (
            <li key={deadline.contractId} className="px-4 py-2.5 text-sm">
              <ContractLink id={deadline.contractId} className="break-words font-medium">
                {deadline.contractName}
              </ContractLink>
              <p className={cn('break-words', urgent ? 'font-medium text-warning' : 'text-foreground')}>{title}</p>
              {detail && <p className="break-words text-muted-foreground">{detail}</p>}
            </li>
          );
        })}
      </ul>
      {deadlines.length > PREVIEW && (
        <button
          type="button"
          className="min-h-11 w-full border-t px-4 text-left text-sm font-medium text-primary hover:bg-accent/60"
          onClick={() => setShowAll(!showAll)}
        >
          {showAll ? 'Show fewer' : `Show all ${deadlines.length}`}
        </button>
      )}
      {unknown > 0 && (
        <p className={cn('px-4 py-3 text-sm text-muted-foreground', deadlines.length > 0 && 'border-t')}>
          The notice period of {plural(unknown, 'active contract')} is not known. You can enter it on the contract page.
        </p>
      )}
    </Panel>
  );
};
