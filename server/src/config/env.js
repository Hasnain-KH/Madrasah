import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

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

const isStrongPassword = (value) =>
  typeof value === 'string' &&
  value.length >= 12 &&
  /[a-z]/.test(value) &&
  /[A-Z]/.test(value) &&
  /\d/.test(value) &&
  /[^A-Za-z0-9]/.test(value);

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
  if (problems.length) {
    // Message contains no environment values.
    throw new Error(`Invalid production environment configuration: ${problems.join('; ')}`);
  }
}

export const env = {
  nodeEnv,
  isTest: nodeEnv === 'test',
  isProduction,
  isStrongPassword,
  isPlaceholder,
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
