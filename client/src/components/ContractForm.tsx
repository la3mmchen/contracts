import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import { t } from '@/i18n';
import { Contract } from '@/types/contract';
import { getCategories, getCategoryDisplayName } from '@/config/categories';
import { getStatuses, getStatusDisplayName } from '@/config/statuses';
import { getFrequencies, getFrequencyDisplayName } from '@/config/frequencies';
import { getCurrencies, getCurrencyDisplayName } from '@/config/currencies';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { amountToInput, parseAmount } from '@/lib/amount';
import { isIncome } from '@/lib/cost';
import { FamilyMemberInput } from '@/components/FamilyMemberInput';
import { CompanyInput } from '@/components/CompanyInput';
import { cn } from '@/lib/utils';

type ContractInput = Omit<Contract, 'id' | 'createdAt' | 'updatedAt'>;

interface ContractFormProps {
  /** Starting values. The form reads them once, when it opens. */
  initial?: Partial<Contract>;
  submitLabel?: string;
  existingContracts: Contract[];
  onSubmit: (contract: ContractInput) => Promise<void>;
  onCancel: () => void;
  onDirtyChange: (isDirty: boolean) => void;
}

const toFormData = (c: Partial<Contract> = {}) => ({
  contractId: c.contractId || '',
  reference: c.reference || '',
  name: c.name || '',
  company: c.company || '',
  description: c.description || '',
  startDate: c.startDate || new Date().toISOString().split('T')[0],
  endDate: c.endDate || '',
  // Older income has a negative amount. The form keeps the amount positive and the direction apart.
  amount: c.amount ? amountToInput(Math.abs(c.amount)) : '',
  direction: (isIncome(c) ? 'income' : 'expense') as 'expense' | 'income',
  currency: c.currency || 'EUR',
  frequency: c.frequency || (getFrequencies()[0] as Contract['frequency']) || 'monthly',
  status: c.status || (getStatuses()[0] as Contract['status']) || 'active',
  category: c.category || getCategories()[0] || 'other',
  contactInfo: {
    email: c.contactInfo?.email || '',
    phone: c.contactInfo?.phone || '',
    address: c.contactInfo?.address || '',
    website: c.contactInfo?.website || '',
    contactPerson: c.contactInfo?.contactPerson || '',
  },
  notes: c.notes || '',
  notesHistory: c.notesHistory || [],
  familyMember: c.familyMember || '',
  tags: c.tags?.join(', ') || '',
  needsMoreInfo: c.needsMoreInfo || false,
  pinned: c.pinned || false,
  draft: c.draft || false,
  optimizable: c.optimizable || false,
  customFields: Object.entries(c.customFields ?? {}).map(([name, value], id) => ({ id, name, value })),
  documentLink: c.documentLink || '',
  paperlessTag: c.paperlessTag || '',
  paperlessCorrespondent: c.paperlessCorrespondent || '',
  connections: c.connections || [],
});

type FormData = ReturnType<typeof toFormData>;

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <fieldset className="border-b px-4 py-5 last:border-b-0 sm:px-6">
    <legend className="sr-only">{title}</legend>
    <h3 aria-hidden className="mb-4 text-sm font-semibold text-primary">
      {title}
    </h3>
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{children}</div>
  </fieldset>
);

interface FieldProps {
  id: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  wide?: boolean;
  children: ReactNode;
}

const Field = ({ id, label, required, hint, error, wide, children }: FieldProps) => (
  <div className={cn('min-w-0 space-y-1.5', wide && 'sm:col-span-2')}>
    <Label htmlFor={id}>
      {label}
      {required && <span className="ml-0.5 text-destructive">*</span>}
    </Label>
    {children}
    {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    {error && (
      <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
        {error}
      </p>
    )}
  </div>
);

interface SelectFieldProps extends Omit<FieldProps, 'children'> {
  value: string;
  onChange: (value: string) => void;
  options: readonly string[];
  display: (value: string) => string;
}

const SelectField = ({ value, onChange, options, display, ...field }: SelectFieldProps) => (
  <Field {...field}>
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={field.id}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {/* Keep a value that is no longer configured visible instead of blank. */}
        {[...new Set([...options, value])].filter(Boolean).map((option) => (
          <SelectItem key={option} value={option}>
            {display(option)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  </Field>
);

interface CheckFieldProps {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

const CheckField = ({ id, label, hint, checked, onChange }: CheckFieldProps) => (
  <label htmlFor={id} className="flex cursor-pointer items-start gap-3 py-1">
    <Checkbox id={id} checked={checked} onCheckedChange={(next) => onChange(next === true)} className="mt-0.5" />
    <span>
      <span className="block text-sm font-medium">{label}</span>
      <span className="block text-xs text-muted-foreground">{hint}</span>
    </span>
  </label>
);

export const ContractForm = ({ initial, submitLabel, existingContracts, onSubmit, onCancel, onDirtyChange }: ContractFormProps) => {
  const [data, setData] = useState<FormData>(() => toFormData(initial));
  const [initialJson] = useState(() => JSON.stringify(data));
  const [amountError, setAmountError] = useState('');
  const amountInput = useRef<HTMLInputElement>(null);
  const [customFieldError, setCustomFieldError] = useState('');
  const [saving, setSaving] = useState(false);
  const nextFieldId = useRef(data.customFields.length);
  const reportDirty = useRef(onDirtyChange);
  reportDirty.current = onDirtyChange;

  useEffect(() => {
    reportDirty.current(JSON.stringify(data) !== initialJson);
  }, [data, initialJson]);

  const update = (patch: Partial<FormData>) => setData((prev) => ({ ...prev, ...patch }));
  const updateContact = (patch: Partial<FormData['contactInfo']>) =>
    setData((prev) => ({ ...prev, contactInfo: { ...prev.contactInfo, ...patch } }));
  const updateCustomField = (id: number, patch: { name?: string; value?: string }) => {
    setCustomFieldError('');
    update({ customFields: data.customFields.map((f) => (f.id === id ? { ...f, ...patch } : f)) });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    // The form sits in a React portal; keep the event away from outer forms.
    event.stopPropagation();
    if (saving) return;

    const fields = data.customFields.map((f) => ({ ...f, name: f.name.trim() })).filter((f) => f.name);
    if (new Set(fields.map((f) => f.name)).size !== fields.length) {
      setCustomFieldError(t.form.sameFieldNames);
      return;
    }

    // An amount nobody touched is saved as it was, whatever number of decimals it has.
    const unchanged = data.amount === toFormData(initial).amount;
    const amount = unchanged ? Math.abs(initial?.amount ?? 0) : data.amount.trim() ? parseAmount(data.amount) : 0;
    if (amount === null) {
      setAmountError(t.money.invalidAmount);
      amountInput.current?.focus();
      return;
    }

    setSaving(true);
    try {
      await onSubmit({
        ...data,
        amount,
        tags: data.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
        customFields: Object.fromEntries(fields.map((f) => [f.name, f.value])),
      });
    } finally {
      setSaving(false);
    }
  };

  const required = !data.draft;
  const connectable = existingContracts
    .filter((c) => c.contractId && c.contractId !== data.contractId && !data.connections.includes(c.contractId))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
        <Section title={t.form.basics}>
          <Field id="name" label={t.fields.name} required>
            <Input id="name" value={data.name} onChange={(e) => update({ name: e.target.value })} required />
          </Field>
          <Field id="contractId" label={t.fields.contractId} required>
            <Input
              id="contractId"
              value={data.contractId}
              onChange={(e) => update({ contractId: e.target.value })}
              placeholder={t.form.contractIdExample}
              required
            />
          </Field>
          <Field id="company" label={t.fields.company} required={required}>
            <CompanyInput
              id="company"
              value={data.company}
              onChange={(company) => update({ company })}
              existingContracts={existingContracts}
              placeholder=""
              required={required}
            />
          </Field>
          <Field id="familyMember" label={t.fields.person}>
            <FamilyMemberInput
              id="familyMember"
              value={data.familyMember}
              onChange={(familyMember) => update({ familyMember })}
              existingContracts={existingContracts}
              placeholder={t.form.personHint}
            />
          </Field>
          <SelectField
            id="category"
            label={t.fields.category}
            required={required}
            value={data.category}
            onChange={(category) => update({ category })}
            options={getCategories()}
            display={getCategoryDisplayName}
          />
          <SelectField
            id="status"
            label={t.fields.status}
            required={required}
            value={data.status}
            onChange={(status) => update({ status: status as Contract['status'] })}
            options={getStatuses()}
            display={getStatusDisplayName}
          />
          <Field id="description" label={t.fields.description} wide>
            <Textarea id="description" rows={2} value={data.description} onChange={(e) => update({ description: e.target.value })} />
          </Field>
          <CheckField
            id="draft"
            label={t.fields.draft}
            hint={t.form.draftHint}
            checked={data.draft}
            onChange={(draft) => update({ draft })}
          />
          <CheckField
            id="needsMoreInfo"
            label={t.fields.needsMoreInfo}
            hint={t.form.needsInfoHint}
            checked={data.needsMoreInfo}
            onChange={(needsMoreInfo) => update({ needsMoreInfo })}
          />
          <CheckField
            id="pinned"
            label={t.fields.pinned}
            hint={t.form.pinnedHint}
            checked={data.pinned}
            onChange={(pinned) => update({ pinned })}
          />
          <CheckField
            id="optimizable"
            label={t.fields.optimizable}
            hint={t.form.optimizeHint}
            checked={data.optimizable}
            onChange={(optimizable) => update({ optimizable })}
          />
        </Section>

        <Section title={t.form.moneyAndTerm}>
          <SelectField
            id="direction"
            label={t.fields.direction}
            wide
            value={data.direction}
            onChange={(direction) => update({ direction: direction as FormData['direction'] })}
            options={['expense', 'income']}
            display={(value) => (value === 'income' ? t.form.income : t.form.expense)}
          />
          <Field id="amount" label={t.fields.amount} error={amountError}>
            <Input
              id="amount"
              ref={amountInput}
              inputMode="decimal"
              autoComplete="off"
              value={data.amount}
              onChange={(e) => {
                setAmountError('');
                update({ amount: e.target.value });
              }}
              aria-invalid={!!amountError}
              aria-describedby={amountError ? 'amount-error' : undefined}
              placeholder={t.formats.amountExample}
            />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <SelectField
              id="currency"
              label={t.fields.currency}
              required={required}
              value={data.currency}
              onChange={(currency) => update({ currency })}
              options={getCurrencies()}
              display={getCurrencyDisplayName}
            />
            <SelectField
              id="frequency"
              label={t.fields.billed}
              required={required}
              value={data.frequency}
              onChange={(frequency) => update({ frequency: frequency as Contract['frequency'] })}
              options={getFrequencies()}
              display={getFrequencyDisplayName}
            />
          </div>
          <Field id="startDate" label={t.fields.startDate} required={required}>
            <Input
              id="startDate"
              type="date"
              value={data.startDate}
              onChange={(e) => update({ startDate: e.target.value })}
              required={required}
            />
          </Field>
          <Field id="endDate" label={t.fields.endDate}>
            <Input id="endDate" type="date" value={data.endDate} onChange={(e) => update({ endDate: e.target.value })} />
          </Field>
          <Field id="reference" label={t.fields.reference} hint={t.form.referenceHint} wide>
            <Input id="reference" value={data.reference} onChange={(e) => update({ reference: e.target.value })} />
          </Field>
        </Section>

        <Section title={t.fields.contact}>
          <Field id="contactPerson" label={t.fields.contactPerson}>
            <Input
              id="contactPerson"
              value={data.contactInfo.contactPerson}
              onChange={(e) => updateContact({ contactPerson: e.target.value })}
            />
          </Field>
          <Field id="email" label={t.fields.email}>
            <Input id="email" type="email" value={data.contactInfo.email} onChange={(e) => updateContact({ email: e.target.value })} />
          </Field>
          <Field id="phone" label={t.fields.phone}>
            <Input id="phone" type="tel" value={data.contactInfo.phone} onChange={(e) => updateContact({ phone: e.target.value })} />
          </Field>
          <Field id="website" label={t.fields.website}>
            <Input id="website" value={data.contactInfo.website} onChange={(e) => updateContact({ website: e.target.value })} />
          </Field>
          <Field id="address" label={t.fields.address} wide>
            <Textarea id="address" rows={2} value={data.contactInfo.address} onChange={(e) => updateContact({ address: e.target.value })} />
          </Field>
        </Section>

        <Section title={t.form.documentsAndMore}>
          <Field id="paperlessTag" label={t.fields.paperlessTag} hint={t.form.paperlessTagHint}>
            <Input
              id="paperlessTag"
              value={data.paperlessTag}
              onChange={(e) => update({ paperlessTag: e.target.value })}
              placeholder={`c:${initial?.id?.substring(0, 8) || 'xxxxxxxx'}`}
            />
          </Field>
          <Field id="paperlessCorrespondent" label={t.fields.paperlessCorrespondent} hint={t.form.correspondentHint}>
            <Input
              id="paperlessCorrespondent"
              value={data.paperlessCorrespondent}
              onChange={(e) => update({ paperlessCorrespondent: e.target.value })}
            />
          </Field>
          <Field id="documentLink" label={t.form.otherDocumentLink} wide>
            <Input
              id="documentLink"
              type="url"
              value={data.documentLink}
              onChange={(e) => update({ documentLink: e.target.value })}
              placeholder="https://"
            />
          </Field>
          <Field id="tags" label={t.fields.tags} hint={t.form.tagsHint} wide>
            <Input id="tags" value={data.tags} onChange={(e) => update({ tags: e.target.value })} />
          </Field>
          <Field id="connections" label={t.form.connected} wide>
            {data.connections.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {data.connections.map((cid) => (
                  <li key={cid} className="flex items-center rounded border bg-muted pl-2 text-xs">
                    {cid}
                    <button
                      type="button"
                      className="p-2 text-muted-foreground hover:text-foreground"
                      aria-label={t.form.removeConnection(cid)}
                      onClick={() => update({ connections: data.connections.filter((x) => x !== cid) })}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <Select value="" onValueChange={(cid) => cid && update({ connections: [...data.connections, cid] })}>
              <SelectTrigger id="connections" disabled={connectable.length === 0}>
                <SelectValue placeholder={t.form.addConnection} />
              </SelectTrigger>
              <SelectContent>
                {connectable.map((c) => (
                  <SelectItem key={c.id} value={c.contractId}>
                    {c.name} ({c.contractId})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="notes" label={t.fields.notes} wide>
            <Textarea id="notes" rows={3} value={data.notes} onChange={(e) => update({ notes: e.target.value })} />
          </Field>
          <div className="space-y-2 sm:col-span-2">
            <p className="text-sm font-medium leading-none">{t.fields.customFields}</p>
            {data.customFields.map((field) => (
              <div key={field.id} className="flex gap-2">
                <Input
                  aria-label={t.form.fieldName}
                  placeholder={t.fields.name}
                  value={field.name}
                  onChange={(e) => updateCustomField(field.id, { name: e.target.value })}
                />
                <Input
                  aria-label={t.form.valueOf(field.name)}
                  placeholder={t.form.fieldValue}
                  value={field.value}
                  onChange={(e) => updateCustomField(field.id, { value: e.target.value })}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="shrink-0"
                  aria-label={t.form.removeField(field.name)}
                  onClick={() => {
                    setCustomFieldError('');
                    update({ customFields: data.customFields.filter((f) => f.id !== field.id) });
                  }}
                >
                  <X />
                </Button>
              </div>
            ))}
            {customFieldError && (
              <p role="alert" className="text-sm text-destructive">
                {customFieldError}
              </p>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => update({ customFields: [...data.customFields, { id: nextFieldId.current++, name: '', value: '' }] })}
            >
              <Plus />
              {t.form.addField}
            </Button>
          </div>
        </Section>
      </div>

      <div className="flex justify-end gap-2 border-t bg-background px-4 py-3 sm:rounded-b-lg sm:px-6">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t.common.cancel}
        </Button>
        <Button type="submit" disabled={saving}>
          {saving && <Loader2 className="animate-spin" />}
          {submitLabel ?? (data.draft ? t.form.createDraft : t.form.createContract)}
        </Button>
      </div>
    </form>
  );
};
