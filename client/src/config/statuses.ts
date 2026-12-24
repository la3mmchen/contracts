import { t } from '@/i18n';
import { getConfig } from '../services/config';

// Default statuses if no environment variable is provided
const DEFAULT_STATUSES = [
  'active',
  'expired',
  'cancelled',
  'terminated',
  'closed'
] as const;

// Load statuses from runtime config or use defaults
export const getStatuses = (): readonly string[] => {
  // Try to get statuses from runtime config
  const config = getConfig();
  if (config?.STATUSES) {
    return config.STATUSES.split(',').map(status => status.trim()) as readonly string[];
  }
  
  return DEFAULT_STATUSES;
};

// Name of a status for the screen. Unknown ones are capitalized.
export const getStatusDisplayName = (status: string): string => {
  return (t.statuses as Record<string, string>)[status] ?? status.charAt(0).toUpperCase() + status.slice(1);
};

// Type for status values
export type Status = ReturnType<typeof getStatuses>[number];
