import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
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
  amount: c.amount ? String(Math.abs(c.amount)) : '',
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
  wide?: boolean;
  children: ReactNode;
}

const Field = ({ id, label, required, hint, wide, children }: FieldProps) => (
  <div className={cn('min-w-0 space-y-1.5', wide && 'sm:col-span-2')}>
    <Label htmlFor={id}>
      {label}
      {required && <span className="ml-0.5 text-destructive">*</span>}
    </Label>
    {children}
    {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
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
      setCustomFieldError('Two custom fields have the same name. Give each one its own name.');
      return;
    }

    setSaving(true);
    try {
      await onSubmit({
        ...data,
        amount: parseFloat(data.amount) || 0,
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
        <Section title="Basics">
          <Field id="name" label="Name" required>
            <Input id="name" value={data.name} onChange={(e) => update({ name: e.target.value })} required />
          </Field>
          <Field id="contractId" label="Contract ID" required>
            <Input
              id="contractId"
              value={data.contractId}
              onChange={(e) => update({ contractId: e.target.value })}
              placeholder="e.g. STREAM-2024-001"
              required
            />
          </Field>
          <Field id="company" label="Company" required={required}>
            <CompanyInput
              id="company"
              value={data.company}
              onChange={(company) => update({ company })}
              existingContracts={existingContracts}
              placeholder=""
              required={required}
            />
          </Field>
          <Field id="familyMember" label="Person">
            <FamilyMemberInput
              id="familyMember"
              value={data.familyMember}
              onChange={(familyMember) => update({ familyMember })}
              existingContracts={existingContracts}
              placeholder="Who the contract is for"
            />
          </Field>
          <SelectField
            id="category"
            label="Category"
            required={required}
            value={data.category}
            onChange={(category) => update({ category })}
            options={getCategories()}
            display={getCategoryDisplayName}
          />
          <SelectField
            id="status"
            label="Status"
            required={required}
            value={data.status}
            onChange={(status) => update({ status: status as Contract['status'] })}
            options={getStatuses()}
            display={getStatusDisplayName}
          />
          <Field id="description" label="Description" wide>
            <Textarea id="description" rows={2} value={data.description} onChange={(e) => update({ description: e.target.value })} />
          </Field>
          <CheckField
            id="draft"
            label="Draft"
            hint="Only name and contract ID are required."
            checked={data.draft}
            onChange={(draft) => update({ draft })}
          />
          <CheckField
            id="needsMoreInfo"
            label="Needs more information"
            hint="Something is still missing."
            checked={data.needsMoreInfo}
            onChange={(needsMoreInfo) => update({ needsMoreInfo })}
          />
          <CheckField
            id="pinned"
            label="Pinned"
            hint="Stays at the top of the list."
            checked={data.pinned}
            onChange={(pinned) => update({ pinned })}
          />
          <CheckField
            id="optimizable"
            label="To optimize"
            hint="A better price or better terms may be possible."
            checked={data.optimizable}
            onChange={(optimizable) => update({ optimizable })}
          />
        </Section>

        <Section title="Money and term">
          <SelectField
            id="direction"
            label="Direction"
            wide
            value={data.direction}
            onChange={(direction) => update({ direction: direction as FormData['direction'] })}
            options={['expense', 'income']}
            display={(value) => (value === 'income' ? 'Income: I receive money' : 'Expense: I pay')}
          />
          <Field id="amount" label="Amount">
            <Input
              id="amount"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              value={data.amount}
              onChange={(e) => update({ amount: e.target.value })}
              placeholder="0.00"
            />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <SelectField
              id="currency"
              label="Currency"
              required={required}
              value={data.currency}
              onChange={(currency) => update({ currency })}
              options={getCurrencies()}
              display={getCurrencyDisplayName}
            />
            <SelectField
              id="frequency"
              label="Billed"
              required={required}
              value={data.frequency}
              onChange={(frequency) => update({ frequency: frequency as Contract['frequency'] })}
              options={getFrequencies()}
              display={getFrequencyDisplayName}
            />
          </div>
          <Field id="startDate" label="Start date" required={required}>
            <Input
              id="startDate"
              type="date"
              value={data.startDate}
              onChange={(e) => update({ startDate: e.target.value })}
              required={required}
            />
          </Field>
          <Field id="endDate" label="End date">
            <Input id="endDate" type="date" value={data.endDate} onChange={(e) => update({ endDate: e.target.value })} />
          </Field>
          <Field id="reference" label="Reference" hint="Customer, policy or order number." wide>
            <Input id="reference" value={data.reference} onChange={(e) => update({ reference: e.target.value })} />
          </Field>
        </Section>

        <Section title="Contact">
          <Field id="contactPerson" label="Contact person">
            <Input
              id="contactPerson"
              value={data.contactInfo.contactPerson}
              onChange={(e) => updateContact({ contactPerson: e.target.value })}
            />
          </Field>
          <Field id="email" label="Email">
            <Input id="email" type="email" value={data.contactInfo.email} onChange={(e) => updateContact({ email: e.target.value })} />
          </Field>
          <Field id="phone" label="Phone">
            <Input id="phone" type="tel" value={data.contactInfo.phone} onChange={(e) => updateContact({ phone: e.target.value })} />
          </Field>
          <Field id="website" label="Website">
            <Input id="website" value={data.contactInfo.website} onChange={(e) => updateContact({ website: e.target.value })} />
          </Field>
          <Field id="address" label="Address" wide>
            <Textarea id="address" rows={2} value={data.contactInfo.address} onChange={(e) => updateContact({ address: e.target.value })} />
          </Field>
        </Section>

        <Section title="Documents and more">
          <Field id="paperlessTag" label="Paperless tag" hint="Leave empty to use the automatic tag.">
            <Input
              id="paperlessTag"
              value={data.paperlessTag}
              onChange={(e) => update({ paperlessTag: e.target.value })}
              placeholder={`c:${initial?.id?.substring(0, 8) || 'xxxxxxxx'}`}
            />
          </Field>
          <Field id="paperlessCorrespondent" label="Paperless correspondent" hint="Leave empty to match by tag only.">
            <Input
              id="paperlessCorrespondent"
              value={data.paperlessCorrespondent}
              onChange={(e) => update({ paperlessCorrespondent: e.target.value })}
            />
          </Field>
          <Field id="documentLink" label="Other document link" wide>
            <Input
              id="documentLink"
              type="url"
              value={data.documentLink}
              onChange={(e) => update({ documentLink: e.target.value })}
              placeholder="https://"
            />
          </Field>
          <Field id="tags" label="Tags" hint="Separate tags with commas." wide>
            <Input id="tags" value={data.tags} onChange={(e) => update({ tags: e.target.value })} />
          </Field>
          <Field id="connections" label="Connected contracts" wide>
            {data.connections.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {data.connections.map((cid) => (
                  <li key={cid} className="flex items-center rounded border bg-muted pl-2 text-xs">
                    {cid}
                    <button
                      type="button"
                      className="p-2 text-muted-foreground hover:text-foreground"
                      aria-label={`Remove connection to ${cid}`}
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
                <SelectValue placeholder="Add a contract" />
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
          <Field id="notes" label="Notes" wide>
            <Textarea id="notes" rows={3} value={data.notes} onChange={(e) => update({ notes: e.target.value })} />
          </Field>
          <div className="space-y-2 sm:col-span-2">
            <p className="text-sm font-medium leading-none">Custom fields</p>
            {data.customFields.map((field) => (
              <div key={field.id} className="flex gap-2">
                <Input
                  aria-label="Field name"
                  placeholder="Name"
                  value={field.name}
                  onChange={(e) => updateCustomField(field.id, { name: e.target.value })}
                />
                <Input
                  aria-label={`Value of ${field.name || 'the new field'}`}
                  placeholder="Value"
                  value={field.value}
                  onChange={(e) => updateCustomField(field.id, { value: e.target.value })}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="shrink-0"
                  aria-label={`Remove ${field.name || 'field'}`}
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
              Add field
            </Button>
          </div>
        </Section>
      </div>

      <div className="flex justify-end gap-2 border-t bg-background px-4 py-3 sm:rounded-b-lg sm:px-6">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving && <Loader2 className="animate-spin" />}
          {submitLabel ?? (data.draft ? 'Create draft' : 'Add contract')}
        </Button>
      </div>
    </form>
  );
};
