import { useState, type ComponentProps, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import type { Contract } from '@/types/contract';
import { cn } from '@/lib/utils';

/** Opens a contract; its back button then leads to the overview again. */
export const ContractLink = ({ id, className, children }: { id: string; className?: string; children: ReactNode }) => (
  <Link to={`/contract/${id}`} state={{ from: 'overview' }} className={cn('hover:underline', className)}>
    {children}
  </Link>
);

interface DisclosureProps {
  title: ReactNode;
  children: ReactNode;
  className?: string;
  initiallyOpen?: boolean;
}

export const Disclosure = ({ title, children, className, initiallyOpen = false }: DisclosureProps) => {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-10 w-full items-center gap-2 text-left text-sm text-muted-foreground hover:text-foreground"
      >
        <span className="min-w-0 flex-1">{title}</span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      {open && <div className="pb-2">{children}</div>}
    </div>
  );
};

export const ContractLinks = ({ ids, contracts }: { ids: string[]; contracts: Contract[] }) => (
  <ul className="text-sm">
    {ids.map((id) => {
      const contract = contracts.find((c) => c.id === id);
      return contract ? (
        <li key={id}>
          <ContractLink id={id} className="block break-words py-1.5 text-primary">
            {contract.name}
            {contract.familyMember && <span className="text-muted-foreground"> · {contract.familyMember}</span>}
          </ContractLink>
        </li>
      ) : null;
    })}
  </ul>
);

export const NativeSelect = ({ className, ...props }: ComponentProps<'select'>) => (
  <select
    className={cn(
      'h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
      className,
    )}
    {...props}
  />
);

interface ChoiceProps<T extends string> {
  label: string;
  value: T | undefined;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}

/** A few exclusive options next to each other. */
export const Choice = <T extends string>({ label, value, options, onChange }: ChoiceProps<T>) => (
  <div role="group" aria-label={label} className="inline-flex rounded-md border p-0.5">
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        aria-pressed={option.value === value}
        onClick={() => onChange(option.value)}
        className={cn(
          'h-8 rounded px-3 text-sm max-md:h-10',
          option.value === value ? 'bg-primary/10 font-medium text-primary' : 'text-muted-foreground hover:text-foreground',
        )}
      >
        {option.label}
      </button>
    ))}
  </div>
);
