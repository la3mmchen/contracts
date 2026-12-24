import { t } from '@/i18n';
import type { DocumentRole } from '@/types/contract';
import { DOCUMENT_ROLES } from '@/lib/documentRoles';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

interface RoleSelectProps {
  value: DocumentRole;
  onChange: (role: DocumentRole) => void;
  label: string;
  disabled?: boolean;
  className?: string;
}

export const RoleSelect = ({ value, onChange, label, disabled, className }: RoleSelectProps) => (
  <Select value={value} onValueChange={(next) => onChange(next as DocumentRole)} disabled={disabled}>
    <SelectTrigger aria-label={label} className={cn('h-9 w-36 bg-card max-md:h-10', className)}>
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      {DOCUMENT_ROLES.map((role) => (
        <SelectItem key={role} value={role}>
          {t.documentRoles[role]}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);
