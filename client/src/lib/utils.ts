import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"
import { getCategories } from '@/config/categories';
import { t } from '@/i18n';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Check if a category is valid (exists in current categories list)
 */
export function isValidCategory(category: string): boolean {
  const validCategories = getCategories();
  return validCategories.includes(category);
}

/**
 * Format a date in a human-readable relative format
 * e.g., "5 minutes ago", "2 days ago", "3 weeks ago"
 */
export function formatRelativeTime(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diffInSeconds < 60) {
    return t.dates.justNow;
  }

  const diffInMinutes = Math.floor(diffInSeconds / 60);
  if (diffInMinutes < 60) {
    return t.dates.ago(diffInMinutes, 'minute');
  }

  const diffInHours = Math.floor(diffInMinutes / 60);
  if (diffInHours < 24) {
    return t.dates.ago(diffInHours, 'hour');
  }

  const diffInDays = Math.floor(diffInHours / 24);
  if (diffInDays < 7) {
    return t.dates.ago(diffInDays, 'day');
  }

  const diffInWeeks = Math.floor(diffInDays / 7);
  if (diffInWeeks < 4) {
    return t.dates.ago(diffInWeeks, 'week');
  }

  const diffInMonths = Math.floor(diffInDays / 30);
  if (diffInMonths < 12) {
    return t.dates.ago(diffInMonths, 'month');
  }

  const diffInYears = Math.floor(diffInDays / 365);
  return t.dates.ago(diffInYears, 'year');
}
