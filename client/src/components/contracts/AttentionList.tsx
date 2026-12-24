import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronDown } from 'lucide-react';
import { Contract } from '@/types/contract';
import { isValidCategory } from '@/lib/utils';

const PREVIEW = 3;

const AttentionItem = ({ title, contracts }: { title: string; contracts: Contract[] }) => {
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  if (contracts.length === 0) return null;
  const visible = showAll ? contracts : contracts.slice(0, PREVIEW);

  return (
    <div className="rounded-lg border border-destructive/30 bg-destructive/5 text-sm">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex min-h-10 w-full items-center gap-2 px-4 py-2 text-left font-medium text-destructive"
      >
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span className="flex-1">{title}</span>
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul className="px-4 pb-3 pl-10">
          {visible.map((c) => (
            <li key={c.id}>
              <Link to={`/contract/${c.id}`} className="flex justify-between gap-3 py-1 hover:underline">
                <span className="truncate">{c.name}</span>
                <span className="shrink-0 text-muted-foreground">{c.contractId}</span>
              </Link>
            </li>
          ))}
          {!showAll && contracts.length > PREVIEW && (
            <li>
              <button type="button" className="py-1 font-medium text-destructive hover:underline" onClick={() => setShowAll(true)}>
                Show {contracts.length - PREVIEW} more
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
};

export const AttentionList = ({ contracts }: { contracts: Contract[] }) => {
  const expired = contracts.filter((c) => c.status === 'expired');
  const invalid = contracts.filter((c) => !isValidCategory(c.category));
  if (expired.length + invalid.length === 0) return null;
  const count = (n: number) => `${n} ${n === 1 ? 'contract' : 'contracts'}`;

  return (
    <div className="space-y-2">
      <AttentionItem title={`${count(expired.length)} expired`} contracts={expired} />
      <AttentionItem title={`${count(invalid.length)} with a category that no longer exists`} contracts={invalid} />
    </div>
  );
};
