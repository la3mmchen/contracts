import { Fragment, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Check, ChevronDown, ExternalLink, HelpCircle, Minus, Plus, Settings2, Users, type LucideIcon } from 'lucide-react';
import type { Contract } from '@/types/contract';
import type { CellMark, CoverageCell, NeedRow, Overview } from '@/services/overviewService';
import { CELL_LABELS, describeCell, IMPORTANCE_LABELS } from '@/lib/overview';
import { plural } from '@/lib/matching';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Panel } from '@/components/Panel';
import { ContractLink, ContractLinks, Disclosure } from './Parts';

const LOOKS: Record<CoverageCell['status'], { icon: LucideIcon; className: string }> = {
  covered: { icon: Check, className: 'text-success' },
  shared: { icon: Users, className: 'text-success' },
  'to-confirm': { icon: HelpCircle, className: 'text-info' },
  elsewhere: { icon: ExternalLink, className: 'text-muted-foreground' },
  'not-needed': { icon: Minus, className: 'text-muted-foreground' },
  gap: { icon: AlertCircle, className: 'font-medium text-warning' },
  none: { icon: Minus, className: 'text-muted-foreground' },
};

interface CellProps {
  need: NeedRow;
  cell: CoverageCell;
  onOpen: () => void;
  showPerson?: boolean;
}

/** One clear contract: go there directly. Everything else needs a word of explanation first. */
const Cell = ({ need, cell, onOpen, showPerson }: CellProps) => {
  const { icon: Icon, className } = LOOKS[cell.status];
  const isDirect = (cell.status === 'covered' || cell.status === 'shared') && cell.contractIds.length === 1;
  const classes = cn('inline-flex min-h-9 items-center gap-1.5 rounded px-2 text-left text-sm hover:bg-accent max-lg:min-h-10', className);
  const content = (
    <>
      <Icon className="h-4 w-4 shrink-0" aria-hidden />
      {showPerson && cell.person && <span className="text-foreground">{cell.person}:</span>}
      {CELL_LABELS[cell.status]}
      <span className="sr-only">
        , {need.label}
        {!showPerson && cell.person ? `, ${cell.person}` : ''}
      </span>
    </>
  );
  return isDirect ? (
    <ContractLink id={cell.contractIds[0]} className={cn(classes, 'hover:no-underline')}>
      {content}
    </ContractLink>
  ) : (
    <button type="button" className={classes} onClick={onOpen}>
      {content}
    </button>
  );
};

const MissingHint = ({ count }: { count: number }) =>
  count > 0 ? (
    <Link to="/missing-contracts" className="block py-0.5 text-xs text-primary hover:underline">
      {plural(count, 'possible contract')} found
    </Link>
  ) : null;

/** What needs a look comes first; the rest is one short sentence. */
const summarize = (row: NeedRow): { text: string; tone: string }[] => {
  const by = (status: CoverageCell['status']) => row.cells.filter((c) => c.status === status);
  const parts = (['gap', 'to-confirm'] as const).flatMap((status) => {
    const cells = by(status);
    if (cells.length === 0) return [];
    const names = cells.every((c) => c.person) && cells.length < row.cells.length ? `: ${cells.map((c) => c.person).join(', ')}` : '';
    return [{ text: `${CELL_LABELS[status]}${names}`, tone: LOOKS[status].className }];
  });
  if (parts.length > 0) return parts;
  if (by('none').length === row.cells.length) return [{ text: 'None', tone: 'text-muted-foreground' }];
  const first = row.cells[0]?.status;
  if (first && by(first).length === row.cells.length) return [{ text: CELL_LABELS[first], tone: LOOKS[first].className }];
  const covered = by('covered').length + by('shared').length;
  return [{ text: `${covered} of ${row.cells.length} covered`, tone: 'text-muted-foreground' }];
};

const PhoneNeed = ({ row, onOpen }: { row: NeedRow; onOpen: (cell: CoverageCell) => void }) => {
  const [open, setOpen] = useState(false);
  if (row.cells.length === 1) {
    return (
      <li className="flex items-center justify-between gap-2 py-1">
        <span className="min-w-0 break-words text-sm">
          {row.label}
          <MissingHint count={row.missingCandidateIds.length} />
        </span>
        <Cell need={row} cell={row.cells[0]} onOpen={() => onOpen(row.cells[0])} />
      </li>
    );
  }
  return (
    <li className="py-1">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-10 w-full items-center gap-2 text-left text-sm">
        <span className="min-w-0 flex-1 break-words">
          {row.label}
          {!open &&
            summarize(row).map(({ text, tone }) => (
              <span key={text} className={cn('block text-xs', tone)}>
                {text}
              </span>
            ))}
        </span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      <MissingHint count={row.missingCandidateIds.length} />
      {open && (
        <ul className="-ml-2 pb-1">
          {row.cells.map((cell) => (
            <li key={cell.person}>
              <Cell need={row} cell={cell} showPerson onOpen={() => onOpen(cell)} />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
};

interface CellDialogProps {
  need: NeedRow;
  cell: CoverageCell;
  contracts: Contract[];
  onMark: (mark: CellMark | null) => void;
  onAdd: () => void;
  onConfirm: (contractIds: string[]) => void;
  onClose: () => void;
}

const CellDialog = ({ need, cell, contracts, onMark, onAdd, onConfirm, onClose }: CellDialogProps) => {
  const unconfirmed = cell.contractIds.filter((id) => contracts.find((c) => c.id === id)?.needs === undefined);
  const isMarked = cell.status === 'elsewhere' || cell.status === 'not-needed';
  const isCovered = cell.status === 'covered' || cell.status === 'shared';
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <div className="space-y-1.5 pr-6">
          <DialogTitle className="break-words leading-snug">
            {need.label}
            {cell.person && ` · ${cell.person}`}
          </DialogTitle>
          <DialogDescription>{describeCell(need, cell)}</DialogDescription>
        </div>
        {cell.contractIds.length > 0 && <ContractLinks ids={cell.contractIds} contracts={contracts} />}
        {need.missingCandidateIds.length > 0 && !isCovered && (
          <p className="text-sm">
            Your documents may contain a fitting contract.{' '}
            <Link to="/missing-contracts" className="font-medium text-primary hover:underline">
              Look at missing contracts
            </Link>
          </p>
        )}
        {!isCovered && (
          <div className="flex flex-wrap gap-2">
            {unconfirmed.length > 0 && <Button onClick={() => onConfirm(unconfirmed)}>Confirm…</Button>}
            {isMarked ? (
              <Button variant="outline" onClick={() => onMark(null)}>
                Remove this mark
              </Button>
            ) : (
              <>
                <Button variant="outline" onClick={() => onMark('not-needed')}>
                  Not needed
                </Button>
                <Button variant="outline" onClick={() => onMark('elsewhere')}>
                  Covered elsewhere
                </Button>
              </>
            )}
            <Button variant="outline" onClick={onAdd}>
              <Plus />
              Add contract
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

interface CoverageProps {
  coverage: Overview['coverage'];
  contracts: Contract[];
  /** Active contracts that nobody, not even the AI, has sorted yet. */
  unsorted: string[];
  onMark: (need: NeedRow, cell: CoverageCell, mark: CellMark | null) => void;
  onAdd: (need: NeedRow, cell: CoverageCell) => void;
  onConfirm: (contractIds?: string[]) => void;
  onSettings: () => void;
}

export const CoverageSection = ({ coverage, contracts, unsorted, onMark, onAdd, onConfirm, onSettings }: CoverageProps) => {
  const [showOptional, setShowOptional] = useState(false);
  const [showAnyway, setShowAnyway] = useState(false);
  const [selected, setSelected] = useState<{ need: NeedRow; cell: CoverageCell } | null>(null);

  const isEmpty = (row: NeedRow) => row.missingCandidateIds.length === 0 && row.cells.every((c) => c.status === 'none');
  const hidden = coverage.needs.filter(isEmpty).length;
  const rows = showOptional ? coverage.needs : coverage.needs.filter((row) => !isEmpty(row));
  const groups = [...new Set(rows.map((row) => row.group))].map((name) => ({ name, rows: rows.filter((row) => row.group === name) }));
  const persons = coverage.people.filter((p) => !p.shared);
  const active = contracts.filter((c) => c.status === 'active').length;
  // Without any sorted contract everything would look like a gap.
  const nothingSorted = active > 0 && unsorted.length >= active;

  let body: ReactNode;
  if (nothingSorted && !showAnyway) {
    body = (
      <div className="space-y-3 p-4 text-sm">
        <p>It is not known yet what your contracts cover, so everything would look like a gap. Run the analysis to get suggestions, or sort them yourself.</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" className="max-md:h-10" onClick={() => onConfirm()}>
            Sort contracts myself
          </Button>
          <Button size="sm" variant="ghost" className="max-md:h-10" onClick={() => setShowAnyway(true)}>
            Show anyway
          </Button>
        </div>
      </div>
    );
  } else {
    body = (
      <>
        <p className="px-4 pt-3 text-sm">
          <span className="font-medium">{plural(coverage.gaps, 'gap')}</span>
          {coverage.toConfirm > 0 && `, ${coverage.toConfirm} to confirm`}, {coverage.covered} fine.{' '}
          <span className="text-muted-foreground">Optional needs do not count.</span>
        </p>
        {unsorted.length > 0 && (
          <p className="px-4 pt-1 text-sm text-muted-foreground">
            {plural(unsorted.length, 'contract')} {unsorted.length === 1 ? 'is' : 'are'} not sorted yet, so a gap may be wrong.{' '}
            <button type="button" className="font-medium text-primary hover:underline" onClick={() => onConfirm(unsorted)}>
              Sort them
            </button>
          </p>
        )}

        <div className="hidden overflow-x-auto px-4 pt-2 lg:block">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3 font-normal">Need</th>
                {persons.length === 0 && <th className="py-2 font-normal">Household</th>}
                {persons.map((p) => (
                  <th key={p.name} className="px-2 py-2 font-normal">
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map((group) => (
                <Fragment key={group.name}>
                  <tr>
                    <th colSpan={Math.max(persons.length, 1) + 1} className="border-t pb-1 pt-3 text-left text-xs font-semibold text-primary">
                      {group.name}
                    </th>
                  </tr>
                  {group.rows.map((row) => (
                    <tr key={row.id} className="border-t">
                      <th scope="row" className="py-1.5 pr-3 text-left font-normal">
                        {row.label}
                        {row.importance === 'optional' && <span className="text-xs text-muted-foreground"> · {IMPORTANCE_LABELS.optional}</span>}
                        <MissingHint count={row.missingCandidateIds.length} />
                      </th>
                      {row.scope === 'household' ? (
                        <td colSpan={Math.max(persons.length, 1)}>
                          <span className="flex items-center gap-1">
                            <Cell need={row} cell={row.cells[0]} onOpen={() => setSelected({ need: row, cell: row.cells[0] })} />
                            <span className="text-xs text-muted-foreground">for the household</span>
                          </span>
                        </td>
                      ) : (
                        row.cells.map((cell) => (
                          <td key={cell.person}>
                            <Cell need={row} cell={cell} onOpen={() => setSelected({ need: row, cell })} />
                          </td>
                        ))
                      )}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>

        <div className="space-y-3 px-4 pt-3 lg:hidden">
          {groups.map((group) => (
            <section key={group.name}>
              <h3 className="text-xs font-semibold text-primary">{group.name}</h3>
              <ul className="divide-y">
                {group.rows.map((row) => (
                  <PhoneNeed key={row.id} row={row} onOpen={(cell) => setSelected({ need: row, cell })} />
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="mt-2 border-t px-4">
          {hidden > 0 && (
            <button type="button" className="min-h-10 text-sm font-medium text-primary hover:underline" onClick={() => setShowOptional(!showOptional)}>
              {showOptional ? 'Hide optional needs without a contract' : `Show ${plural(hidden, 'optional need')} without a contract`}
            </button>
          )}
          {coverage.otherContractIds.length > 0 && (
            <Disclosure title={`${plural(coverage.otherContractIds.length, 'active contract')} with none of these needs`}>
              <ContractLinks ids={coverage.otherContractIds} contracts={contracts} />
            </Disclosure>
          )}
        </div>
      </>
    );
  }

  const close = () => setSelected(null);
  return (
    <Panel
      title="Who is covered for what"
      flush
      action={
        <Button variant="ghost" size="sm" onClick={onSettings}>
          <Settings2 />
          Needs and people
        </Button>
      }
    >
      {body}
      {selected && (
        <CellDialog
          {...selected}
          contracts={contracts}
          onClose={close}
          onMark={(mark) => {
            onMark(selected.need, selected.cell, mark);
            close();
          }}
          onAdd={() => {
            onAdd(selected.need, selected.cell);
            close();
          }}
          onConfirm={(ids) => {
            onConfirm(ids);
            close();
          }}
        />
      )}
    </Panel>
  );
};
