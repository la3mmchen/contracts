import { differenceInCalendarDays, format, isValid, parseISO } from 'date-fns';

const parse = (value?: string | null): Date | null => {
  if (!value) return null;
  const date = parseISO(value);
  return isValid(date) ? date : null;
};

export const formatDate = (value?: string | null, fallback = '–'): string => {
  const date = parse(value);
  return date ? format(date, 'd MMM yyyy') : fallback;
};

export const formatDateTime = (value?: string | null, fallback = '–'): string => {
  const date = parse(value);
  return date ? format(date, 'd MMM yyyy, HH:mm') : fallback;
};

/** Whole days from today until the date; negative when it has passed. */
export const daysUntil = (value?: string | null): number | null => {
  const date = parse(value);
  return date ? differenceInCalendarDays(date, new Date()) : null;
};

export const describeDaysUntil = (days: number): string => {
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days > 1) return `in ${days} days`;
  return days === -1 ? 'yesterday' : `${-days} days ago`;
};

export type Freshness = 'fresh' | 'old' | 'stale';

/** Old after roughly 3 months without an update, stale after 6. */
export const getFreshness = (updatedAt: string): Freshness => {
  const days = daysUntil(updatedAt);
  if (days === null || days > -90) return 'fresh';
  return days > -180 ? 'old' : 'stale';
};
