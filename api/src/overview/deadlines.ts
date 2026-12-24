import { ContractTerms } from '../types/contract';

const iso = (date: Date) => date.toISOString().slice(0, 10);
const parse = (value: string) => new Date(`${value.slice(0, 10)}T00:00:00Z`);

/** Add months; the 31st becomes the last day of a shorter month. */
export function addMonths(value: string, months: number): string {
  const date = parse(value);
  const day = date.getUTCDate();
  // From month end to month end: 30 June + 6 months is 31 December.
  const isMonthEnd = new Date(date.getTime() + 864e5).getUTCDate() === 1;
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months + 1, 0));
  if (!isMonthEnd) lastDay.setUTCDate(Math.min(day, lastDay.getUTCDate()));
  return iso(lastDay);
}

function subtractNotice(value: string, terms: ContractTerms): string {
  const amount = terms.noticeValue ?? 0;
  if (terms.noticeUnit === 'months') return addMonths(value, -amount);
  return iso(new Date(parse(value).getTime() - amount * (terms.noticeUnit === 'weeks' ? 7 : 1) * 864e5));
}

export interface Deadline {
  cancelBy: string | null; // last day to give notice
  endsOn: string | null; // the contract then ends on
  anyTime: boolean; // no fixed term any more, only the notice period counts
  overdue: boolean; // the known term is over and it is not known how it renewed
}

/** The next chance to cancel. Returns null if too little is known. */
export function nextDeadline(terms: ContractTerms | undefined, today: string): Deadline | null {
  if (!terms || terms.noticeValue === undefined || !terms.noticeUnit) return null;
  const fixed = (endsOn: string): Deadline => ({ cancelBy: subtractNotice(endsOn, terms), endsOn, anyTime: false, overdue: false });
  const anyTime: Deadline = { cancelBy: null, endsOn: null, anyTime: true, overdue: false };

  if (terms.termEnd) {
    let next = fixed(terms.termEnd);
    if (next.cancelBy! >= today) return next;
    if (terms.renewalMonths) {
      for (let i = 1; next.cancelBy! < today; i++) next = fixed(addMonths(terms.termEnd, i * terms.renewalMonths));
      return next;
    }
    // Zero: runs on without a new fixed term.
    if (terms.renewalMonths === 0 && terms.termEnd < today) return anyTime;
  }
  if (terms.noticeTo === 'year-end') {
    const year = Number(today.slice(0, 4));
    const next = fixed(`${year}-12-31`);
    return next.cancelBy! >= today ? next : fixed(`${year + 1}-12-31`);
  }
  if (terms.noticeTo && terms.noticeTo !== 'term-end') return anyTime;
  return terms.termEnd ? { cancelBy: null, endsOn: terms.termEnd, anyTime: false, overdue: true } : null;
}
