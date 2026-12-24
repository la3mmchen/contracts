import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ChevronDown, ExternalLink, RotateCcw, X } from 'lucide-react';
import { t } from '@/i18n';
import type { AttentionItem, Proposal } from '@/services/overviewService';
import { formatPayment } from '@/lib/cost';
import { describeAttention, GROUPED_TYPES, isGrouped, type GroupedType } from '@/lib/overview';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/Panel';
import { ContractLink, Disclosure } from './Parts';

const PREVIEW = 5;
const buttonClass = 'max-md:h-10';

interface AttentionProps {
  items: AttentionItem[];
  dismissed: AttentionItem[];
  busy: boolean;
  onReview: (queue: Proposal[]) => void;
  onEdit: (contractId: string) => void;
  onDismiss: (item: AttentionItem, dismissed: boolean) => void;
}

const titleOf = (item: AttentionItem) =>
  item.type === 'missing-contracts' ? t.attention.missing(item.count ?? 0) : (item.contractName ?? t.common.contract);

const Entry = ({ item, action, children }: { item: AttentionItem; action: ReactNode; children?: ReactNode }) => (
  <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
    <div className="min-w-0 flex-1 basis-56 text-sm">
      {item.contractId ? (
        <ContractLink id={item.contractId} className="break-words font-medium">
          {titleOf(item)}
        </ContractLink>
      ) : (
        <span className="font-medium">{titleOf(item)}</span>
      )}
      <p className="break-words text-muted-foreground">{describeAttention(item)}</p>
      {children}
    </div>
    <div className="flex items-center gap-1 max-sm:w-full max-sm:justify-between">{action}</div>
  </li>
);

export const AttentionSection = ({ items, dismissed, busy, onReview, onEdit, onDismiss }: AttentionProps) => {
  const [showAll, setShowAll] = useState(false);
  const [openGroup, setOpenGroup] = useState<GroupedType | null>(null);
  const single = items.filter((item) => !isGrouped(item));
  const visible = showAll ? single : single.slice(0, PREVIEW);
  const groups = GROUPED_TYPES.map((type) => ({ type, entries: items.filter((item) => item.type === type) })).filter((g) => g.entries.length > 0);

  const actionFor = (item: AttentionItem) => {
    if (item.proposal) {
      return (
        <Button size="sm" variant="outline" className={buttonClass} onClick={() => onReview([item.proposal!])}>
          {t.attention.review}
        </Button>
      );
    }
    if (item.type === 'incomplete') {
      return (
        <Button size="sm" variant="outline" className={buttonClass} onClick={() => onEdit(item.contractId!)}>
          {t.attention.complete}
        </Button>
      );
    }
    if (item.type === 'missing-contracts') {
      return (
        <Button size="sm" variant="outline" className={buttonClass} asChild>
          <Link to="/missing-contracts">{t.attention.look}</Link>
        </Button>
      );
    }
    if (item.type === 'mail-after-end' && item.paperlessUrl) {
      return (
        <Button size="sm" variant="outline" className={buttonClass} asChild>
          <a href={item.paperlessUrl} target="_blank" rel="noopener noreferrer">
            {t.attention.openDocument}
            <ExternalLink />
          </a>
        </Button>
      );
    }
    return (
      <Button size="sm" variant="outline" className={buttonClass} asChild>
        <ContractLink id={item.contractId!} className="hover:no-underline">
          {t.common.openContract}
        </ContractLink>
      </Button>
    );
  };
  const renderEntry = (item: AttentionItem) => (
    <Entry
      key={item.id}
      item={item}
      action={
        <>
          {actionFor(item)}
          <Button size="icon" variant="ghost" disabled={busy} aria-label={t.attention.hideNamed(titleOf(item))} title={t.attention.hide} onClick={() => onDismiss(item, true)}>
            <X />
          </Button>
        </>
      }
    >
      {item.type === 'price' && item.proposal && (
        <p>
          {formatPayment(item.proposal.current)} → <span className="font-medium">{formatPayment(item.proposal.proposed)}</span>
        </p>
      )}
    </Entry>
  );

  return (
    <Panel title={t.attention.title} flush>
      {items.length === 0 && (
        <p className="flex items-center gap-2 px-4 py-4 text-sm">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
          {t.attention.nothing}
        </p>
      )}
      <ul className="divide-y">{visible.map(renderEntry)}</ul>
      {single.length > PREVIEW && (
        <button
          type="button"
          className="min-h-11 w-full border-t px-4 text-left text-sm font-medium text-primary hover:bg-accent/60"
          onClick={() => setShowAll(!showAll)}
        >
          {showAll ? t.common.showFewer : t.common.showAll(single.length)}
        </button>
      )}

      {groups.map(({ type, entries }) => {
        const open = openGroup === type;
        const proposals = entries.flatMap((item) => item.proposal ?? []);
        return (
          <div key={type} className="border-t">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpenGroup(open ? null : type)}
              className="flex min-h-11 w-full items-center gap-2 px-4 py-2 text-left text-sm text-muted-foreground hover:bg-accent/60"
            >
              <span className="min-w-0 flex-1">{t.attention.groups[type](entries.length)}</span>
              <ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', open && 'rotate-180')} />
            </button>
            {open && (
              <>
                {proposals.length > 1 && (
                  <div className="px-4 pb-3">
                    <Button size="sm" className={buttonClass} onClick={() => onReview(proposals)}>
                      {t.attention.reviewAll}
                    </Button>
                  </div>
                )}
                <ul className="divide-y border-t">{entries.map(renderEntry)}</ul>
              </>
            )}
          </div>
        );
      })}

      {dismissed.length > 0 && (
        <Disclosure title={t.attention.hiddenCount(dismissed.length)} className="border-t px-4">
          <ul className="-mx-4 divide-y border-t">
            {dismissed.map((item) => (
              <Entry
                key={item.id}
                item={item}
                action={
                  <Button size="sm" variant="outline" className={buttonClass} disabled={busy} onClick={() => onDismiss(item, false)}>
                    <RotateCcw />
                    {t.attention.bringBack}
                  </Button>
                }
              />
            ))}
          </ul>
        </Disclosure>
      )}
    </Panel>
  );
};
