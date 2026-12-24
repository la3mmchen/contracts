import { isIPv6 } from 'node:net';

/**
 * Limits failed logins, in memory (one API process, reset on restart).
 *
 * Each client address gets a number of failures per window. When many addresses
 * fail at once, that number drops for everyone. It never drops to zero, so
 * strangers can slow guessing down but cannot lock the owner out.
 */

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;
const MAX_FAILURES_UNDER_ATTACK = 3;
const ATTACK_THRESHOLD = 100;
const MAX_CLIENTS = 10_000;

interface Failures {
  count: number;
  resetAt: number;
}

/** IPv4 as is; IPv6 by its /56, because one connection owns a whole block. */
export const clientKey = (ip: string | undefined): string => {
  if (!ip) return 'unknown';
  const address = ip.replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '').replace(/%.*$/, '');
  if (!isIPv6(address)) return address;
  // The URL parser gives the canonical form, without embedded IPv4 notation.
  const [head, tail] = new URL(`http://[${address}]`).hostname.slice(1, -1).split('::');
  const start = head ? head.split(':') : [];
  const end = tail ? tail.split(':') : [];
  const groups = [...start, ...Array(8 - start.length - end.length).fill('0'), ...end];
  const block = groups.slice(0, 4).map((group) => group.padStart(4, '0')).join('');
  return `${block.slice(0, 14)}::/56`;
};

export class LoginLimiter {
  private clients = new Map<string, Failures>();
  private total: Failures = { count: 0, resetAt: 0 };

  constructor(private now: () => number = Date.now) {}

  /** Seconds until the client may try again, or 0 if it may try now. */
  retryAfter(ip: string | undefined): number {
    const now = this.now();
    const failures = this.clients.get(clientKey(ip));
    if (!failures || failures.resetAt <= now) return 0;
    const underAttack = this.total.resetAt > now && this.total.count >= ATTACK_THRESHOLD;
    const allowed = underAttack ? MAX_FAILURES_UNDER_ATTACK : MAX_FAILURES;
    return failures.count >= allowed ? Math.ceil((failures.resetAt - now) / 1000) : 0;
  }

  recordFailure(ip: string | undefined): void {
    const now = this.now();
    const key = clientKey(ip);
    this.total = this.next(this.total, now);
    const failures = this.next(this.clients.get(key), now);
    // Re-insert, so the map stays ordered by the latest failure.
    this.clients.delete(key);
    this.clients.set(key, failures);
    if (this.clients.size > MAX_CLIENTS) {
      this.clients.delete(this.clients.keys().next().value!);
    }
  }

  recordSuccess(ip: string | undefined): void {
    this.clients.delete(clientKey(ip));
  }

  private next(failures: Failures | undefined, now: number): Failures {
    return failures && failures.resetAt > now
      ? { count: failures.count + 1, resetAt: failures.resetAt }
      : { count: 1, resetAt: now + WINDOW_MS };
  }
}
