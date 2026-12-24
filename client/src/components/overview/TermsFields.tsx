import type { ContractTerms } from '@/types/contract';
import { NOTICE_TARGET_LABELS } from '@/lib/overview';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from './Parts';

const toNumber = (value: string) => (value === '' ? undefined : Number(value));

export const TermsFields = ({ value, onChange }: { value: ContractTerms; onChange: (terms: ContractTerms) => void }) => {
  const update = (patch: ContractTerms) => onChange({ ...value, ...patch });
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="terms-end">End of the current or minimum term</Label>
        <Input id="terms-end" type="date" value={value.termEnd ?? ''} onChange={(e) => update({ termEnd: e.target.value || undefined })} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="terms-notice">Notice period</Label>
          <Input
            id="terms-notice"
            type="number"
            inputMode="numeric"
            min="0"
            max="400"
            step="1"
            value={value.noticeValue ?? ''}
            onChange={(e) => update({ noticeValue: toNumber(e.target.value) })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="terms-unit">Unit</Label>
          <NativeSelect
            id="terms-unit"
            value={value.noticeUnit ?? ''}
            onChange={(e) => update({ noticeUnit: (e.target.value || undefined) as ContractTerms['noticeUnit'] })}
          >
            <option value="">Not known</option>
            <option value="days">Days</option>
            <option value="weeks">Weeks</option>
            <option value="months">Months</option>
          </NativeSelect>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="terms-target">Can be cancelled</Label>
        <NativeSelect
          id="terms-target"
          value={value.noticeTo ?? ''}
          onChange={(e) => update({ noticeTo: (e.target.value || undefined) as ContractTerms['noticeTo'] })}
        >
          <option value="">Not known</option>
          {Object.entries(NOTICE_TARGET_LABELS).map(([target, label]) => (
            <option key={target} value={target}>
              {label.charAt(0).toUpperCase() + label.slice(1)}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="terms-renewal">Renews for (months)</Label>
        <Input
          id="terms-renewal"
          type="number"
          inputMode="numeric"
          min="0"
          max="400"
          step="1"
          value={value.renewalMonths ?? ''}
          onChange={(e) => update({ renewalMonths: toNumber(e.target.value) })}
        />
        <p className="text-xs text-muted-foreground">0 means that it runs on without a new fixed term. Leave empty if you don’t know.</p>
      </div>
    </div>
  );
};
