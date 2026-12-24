import { t } from '@/i18n';
import type { ContractTerms } from '@/types/contract';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from './Parts';

const toNumber = (value: string) => (value === '' ? undefined : Number(value));

export const TermsFields = ({ value, onChange }: { value: ContractTerms; onChange: (terms: ContractTerms) => void }) => {
  const update = (patch: ContractTerms) => onChange({ ...value, ...patch });
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="terms-end">{t.terms.end}</Label>
        <Input id="terms-end" type="date" value={value.termEnd ?? ''} onChange={(e) => update({ termEnd: e.target.value || undefined })} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="terms-notice">{t.terms.notice}</Label>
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
          <Label htmlFor="terms-unit">{t.terms.unit}</Label>
          <NativeSelect
            id="terms-unit"
            value={value.noticeUnit ?? ''}
            onChange={(e) => update({ noticeUnit: (e.target.value || undefined) as ContractTerms['noticeUnit'] })}
          >
            <option value="">{t.common.notKnown}</option>
            <option value="days">{t.terms.units.days}</option>
            <option value="weeks">{t.terms.units.weeks}</option>
            <option value="months">{t.terms.units.months}</option>
          </NativeSelect>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="terms-target">{t.terms.canBeCancelled}</Label>
        <NativeSelect
          id="terms-target"
          value={value.noticeTo ?? ''}
          onChange={(e) => update({ noticeTo: (e.target.value || undefined) as ContractTerms['noticeTo'] })}
        >
          <option value="">{t.common.notKnown}</option>
          {Object.entries(t.terms.targets).map(([target, label]) => (
            <option key={target} value={target}>
              {label.charAt(0).toUpperCase() + label.slice(1)}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="terms-renewal">{t.terms.renewal}</Label>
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
        <p className="text-xs text-muted-foreground">{t.terms.renewalHint}</p>
      </div>
    </div>
  );
};
