import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

const standard = rateLimit({
  windowMs: env.rateLimit.windowMs,
  limit: env.rateLimit.max,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, error: { message: 'Too many requests, please try again later' } },
});

const auth = rateLimit({
  windowMs: env.rateLimit.windowMs,
  limit: env.rateLimit.authMax,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { success: false, error: { message: 'Too many authentication attempts, please try again later' } },
});

// Sensitive, high-cost actions (join tokens, imports, certificate issue,
// backup/restore) get a tighter ceiling. Tests disable all rate limiting.
const sensitive = rateLimit({
  windowMs: env.rateLimit.windowMs,
  limit: Math.max(5, Math.floor(env.rateLimit.max / 10)),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.isTest,
  message: { success: false, error: { message: 'Too many requests, please try again later' } },
});

export { standard as apiLimiter, auth as authLimiter, sensitive as sensitiveLimiter };
