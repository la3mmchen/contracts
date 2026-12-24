import { useMemo, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { t } from '@/i18n';
import { errorText } from '@/i18n/errors';
import type { Classification, Direction, Need, Person } from '@/services/overviewService';
import { useOverviewActions } from '@/hooks/useOverview';
import { toast } from '@/hooks/use-toast';
import type { ClassifyEntry } from '@/lib/classify';
import { isSharedPerson, otherPeople, samePerson } from '@/lib/overview';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FormDialog } from './FormDialog';
import { Choice, NativeSelect } from './Parts';

interface RowState extends ClassifyEntry {
  include: boolean;
}

interface RowProps {
  row: RowState;
  needs: Need[];
  people: Person[];
  alwaysOpen: boolean;
  onChange: (patch: Partial<RowState>) => void;
}

const Row = ({ row, needs, people, alwaysOpen, onChange }: RowProps) => {
  const [expanded, setExpanded] = useState(false);
  const open = alwaysOpen || expanded;
  const labelOf = (id: string) => needs.find((n) => n.id === id)?.label ?? id;
  const shared = isSharedPerson(people, row.person);
  const others = otherPeople(people, row.person);
  // Names from before that are no longer in the list stay visible.
  const names = [...others, ...row.coveredPersons.filter((name) => !others.some((o) => samePerson(o, name)))];
  const covers = (name: string) => row.coveredPersons.some((c) => samePerson(c, name));
  const edit = (patch: Partial<RowState>) => onChange({ ...patch, include: true });
  const untouched = !row.known && !row.include;

  const summary = untouched
    ? t.classify.notLookedAt
    : [
        row.needs.length > 0 ? row.needs.map(labelOf).join(', ') : t.classify.noNeeds,
        !shared && row.coveredPersons.length > 0 && t.classify.alsoCovers(row.coveredPersons.join(', ')),
        row.direction === 'income' && t.classify.income,
      ]
        .filter(Boolean)
        .join(' · ');

  return (
    <li className="py-1.5">
      {!alwaysOpen && (
        <div className="flex items-center gap-3">
          <Checkbox checked={row.include} onCheckedChange={(next) => onChange({ include: next === true })} aria-label={t.classify.saveNamed(row.name)} />
          <button type="button" aria-expanded={open} onClick={() => setExpanded(!expanded)} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left text-sm">
            <span className="min-w-0 flex-1">
              <span className="block break-words font-medium">
                {row.name}
                {row.person && <span className="font-normal text-muted-foreground"> · {row.person}</span>}
              </span>
              <span className="block break-words text-muted-foreground">{summary}</span>
            </span>
            <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
          </button>
        </div>
      )}
      {open && (
        <div className={cn('space-y-4 text-sm', !alwaysOpen && 'pb-3 pl-7 pt-1')}>
          <div className="space-y-2">
            <p className="font-medium">{t.classify.what}</p>
            {row.needs.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {row.needs.map((id) => (
                  <li key={id} className="flex items-center rounded border bg-muted pl-2">
                    {labelOf(id)}
                    <button
                      type="button"
                      className="p-2 text-muted-foreground hover:text-foreground"
                      aria-label={t.common.removeNamed(labelOf(id))}
                      onClick={() => edit({ needs: row.needs.filter((n) => n !== id) })}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <NativeSelect aria-label={t.classify.addNeedTo(row.name)} value="" onChange={(e) => e.target.value && edit({ needs: [...row.needs, e.target.value] })}>
              <option value="">{row.needs.length > 0 ? t.classify.addAnother : t.classify.addFirst}</option>
              {[...new Set(needs.map((n) => n.group))].map((group) => (
                <optgroup key={group} label={group}>
                  {needs
                    .filter((n) => n.group === group && !row.needs.includes(n.id))
                    .map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.label}
                      </option>
                    ))}
                </optgroup>
              ))}
            </NativeSelect>
          </div>

          {shared ? (
            <p className="text-muted-foreground">{t.classify.everyone(row.person)}</p>
          ) : (
            names.length > 0 && (
              <fieldset>
                <legend className="font-medium">{t.classify.whoElse(row.person)}</legend>
                <div className="flex flex-wrap gap-x-5">
                  {names.map((name) => (
                    <label key={name} className="flex min-h-10 cursor-pointer items-center gap-2">
                      <Checkbox
                        checked={covers(name)}
                        onCheckedChange={(next) =>
                          edit({
                            coveredPersons: next === true ? [...row.coveredPersons, name] : row.coveredPersons.filter((c) => !samePerson(c, name)),
                          })
                        }
                      />
                      {name}
                    </label>
                  ))}
                </div>
              </fieldset>
            )
          )}

          <div className="space-y-2">
            <p className="font-medium">{t.classify.whichWay}</p>
            <Choice<Direction>
              label={t.fields.direction}
              value={row.direction}
              onChange={(direction) => edit({ direction })}
              options={[
                { value: 'expense', label: t.classify.iPay },
                { value: 'income', label: t.classify.iReceive },
              ]}
            />
          </div>
        </div>
      )}
    </li>
  );
};

interface ClassifyDialogProps {
  entries: ClassifyEntry[];
  needs: Need[];
  people: Person[];
  onClose: () => void;
}

export const ClassifyDialog = ({ entries, needs, people, onClose }: ClassifyDialogProps) => {
  const { classify } = useOverviewActions();
  // Read once: the list must not change while it is being edited.
  const [rows, setRows] = useState<RowState[]>(() => entries.map((entry) => ({ ...entry, include: entry.known })));
  const [initial] = useState(() => JSON.stringify(rows));
  const dirty = useMemo(() => JSON.stringify(rows) !== initial, [rows, initial]);
  const single = rows.length === 1;
  const included = rows.filter((row) => row.include);
  const groups = [
    { title: t.classify.suggested, rows: rows.filter((r) => r.known) },
    { title: t.classify.notLookedAtGroup, rows: rows.filter((r) => !r.known) },
  ].filter((g) => g.rows.length > 0);

  const update = (id: string, patch: Partial<RowState>) => setRows((prev) => prev.map((r) => (r.contractId === id ? { ...r, ...patch } : r)));
  const save = () => {
    const knownNeeds = new Set(needs.map((n) => n.id));
    const items: Classification[] = included.map((row) => ({
      contractId: row.contractId,
      needs: row.needs.filter((id) => knownNeeds.has(id)),
      coveredPersons: row.coveredPersons,
      ...(row.direction && { direction: row.direction }),
    }));
    classify.mutate(items, {
      onSuccess: ({ saved, missing }) => {
        toast({
          title: t.classify.confirmed(saved.length),
          description: missing.length > 0 ? t.classify.gone(missing.length) : undefined,
        });
        onClose();
      },
    });
  };

  return (
    <FormDialog
      large={!single}
      title={single ? t.classify.titleOne(rows[0].name) : t.classify.title}
      description={
        single
          ? t.classify.textOne
          : t.classify.text
      }
      submitLabel={single ? t.common.save : t.classify.confirm(included.length)}
      canSubmit={single || included.length > 0}
      busy={classify.isPending}
      dirty={dirty}
      error={errorText(classify.error)}
      onSubmit={save}
      onClose={onClose}
    >
      {groups.map((group) => (
        <section key={group.title} className="mb-4 last:mb-0">
          {!single && <h3 className="pb-1 text-xs font-semibold text-primary">{group.title}</h3>}
          <ul className="divide-y">
            {group.rows.map((row) => (
              <Row
                key={row.contractId}
                row={row}
                needs={needs}
                people={people}
                alwaysOpen={single}
                onChange={(patch) => update(row.contractId, patch)}
              />
            ))}
          </ul>
        </section>
      ))}
    </FormDialog>
  );
};
