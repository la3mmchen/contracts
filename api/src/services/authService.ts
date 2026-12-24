import crypto from 'crypto';

/**
 * Stateless, HMAC-signed session tokens for single-shared-password auth.
 *
 * A token is `base64url(payloadJson).base64url(hmacSha256(payload, secret))`.
 * No server-side session store is needed: validity is proven by the signature
 * and an embedded expiry timestamp.
 */

const COOKIE_NAME = 'contracts_session';
const DEFAULT_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

interface TokenPayload {
  // "subject" - fixed for shared-password auth, kept for future extensibility
  sub: string;
  // issued-at (seconds) and expiry (seconds), unix epoch
  iat: number;
  exp: number;
}

const base64url = (input: Buffer | string): string =>
  Buffer.from(input).toString('base64url');

const ephemeralSecret = crypto.randomBytes(32).toString('hex');

const getSecret = (): string => {
  const secret = process.env.SESSION_SECRET;
  if (secret && secret.length > 0) {
    return secret;
  }
  // Fall back to the password so the app still works if only APP_PASSWORD is set.
  // Signing with the password means changing the password invalidates sessions.
  const password = process.env.APP_PASSWORD;
  if (password && password.length > 0) {
    return `derived:${password}`;
  }
  // No password: nobody can log in, so no session may be valid either.
  return ephemeralSecret;
};

const sign = (payload: string): string =>
  crypto.createHmac('sha256', getSecret()).update(payload).digest('base64url');

const hasPassword = (): boolean => Boolean(process.env.APP_PASSWORD?.trim());

/**
 * Auth is on unless AUTH_DISABLED=true is set and there is no APP_PASSWORD.
 * A password always wins, and a missing one never opens the API by accident.
 */
export const isAuthEnabled = (): boolean =>
  hasPassword() || process.env.AUTH_DISABLED !== 'true';

/** Stop the start when auth is on but nobody could log in. */
export const assertAuthConfigured = (): void => {
  if (isAuthEnabled() && !hasPassword()) {
    console.error(
      'APP_PASSWORD is not set. Set it, or set AUTH_DISABLED=true to run without a login ' +
        '(only for local use or behind a proxy that asks for a login).'
    );
    process.exit(1);
  }
  if (!isAuthEnabled()) {
    console.warn('AUTH_DISABLED=true: everyone who can reach this API can read and change all contracts.');
  }
};

/** Number of reverse proxies in front of the API (TRUST_PROXY_HOPS, default 0). */
export const trustedProxyHops = (): number => {
  const value = process.env.TRUST_PROXY_HOPS?.trim() || '0';
  if (!/^\d$/.test(value)) {
    console.error('TRUST_PROXY_HOPS must be a number from 0 to 9.');
    process.exit(1);
  }
  return Number(value);
};

const timingSafeEqual = (a: string, b: string): boolean => {
  const aBuf = Buffer.from(a);
  const bBuf = Buffer.from(b);
  if (aBuf.length !== bBuf.length) {
    // Compare against itself to keep timing roughly constant, then fail.
    crypto.timingSafeEqual(aBuf, aBuf);
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
};

/** Verify a submitted plaintext password against APP_PASSWORD. */
export const verifyPassword = (candidate: string): boolean => {
  const expected = process.env.APP_PASSWORD || '';
  if (!expected) return false;
  return timingSafeEqual(candidate, expected);
};

/**
 * Verify a machine-client API token against API_TOKEN.
 *
 * This is a separate credential from the interactive APP_PASSWORD so that
 * automation (backup cron, CI, scripts) can authenticate with a token that can
 * be rotated independently of the human login password. Sent as
 * `Authorization: Bearer <token>` or the `X-API-Key` header.
 */
export const verifyApiToken = (candidate: string): boolean => {
  const expected = process.env.API_TOKEN || '';
  if (!expected || !candidate) return false;
  return timingSafeEqual(candidate, expected);
};


/** Create a signed session token valid for maxAgeSeconds. */
export const createToken = (maxAgeSeconds: number = DEFAULT_MAX_AGE_SECONDS): string => {
  const now = Math.floor(Date.now() / 1000);
  const payload: TokenPayload = {
    sub: 'shared',
    iat: now,
    exp: now + maxAgeSeconds,
  };
  const encodedPayload = base64url(JSON.stringify(payload));
  const signature = sign(encodedPayload);
  return `${encodedPayload}.${signature}`;
};

/** Validate a token's signature and expiry. Returns true if valid. */
export const verifyToken = (token: string | undefined): boolean => {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encodedPayload, signature] = parts;

  const expectedSignature = sign(encodedPayload);
  if (!timingSafeEqual(signature, expectedSignature)) return false;

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as TokenPayload;
    const now = Math.floor(Date.now() / 1000);
    return typeof payload.exp === 'number' && payload.exp > now;
  } catch {
    return false;
  }
};

/** Read the session token from a Cookie header value. */
export const parseSessionCookie = (cookieHeader: string | undefined): string | undefined => {
  if (!cookieHeader) return undefined;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const index = pair.indexOf('=');
    if (index === -1) continue;
    const name = pair.slice(0, index).trim();
    if (name === COOKIE_NAME) {
      return decodeURIComponent(pair.slice(index + 1).trim());
    }
  }
  return undefined;
};

/** Build a Set-Cookie header string for a session token. */
export const buildSessionCookie = (
  token: string,
  maxAgeSeconds: number = DEFAULT_MAX_AGE_SECONDS
): string => {
  const attrs = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (process.env.NODE_ENV === 'production') {
    attrs.push('Secure');
  }
  return attrs.join('; ');
};

/** Build a Set-Cookie header string that clears the session cookie. */
export const buildClearSessionCookie = (): string => {
  const attrs = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (process.env.NODE_ENV === 'production') {
    attrs.push('Secure');
  }
  return attrs.join('; ');
};

export const SESSION_COOKIE_NAME = COOKIE_NAME;
