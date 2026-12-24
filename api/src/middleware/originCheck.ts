import cors from 'cors';
import { NextFunction, Request, Response } from 'express';

const allowedOrigins = (): string[] =>
  (process.env.APP_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

const isSameHost = (origin: string, host: string | undefined): boolean => {
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
};

const corsHeaders = cors({ origin: true, credentials: true, exposedHeaders: ['Retry-After'] });

/**
 * Browsers may only call the API from the host it is served on or from an
 * origin listed in APP_ORIGIN (comma-separated). Others are refused before any
 * route runs, because hiding the response would not stop a write. Clients
 * without an Origin header (curl, cron jobs) are not affected.
 */
export const originCheck = (req: Request, res: Response, next: NextFunction) => {
  const { origin, host } = req.headers;
  if (origin && !allowedOrigins().includes(origin) && !isSameHost(origin, host)) {
    return res.status(403).json({ error: 'Origin not allowed' });
  }
  return corsHeaders(req, res, next);
};
