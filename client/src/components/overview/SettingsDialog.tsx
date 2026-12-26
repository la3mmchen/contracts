import { useState } from 'react';
import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import { t } from '@/i18n';
import { errorText } from '@/i18n/errors';
import type { Contract } from '@/types/contract';
import type { Need, OverviewSettings, Person, PersonType } from '@/services/overviewService';
import { useOverviewActions } from '@/hooks/useOverview';
import { toast } from '@/hooks/use-toast';
import { samePerson, slugify } from '@/lib/overview';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FormDialog } from './FormDialog';
import { Choice, NativeSelect } from './Parts';

type PersonRow = Person & { key: number; fixed: boolean };

interface NeedEditorProps {
  need: Need;
  groups: string[];
  open: boolean;
  onToggle: () => void;
  onChange: (patch: Partial<Need>) => void;
  onRemove: () => void;
}

const NeedEditor = ({ need, groups, open, onToggle, onChange, onRemove }: NeedEditorProps) => (
  <li className="py-1">
    <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-h-11 w-full items-center gap-2 text-left text-sm">
      <span className="min-w-0 flex-1">
        <span className="block break-words font-medium">{need.label || t.settings.newNeed}</span>
        <span className="block text-xs text-muted-foreground">
          {need.group || t.settings.noGroup} · {t.overview.importance[need.importance]}, {need.scope === 'person' ? t.settings.forEach : t.settings.forHousehold}
        </span>
      </span>
      <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
    </button>
    {open && (
      <div className="grid gap-3 pb-3 pt-1 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`need-label-${need.id}`}>{t.fields.name}</Label>
          <Input id={`need-label-${need.id}`} maxLength={100} value={need.label} onChange={(e) => onChange({ label: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`need-group-${need.id}`}>{t.settings.group}</Label>
          <Input id={`need-group-${need.id}`} maxLength={100} list="need-groups" value={need.group} onChange={(e) => onChange({ group: e.target.value })} />
          <datalist id="need-groups">
            {groups.map((group) => (
              <option key={group} value={group} />
            ))}
          </datalist>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`need-importance-${need.id}`}>{t.settings.importance}</Label>
          <NativeSelect
            id={`need-importance-${need.id}`}
            value={need.importance}
            onChange={(e) => onChange({ importance: e.target.value as Need['importance'] })}
          >
            <option value="essential">{t.settings.essential}</option>
            <option value="recommended">{t.settings.recommended}</option>
            <option value="optional">{t.settings.optional}</option>
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`need-scope-${need.id}`}>{t.settings.needed}</Label>
          <NativeSelect id={`need-scope-${need.id}`} value={need.scope} onChange={(e) => onChange({ scope: e.target.value as Need['scope'] })}>
            <option value="person">{t.settings.byEach}</option>
            <option value="household">{t.settings.once}</option>
          </NativeSelect>
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor={`need-hint-${need.id}`}>{t.settings.hint}</Label>
          <Input
            id={`need-hint-${need.id}`}
            maxLength={200}
            value={need.hint ?? ''}
            placeholder={t.settings.hintExample}
            onChange={(e) => onChange({ hint: e.target.value || undefined })}
          />
        </div>
        <div className="sm:col-span-2">
          <Button type="button" variant="outline" size="sm" className="max-md:h-10" onClick={onRemove}>
            <Trash2 />
            {t.common.remove}
          </Button>
        </div>
      </div>
    )}
  </li>
);

const PERSON_TYPES: PersonType[] = ['adult', 'child', 'pet'];

interface SettingsDialogProps {
  needs: Need[];
  people: Person[];
  contracts: Contract[];
  onClose: () => void;
}

export const SettingsDialog = ({ needs: savedNeeds, people: savedPeople, contracts, onClose }: SettingsDialogProps) => {
  const { configure } = useOverviewActions();
  const [tab, setTab] = useState<'needs' | 'people'>('needs');
  const [needs, setNeeds] = useState<Need[]>(() =>
    savedNeeds.map(({ id, label, group, scope, importance, hint }) => ({ id, label, group, scope, importance, ...(hint && { hint }) })),
  );
  // The server adds everyone named in a contract again, so these can't be renamed here.
  const [people, setPeople] = useState<PersonRow[]>(() =>
    savedPeople.map((p, key) => ({ ...p, key, fixed: contracts.some((c) => c.familyMember?.trim() && samePerson(c.familyMember, p.name)) })),
  );
  const [initial] = useState(() => ({ needs: JSON.stringify(needs), people: JSON.stringify(people) }));
  const [openId, setOpenId] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [askRestore, setAskRestore] = useState(false);
  const needsChanged = JSON.stringify(needs) !== initial.needs;
  const peopleChanged = JSON.stringify(people) !== initial.people;
  const groups = [...new Set(needs.map((n) => n.group))];

  const save = (settings: OverviewSettings) =>
    configure.mutate(settings, {
      onSuccess: () => {
        toast({ title: t.settings.saved });
        onClose();
      },
    });
  const submit = () => {
    const cleanNeeds = needs.map((n) => ({ ...n, label: n.label.trim(), group: n.group.trim() }));
    const cleanPeople = people.map(({ name, shared, type }) => ({ name: name.trim(), shared, ...(!shared && type && { type }) }));
    const incomplete = cleanNeeds.find((n) => !n.label || !n.group);
    if (incomplete) {
      setTab('needs');
      setOpenId(incomplete.id);
      return setInvalid(t.settings.incompleteNeed);
    }
    if (cleanNeeds.length === 0) return setInvalid(t.settings.noNeeds);
    if (cleanPeople.some((p) => !p.name)) return setInvalid(t.settings.incompletePerson);
    if (new Set(cleanPeople.map((p) => p.name.toLowerCase())).size !== cleanPeople.length) return setInvalid(t.settings.samePerson);
    setInvalid(null);
    // The id also tells the AI what is meant, so make it from the name.
    const ids = savedNeeds.map((n) => n.id);
    const withIds = cleanNeeds.map((n) => {
      if (savedNeeds.some((saved) => saved.id === n.id)) return n;
      const id = slugify(n.label, ids);
      ids.push(id);
      return { ...n, id };
    });
    save({ ...(needsChanged && { needs: withIds }), ...(peopleChanged && { people: cleanPeople }) });
  };
  const updateNeed = (id: string, patch: Partial<Need>) => setNeeds((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)));
  const updatePerson = (key: number, patch: Partial<Person>) => setPeople((prev) => prev.map((p) => (p.key === key ? { ...p, ...patch } : p)));

  return (
    <FormDialog
      large
      title={t.settings.title}
      description={t.settings.text}
      submitLabel={t.common.save}
      canSubmit={needsChanged || peopleChanged}
      dirty={needsChanged || peopleChanged}
      busy={configure.isPending}
      error={invalid ?? errorText(configure.error)}
      onSubmit={submit}
      onClose={onClose}
    >
      <div className="space-y-4">
        <Choice<'needs' | 'people'>
          label={t.settings.label}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'needs', label: t.settings.needs },
            { value: 'people', label: t.settings.people },
          ]}
        />
        {tab === 'needs' ? (
          // One flat list: with headings, an entry would jump while its group is being typed.
          <ul className="divide-y">
            {needs.map((n) => (
              <NeedEditor
                key={n.id}
                need={n}
                groups={groups.filter(Boolean)}
                open={openId === n.id}
                onToggle={() => setOpenId(openId === n.id ? null : n.id)}
                onChange={(patch) => updateNeed(n.id, patch)}
                onRemove={() => setNeeds(needs.filter((other) => other.id !== n.id))}
              />
            ))}
          </ul>
        ) : (
          <ul className="space-y-3">
            {people.map((p) => (
              <li key={p.key} className="space-y-1">
                <div className="flex items-center gap-2">
                  <Input
                    aria-label={t.fields.name}
                    maxLength={100}
                    value={p.name}
                    disabled={p.fixed}
                    onChange={(e) => updatePerson(p.key, { name: e.target.value })}
                    className="min-w-0 flex-1"
                  />
                  {!p.fixed && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t.settings.removePerson(p.name)}
                      onClick={() => setPeople(people.filter((other) => other.key !== p.key))}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>
                {!p.shared && (
                  <NativeSelect
                    aria-label={t.settings.personType(p.name)}
                    value={p.type ?? 'adult'}
                    onChange={(e) => updatePerson(p.key, { type: e.target.value as PersonType })}
                  >
                    {PERSON_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {t.settings.personTypes[type]}
                      </option>
                    ))}
                  </NativeSelect>
                )}
                <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
                  <Checkbox checked={p.shared} onCheckedChange={(next) => updatePerson(p.key, { shared: next === true })} />
                  {t.settings.standsForAll}
                </label>
              </li>
            ))}
            {people.some((p) => p.fixed) && (
              <li className="text-xs text-muted-foreground">{t.settings.fixedNames}</li>
            )}
          </ul>
        )}
        <div className="flex flex-wrap gap-2 border-t pt-4">
          {tab === 'needs' ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="max-md:h-10"
                onClick={() => {
                  const id = `new-${Date.now()}`;
                  setNeeds([...needs, { id, label: '', group: t.settings.otherGroup, scope: 'household', importance: 'recommended' }]);
                  setOpenId(id);
                }}
              >
                <Plus />
                {t.settings.addNeed}
              </Button>
              <Button type="button" variant="ghost" size="sm" className="max-md:h-10" onClick={() => setAskRestore(true)}>
                {t.settings.restoreList}
              </Button>
              {askRestore && (
                <p role="alert" className="flex w-full flex-wrap items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 basis-48">{t.settings.restoreText}</span>
                  <Button type="button" variant="outline" size="sm" onClick={() => setAskRestore(false)}>
                    {t.common.cancel}
                  </Button>
                  <Button type="button" variant="destructive" size="sm" disabled={configure.isPending} onClick={() => save({ needs: null })}>
                    {t.settings.restore}
                  </Button>
                </p>
              )}
            </>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="max-md:h-10"
              onClick={() => setPeople([...people, { key: Math.max(-1, ...people.map((p) => p.key)) + 1, name: '', shared: false, fixed: false }])}
            >
              <Plus />
              {t.settings.addPerson}
            </Button>
          )}
        </div>
      </div>
    </FormDialog>
  );
};
