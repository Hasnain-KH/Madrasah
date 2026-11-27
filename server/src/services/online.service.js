import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { unavailable } from '../utils/apiError.js';

export function generateRoomName() {
  return `mms-${crypto.randomBytes(16).toString('hex')}`;
}

function safeDomain(value) {
  return String(value).replace(/^https?:\/\//i, '').replace(/\/.*$/, '').trim();
}

export function jitsiStatus() {
  const configured = env.jitsi.configured;
  return {
    provider: configured ? 'jitsi' : 'unconfigured',
    configured,
    domain: configured ? safeDomain(env.jitsi.domain) : null,
    note: configured
      ? 'Short-lived signed meeting links are available.'
      : 'JITSI_DOMAIN, JITSI_APP_ID and JITSI_API_SECRET must be configured on the server before live meetings can be joined.',
  };
}

function base64Url(value) {
  return Buffer.from(value).toString('base64url');
}

// HS256 JWT accepted by a self-hosted Jitsi deployment configured with the
// same app id and API secret. The secret never leaves the server.
export function createJitsiToken({ roomName, name, moderator = false, expiresAt }) {
  if (!env.jitsi.configured) throw unavailable(jitsiStatus().note);

  const now = Math.floor(Date.now() / 1000);
  const maxExpiry = Math.floor(expiresAt.getTime() / 1000) + 15 * 60;
  const exp = Math.min(maxExpiry, now + 2 * 60 * 60);
  if (exp <= now) throw unavailable('This session has expired and cannot be joined');

  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64Url(
    JSON.stringify({
      iss: env.jitsi.appId,
      aud: env.jitsi.appId,
      sub: safeDomain(env.jitsi.domain),
      iat: now,
      exp,
      room: roomName,
      context: {
        user: {
          name: String(name || 'Madrasa user').slice(0, 120),
          moderator,
        },
        features: {
          recording: false,
          livestreaming: false,
          transcription: false,
          'breakout-rooms': false,
          'file-upload': false,
        },
      },
    }),
  );
  const unsigned = `${header}.${payload}`;
  const signature = crypto
    .createHmac('sha256', env.jitsi.apiSecret)
    .update(unsigned)
    .digest('base64url');
  return `${unsigned}.${signature}`;
}

export function buildJoinUrl({ roomName, token }) {
  return `https://${safeDomain(env.jitsi.domain)}/${encodeURIComponent(roomName)}?jwt=${token}`;
}
