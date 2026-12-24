import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { t } from '@/i18n';
import { errorText } from '@/i18n/errors';
import type { Contract } from '@/types/contract';
import type { Candidate, NewContractInput } from '@/services/finderService';
import { getCategories, getCategoryDisplayName } from '@/config/categories';
import { DEFAULT_MONTHS, MONTH_OPTIONS } from '@/lib/finder';
import { cn } from '@/lib/utils';
import { ContractSelect } from '@/components/review/ContractSelect';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface FrameProps {
  title: string;
  description: string;
  busy?: boolean;
  onClose: () => void;
  onSubmit: () => void;
  footer: ReactNode;
  children: ReactNode;
}

const Frame = ({ title, description, busy, onClose, onSubmit, footer, children }: FrameProps) => {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="break-words pr-6">{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {children}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              {t.common.cancel}
            </Button>
            {footer}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

const Option = ({ name, checked, onSelect, children }: { name: string; checked: boolean; onSelect: () => void; children: ReactNode }) => (
  <label
    className={cn(
      'flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm hover:bg-accent/60',
      checked && 'border-primary bg-primary/10 hover:bg-primary/10',
    )}
  >
    <input type="radio" name={name} className="mt-0.5 accent-primary" checked={checked} onChange={onSelect} />
    <span className="min-w-0 break-words">{children}</span>
  </label>
);

const Problem = ({ error }: { error: Error }) => (
  <p role="alert" className="break-words rounded-md bg-destructive/10 px-3 py-2 text-sm">
    {t.finder.reloadedInDialog(errorText(error))}
  </p>
);

interface SearchDialogProps {
  /** Why a search makes little sense right now. */
  gap: string | null;
  model: string;
  onStart: (months: number) => void;
  onClose: () => void;
}

export const SearchDialog = ({ gap, model, onStart, onClose }: SearchDialogProps) => {
  const [months, setMonths] = useState<number>(DEFAULT_MONTHS);
  const name = useId();
  return (
    <Frame
      title={t.finderDialogs.searchTitle}
      description={t.finderDialogs.searchText}
      onClose={onClose}
      onSubmit={() => onStart(months)}
      footer={<Button type="submit">{gap ? t.finderDialogs.startAnyway : t.finderDialogs.start}</Button>}
    >
      {gap && (
        <p role="alert" className="flex items-start gap-2 rounded-md bg-warning/10 px-3 py-2 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <span>{gap}</span>
        </p>
      )}
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">{t.finderDialogs.howOld}</legend>
        {MONTH_OPTIONS.map((option) => (
          <Option key={option} name={name} checked={months === option} onSelect={() => setMonths(option)}>
            <span className="block font-medium">{t.finder.months[option][0]}</span>
            <span className="block text-xs text-muted-foreground">{t.finder.months[option][1]}</span>
          </Option>
        ))}
      </fieldset>
      <p className="text-sm text-muted-foreground">{t.finderDialogs.yearly}</p>
      <p className="text-sm">
        <span className="font-medium">{t.finderDialogs.costs(model)}</span> {t.finderDialogs.canStop}
      </p>
    </Frame>
  );
};

interface ActionDialogProps {
  candidate: Candidate;
  documentIds: number[];
  busy: boolean;
  error: Error | null;
  onClose: () => void;
}

export const CreateContractDialog = ({
  candidate,
  documentIds,
  busy,
  error,
  onCreate,
  onClose,
}: ActionDialogProps & { onCreate: (input: NewContractInput) => void }) => {
  const subject = candidate.documents.find((d) => documentIds.includes(d.documentId) && d.subject)?.subject;
  const [name, setName] = useState([candidate.provider, subject].filter(Boolean).join(' '));
  const [company, setCompany] = useState(candidate.provider);
  const [category, setCategory] = useState('');
  const complete = !!name.trim() && !!company.trim();
  return (
    <Frame
      title={t.finderDialogs.createTitle}
      description={t.finderDialogs.createText(documentIds.length)}
      busy={busy}
      onClose={onClose}
      onSubmit={() => complete && !busy && onCreate({ documentIds, name: name.trim(), company: company.trim(), category: category || undefined })}
      footer={
        <Button type="submit" disabled={busy || !complete}>
          {busy && <Loader2 className="animate-spin" />}
          {t.finderDialogs.createDraft}
        </Button>
      }
    >
      {error && <Problem error={error} />}
      <div className="space-y-1.5">
        <Label htmlFor="finder-name">{t.fields.name}</Label>
        <Input id="finder-name" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="finder-company">{t.fields.company}</Label>
        <Input id="finder-company" maxLength={200} value={company} onChange={(e) => setCompany(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="finder-category">{t.fields.category}</Label>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger id="finder-category" className="h-9 max-md:h-10">
            <SelectValue placeholder={t.finderDialogs.chooseCategory} />
          </SelectTrigger>
          <SelectContent>
            {getCategories().map((value) => (
              <SelectItem key={value} value={value}>
                {getCategoryDisplayName(value)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          {t.finderDialogs.categoryHint(t.finder.categories[candidate.category])}
        </p>
      </div>
    </Frame>
  );
};

export const LinkContractDialog = ({
  candidate,
  documentIds,
  contracts,
  busy,
  error,
  onLink,
  onClose,
}: ActionDialogProps & { contracts: Contract[]; onLink: (contractId: string) => void }) => {
  const [contractId, setContractId] = useState('');
  const name = useId();
  const similar = candidate.similarContractIds.map((id) => contracts.find((c) => c.id === id)).filter((c): c is Contract => !!c);
  return (
    <Frame
      title={t.finderDialogs.linkTitle}
      description={t.finderDialogs.linkText(documentIds.length, candidate.provider)}
      busy={busy}
      onClose={onClose}
      onSubmit={() => contractId && !busy && onLink(contractId)}
      footer={
        <Button type="submit" disabled={busy || !contractId}>
          {busy && <Loader2 className="animate-spin" />}
          {t.finderDialogs.link(documentIds.length)}
        </Button>
      }
    >
      {error && <Problem error={error} />}
      {similar.length > 0 && (
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">{t.finderDialogs.similar}</legend>
          <div className="max-h-64 space-y-2 overflow-y-auto">
            {similar.map((c) => (
              <Option key={c.id} name={name} checked={contractId === c.id} onSelect={() => setContractId(c.id)}>
                <span className="block font-medium">{c.name}</span>
                <span className="block text-xs text-muted-foreground">{[c.company, c.reference, c.familyMember].filter(Boolean).join(' · ')}</span>
              </Option>
            ))}
          </div>
        </fieldset>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="finder-contract">{similar.length > 0 ? t.common.orAnotherContract : t.common.contract}</Label>
        <ContractSelect id="finder-contract" contracts={contracts} value={contractId} onChange={setContractId} disabled={busy} />
      </div>
    </Frame>
  );
};
