import dotenv from 'dotenv';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { isStrongPassword } from '../utils/passwordPolicy.js';

const nodeEnv = process.env.NODE_ENV || 'development';
const isTest = nodeEnv === 'test';
const isProduction = nodeEnv === 'production';

// Anchor the environment file to this module so `npm run dev`, `npm start`,
// `npm run seed`, and direct `node server/src/...` invocations all load the
// same server/.env regardless of the terminal's current working directory.
const envFilePath = fileURLToPath(new URL('../../.env', import.meta.url));
if (isTest) {
  // Keep production-mode test subprocesses from loading real .env credentials.
  process.env.MADRASAH_AUTOMATED_TEST = 'true';
  for (const key of [
    'MONGO_URI',
    'JWT_SECRET',
    'UPSTASH_REDIS_REST_URL',
    'UPSTASH_REDIS_REST_TOKEN',
    'REDIS_KEY_PREFIX',
    'CLOUDINARY_CLOUD_NAME',
    'CLOUDINARY_API_KEY',
    'CLOUDINARY_API_SECRET',
    'JITSI_DOMAIN',
    'JITSI_APP_ID',
    'JITSI_KEY_ID',
    'JITSI_PRIVATE_KEY',
    'BACKUP_PROVIDER',
    'BACKUP_WEBHOOK_URL',
    'BACKUP_WEBHOOK_TOKEN',
    'ALLOW_RESTORE',
    'VERCEL',
    'VERCEL_ENV',
    'TRUST_PROXY_HOPS',
    'SEED_ADMIN_PASSWORD',
    'SEED_DEMO_PASSWORD',
  ]) {
    delete process.env[key];
  }
}
if (process.env.MADRASAH_AUTOMATED_TEST !== 'true') {
  dotenv.config({ path: envFilePath });
}

const toInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const isPlaceholder = (value) =>
  /PASTE_YOUR|replace-with|dev-only|change-me/i.test(value || '');
const isValidRedisKeyPrefix = (value) =>
  /^madrasah:[A-Za-z0-9][A-Za-z0-9:_-]{0,118}$/.test(value || '');

function jaasConfiguration() {
  const domain = process.env.JITSI_DOMAIN?.trim() || '';
  const appId = process.env.JITSI_APP_ID?.trim() || '';
  const keyId = process.env.JITSI_KEY_ID?.trim() || '';
  const privateKeyValue = process.env.JITSI_PRIVATE_KEY || '';
  const credentials = [appId, keyId, privateKeyValue];
  if (credentials.every((value) => !value)) {
    if (domain && domain.toLowerCase() !== '8x8.vc') {
      throw new Error('JITSI_DOMAIN must be 8x8.vc for JaaS');
    }
    return { domain: domain ? '8x8.vc' : '', appId: '', keyId: '', privateKey: null, configured: false };
  }
  if (!domain || credentials.some((value) => !value)) {
    throw new Error('JaaS configuration requires JITSI_DOMAIN, JITSI_APP_ID, JITSI_KEY_ID and JITSI_PRIVATE_KEY');
  }
  if (domain.toLowerCase() !== '8x8.vc') {
    throw new Error('JITSI_DOMAIN must be 8x8.vc for JaaS');
  }
  if (!/^vpaas-magic-cookie-[a-f0-9]{32}$/i.test(appId)) {
    throw new Error('JITSI_APP_ID must be a valid JaaS App ID');
  }
  if (!keyId.startsWith(`${appId}/`) || !/^[A-Za-z0-9_-]+$/.test(keyId.slice(appId.length + 1))) {
    throw new Error('JITSI_KEY_ID must belong to JITSI_APP_ID and include its key suffix');
  }

  const pem = privateKeyValue.replace(/\\n/g, '\n').trim();
  let privateKey;
  try {
    privateKey = crypto.createPrivateKey(pem);
  } catch {
    throw new Error('JITSI_PRIVATE_KEY must contain a valid RSA private key in PEM format');
  }
  if (
    privateKey.asymmetricKeyType !== 'rsa'
    || Number(privateKey.asymmetricKeyDetails?.modulusLength || 0) < 2048
  ) {
    throw new Error('JITSI_PRIVATE_KEY must be an RSA private key with at least 2048 bits');
  }
  return { domain: '8x8.vc', appId, keyId, privateKey, configured: true };
}

const flagEnabled = (value, fallback) => {
  if (value === undefined || value === '') return fallback;
  return ['true', '1', 'yes', 'on'].includes(String(value).trim().toLowerCase());
};

const mongoUri = isTest ? '' : process.env.MONGO_URI || (isProduction ? '' : 'mongodb://127.0.0.1:27017/madrasa');
const jwtSecret = isTest
  ? 'test-only-secret'
  : process.env.JWT_SECRET || (isProduction ? '' : 'dev-only-insecure-secret-change-me');
const corsOrigins = (process.env.CORS_ORIGINS || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const redisRestUrl = isTest ? '' : process.env.UPSTASH_REDIS_REST_URL?.trim() || '';
const redisRestToken = isTest ? '' : process.env.UPSTASH_REDIS_REST_TOKEN?.trim() || '';
const redisKeyPrefix = isTest
  ? 'madrasah:test'
  : process.env.REDIS_KEY_PREFIX?.trim() || (isProduction ? '' : 'madrasah:development');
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
  if (!isValidRedisKeyPrefix(redisKeyPrefix)) {
    problems.push('REDIS_KEY_PREFIX is required in production and must start with madrasah:');
  }
  if (process.env.VERCEL_ENV === 'preview' && redisKeyPrefix !== 'madrasah:preview') {
    problems.push('REDIS_KEY_PREFIX must be madrasah:preview for Vercel Preview deployments');
  }
  if (process.env.VERCEL_ENV === 'production' && redisKeyPrefix !== 'madrasah:production') {
    problems.push('REDIS_KEY_PREFIX must be madrasah:production for Vercel Production deployments');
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
const jaas = isTest
  ? { domain: '', appId: '', keyId: '', privateKey: null, configured: false }
  : jaasConfiguration();
if (!isValidRedisKeyPrefix(redisKeyPrefix)) {
  throw new Error('REDIS_KEY_PREFIX must start with madrasah: and contain a valid namespace');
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
    keyPrefix: redisKeyPrefix,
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
    cloudName: isTest ? '' : process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: isTest ? '' : process.env.CLOUDINARY_API_KEY || '',
    apiSecret: isTest ? '' : process.env.CLOUDINARY_API_SECRET || '',
    get configured() {
      return Boolean(this.cloudName && this.apiKey && this.apiSecret);
    },
  },
  // JaaS is opt-in; its signing key is never sent to client-facing code.
  jitsi: {
    ...jaas,
    get configured() {
      return Boolean(this.domain && this.appId && this.keyId && this.privateKey);
    },
  },
  // Backups are executed by an external, admin-configured service. The API only
  // records the real outcome returned by that service.
  backup: {
    provider: isTest ? 'none' : process.env.BACKUP_PROVIDER || 'none',
    webhookUrl: isTest ? '' : process.env.BACKUP_WEBHOOK_URL || '',
    webhookToken: isTest ? '' : process.env.BACKUP_WEBHOOK_TOKEN || '',
    restoreEnabled: isTest ? false : flagEnabled(process.env.ALLOW_RESTORE, false),
    get configured() {
      return ['webhook'].includes(this.provider) && Boolean(this.webhookUrl && this.webhookToken);
    },
  },
};
