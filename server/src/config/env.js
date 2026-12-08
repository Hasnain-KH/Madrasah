import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { isStrongPassword } from '../utils/passwordPolicy.js';

// Anchor the environment file to this module so `npm run dev`, `npm start`,
// `npm run seed`, and direct `node server/src/...` invocations all load the
// same server/.env regardless of the terminal's current working directory.
// dotenv does not overwrite values already supplied by the shell/CI.
const envFilePath = fileURLToPath(new URL('../../.env', import.meta.url));
dotenv.config({ path: envFilePath });

const toInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const isPlaceholder = (value) =>
  /PASTE_YOUR|replace-with|dev-only|change-me/i.test(value || '');

const flagEnabled = (value, fallback) => {
  if (value === undefined || value === '') return fallback;
  return ['true', '1', 'yes', 'on'].includes(String(value).trim().toLowerCase());
};

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

const mongoUri = process.env.MONGO_URI || (isProduction ? '' : 'mongodb://127.0.0.1:27017/madrasa');
const jwtSecret = process.env.JWT_SECRET || (isProduction ? '' : 'dev-only-insecure-secret-change-me');
const corsOrigins = (process.env.CORS_ORIGINS || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const redisRestUrl = process.env.UPSTASH_REDIS_REST_URL?.trim() || '';
const redisRestToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim() || '';
const defaultTrustProxyHops = process.env.VERCEL || isProduction ? 1 : 0;
const trustProxyHops = process.env.TRUST_PROXY_HOPS === undefined
  ? defaultTrustProxyHops
  : Number(process.env.TRUST_PROXY_HOPS);

if (isProduction) {
  const problems = [];
  if (!mongoUri || isPlaceholder(mongoUri)) {
    problems.push('MONGO_URI must be set to a real MongoDB connection string');
  }
  if (!jwtSecret || jwtSecret.length < 32 || isPlaceholder(jwtSecret)) {
    problems.push('JWT_SECRET must be a non-placeholder secret of at least 32 characters');
  }
  if (corsOrigins.includes('*')) {
    problems.push('CORS_ORIGINS cannot be * in production; list the allowed origins explicitly');
  }
  if (corsOrigins.length === 0 || corsOrigins.some((origin) => {
    try {
      const parsed = new URL(origin);
      return parsed.protocol !== 'https:' || parsed.origin !== origin;
    } catch {
      return true;
    }
  })) {
    problems.push('CORS_ORIGINS must contain exact HTTPS origins in production');
  }
  if (!redisRestUrl || !redisRestToken) {
    problems.push('UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required in production');
  } else {
    try {
      if (new URL(redisRestUrl).protocol !== 'https:') {
        problems.push('UPSTASH_REDIS_REST_URL must use HTTPS');
      }
    } catch {
      problems.push('UPSTASH_REDIS_REST_URL must be a valid HTTPS URL');
    }
  }
  if (!Number.isInteger(trustProxyHops) || trustProxyHops < 1 || trustProxyHops > 5) {
    problems.push('TRUST_PROXY_HOPS must be an integer between 1 and 5 in production');
  }
  if (problems.length) {
    // Message contains no environment values.
    throw new Error(`Invalid production environment configuration: ${problems.join('; ')}`);
  }
}

if (Boolean(redisRestUrl) !== Boolean(redisRestToken)) {
  throw new Error('UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must be configured together');
}
if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0 || trustProxyHops > 5) {
  throw new Error('TRUST_PROXY_HOPS must be an integer between 0 and 5');
}

export const env = {
  nodeEnv,
  isTest: nodeEnv === 'test',
  isProduction,
  isStrongPassword,
  isPlaceholder,
  trustProxyHops,
  port: toInt(process.env.PORT, 5000),
  host: process.env.HOST || '0.0.0.0',
  mongoUri,
  jwtSecret,
  jwtExpires: process.env.JWT_EXPIRES || '7d',
  corsOrigins,
  branding: {
    name: process.env.MADRASA_NAME || 'Madrasa Manager',
    logoUrl: process.env.MADRASA_LOGO_URL || '',
    address: process.env.MADRASA_ADDRESS || '',
  },
  rateLimit: {
    windowMs: toInt(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    max: toInt(process.env.RATE_LIMIT_MAX, 300),
    authMax: toInt(process.env.AUTH_RATE_LIMIT_MAX, 20),
  },
  redis: {
    restUrl: redisRestUrl,
    restToken: redisRestToken,
    get configured() {
      return Boolean(this.restUrl && this.restToken);
    },
  },
  seed: {
    adminEmail: process.env.SEED_ADMIN_EMAIL || 'admin@madrasa.local',
    // No default password: seed/bootstrap requires an explicit value.
    adminPassword: process.env.SEED_ADMIN_PASSWORD || '',
    adminName: process.env.SEED_ADMIN_NAME || 'System Administrator',
    demoData: flagEnabled(process.env.SEED_DEMO_DATA, !isProduction),
    demoPassword: process.env.SEED_DEMO_PASSWORD || '',
  },
  // Media storage is opt-in. Without all three values the media endpoints return
  // an explicit configuration-required state; the rest of the API keeps working.
  // Secrets stay server-side and are never forwarded to the client.
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
    get configured() {
      return Boolean(this.cloudName && this.apiKey && this.apiSecret);
    },
  },
  // The video provider is opt-in. Without all three values the API returns an
  // explicit configuration-required state; it never invents a working meeting.
  jitsi: {
    domain: process.env.JITSI_DOMAIN || '',
    appId: process.env.JITSI_APP_ID || '',
    apiSecret: process.env.JITSI_API_SECRET || '',
    get configured() {
      return Boolean(this.domain && this.appId && this.apiSecret);
    },
  },
  // Backups are executed by an external, admin-configured service. The API only
  // records the real outcome returned by that service.
  backup: {
    provider: process.env.BACKUP_PROVIDER || 'none',
    webhookUrl: process.env.BACKUP_WEBHOOK_URL || '',
    webhookToken: process.env.BACKUP_WEBHOOK_TOKEN || '',
    restoreEnabled: flagEnabled(process.env.ALLOW_RESTORE, false),
    get configured() {
      return ['webhook'].includes(this.provider) && Boolean(this.webhookUrl && this.webhookToken);
    },
  },
};
