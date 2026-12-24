import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Contract } from '@/types/contract';
import type { Overview } from '@/services/overviewService';
import { getCategoryDisplayName } from '@/config/categories';
import { formatCurrency } from '@/lib/currencyFormatter';
import { listLink } from '@/lib/overview';
import { plural } from '@/lib/matching';
import { Panel } from '@/components/Panel';
import { Choice, ContractLinks, Disclosure } from './Parts';

const PREVIEW = 6;

interface MoneyProps {
  money: Overview['money'];
  contracts: Contract[];
  /** Contracts that count as income only because the AI thinks so. */
  assumedIncome: number;
  onConfirm: () => void;
}

export const MoneySection = ({ money, contracts, assumedIncome, onConfirm }: MoneyProps) => {
  const [by, setBy] = useState<'category' | 'person'>('category');
  const [showAll, setShowAll] = useState(false);
  const rows = by === 'category' ? money.byCategory : money.byPerson;
  const visible = showAll ? rows : rows.slice(0, PREVIEW);
  const hasIncome = rows.some((row) => row.income > 0);

  return (
    <Panel title="Money per month">
      <div className="space-y-4">
        {money.totals.length === 0 && <p className="text-sm text-muted-foreground">No active contract has an amount yet.</p>}
        {money.totals.map(({ currency, expenses, income, net }) => (
          <dl key={currency} className="grid grid-cols-3 gap-3 text-sm">
            {[
              ['Expenses', formatCurrency(expenses, currency)],
              ...(income > 0
                ? [
                    ['Income', formatCurrency(income, currency)],
                    ['Net', `${net < 0 ? '−' : net > 0 ? '+' : ''}${formatCurrency(Math.abs(net), currency)}`],
                  ]
                : []),
            ].map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="break-words text-base font-semibold tabular-nums sm:text-lg">{value}</dd>
              </div>
            ))}
          </dl>
        ))}

        {rows.length > 0 && (
          <div className="space-y-2">
            <Choice
              label="Split by"
              value={by}
              onChange={(next) => {
                setBy(next);
                setShowAll(false);
              }}
              options={[
                { value: 'category', label: 'By category' },
                { value: 'person', label: 'By person' },
              ]}
            />
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="py-1 text-left font-normal">{by === 'category' ? 'Category' : 'Person'}</th>
                  <th className="py-1 text-right font-normal">Expenses</th>
                  {hasIncome && <th className="py-1 pl-3 text-right font-normal">Income</th>}
                </tr>
              </thead>
              <tbody className="divide-y border-t">
                {visible.map((row) => (
                  <tr key={`${row.name}|${row.currency}`}>
                    <td className="break-words py-2">
                      {row.name ? (
                        <Link
                          className="hover:underline"
                          to={listLink(by === 'category' ? { category: row.name } : { familyMember: row.name.trim() })}
                        >
                          {by === 'category' ? getCategoryDisplayName(row.name) : row.name}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">No person</span>
                      )}
                    </td>
                    <td className="py-2 text-right tabular-nums">{row.expenses > 0 ? formatCurrency(row.expenses, row.currency) : '–'}</td>
                    {hasIncome && (
                      <td className="py-2 pl-3 text-right tabular-nums">{row.income > 0 ? `+${formatCurrency(row.income, row.currency)}` : '–'}</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > PREVIEW && (
              <button type="button" className="min-h-9 text-sm font-medium text-primary hover:underline" onClick={() => setShowAll(!showAll)}>
                {showAll ? 'Show fewer' : `Show all ${rows.length}`}
              </button>
            )}
          </div>
        )}

        <div className="space-y-1 border-t pt-2">
          {assumedIncome > 0 && (
            <p className="py-1 text-sm text-muted-foreground">
              {plural(assumedIncome, 'contract')} {assumedIncome === 1 ? 'counts' : 'count'} as income only because the AI suggests it.{' '}
              <button type="button" className="font-medium text-primary hover:underline" onClick={onConfirm}>
                Confirm
              </button>
            </p>
          )}
          {money.withoutAmount.length > 0 && (
            <Disclosure title={`${plural(money.withoutAmount.length, 'active contract')} without an amount, not counted here`}>
              <ContractLinks ids={money.withoutAmount} contracts={contracts} />
            </Disclosure>
          )}
          <p className="text-xs text-muted-foreground">All active contracts, including drafts. Yearly and one-time amounts are spread over 12 months.</p>
        </div>
      </div>
    </Panel>
  );
};
