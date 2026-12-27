import { Request, RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';

/**
 * Per-account limiter (keyed by uid, so one user can't use many IPs to dodge it).
 * In-memory: correct for a single server instance. With several instances, switch to a shared store (Redis).
 */
export function perUser(windowMs: number, max: number, message: string): RequestHandler {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req: Request) => `uid:${req.uid ?? 'anon'}`,
    message: { error: message },
  });
}

/** Coarse per-IP limiter placed BEFORE authentication to blunt token-guessing and floods. */
export function perIp(windowMs: number, max: number): RequestHandler {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Slow down.' },
  });
}
