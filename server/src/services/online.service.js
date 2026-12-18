import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { unavailable } from '../utils/apiError.js';

const TOKEN_LIFETIME_SECONDS = 15 * 60;
const CLOCK_TOLERANCE_SECONDS = 30;

export function generateRoomName() {
  return `mms-${crypto.randomBytes(16).toString('hex')}`;
}

export function jitsiStatus() {
  const configured = env.jitsi.configured;
  return {
    provider: configured ? 'jaas' : 'unconfigured',
    configured,
    domain: configured ? env.jitsi.domain : null,
    note: configured
      ? 'JaaS meetings are available with short-lived, room-scoped tokens.'
      : 'JITSI_DOMAIN, JITSI_APP_ID, JITSI_KEY_ID and JITSI_PRIVATE_KEY must be configured on the server before live meetings can be joined.',
  };
}

export function createJitsiToken({ roomName, participantId, name, moderator = false, expiresAt }) {
  if (!env.jitsi.configured) throw unavailable(jitsiStatus().note);
  if (!/^mms-[a-f0-9]{32}$/.test(roomName || '')) {
    throw unavailable('This session does not have a valid authorized room');
  }

  const now = Math.floor(Date.now() / 1000);
  const exp = Math.min(
    Math.floor(new Date(expiresAt).getTime() / 1000),
    now + TOKEN_LIFETIME_SECONDS,
  );
  if (!Number.isFinite(exp) || exp <= now) {
    throw unavailable('This session has expired and cannot be joined');
  }

  const contextUser = {
    id: participantId,
    name: String(name || 'Madrasa participant').trim().slice(0, 120) || 'Madrasa participant',
  };
  if (moderator) contextUser.moderator = 'true';

  return jwt.sign(
    {
      aud: 'jitsi',
      iss: 'chat',
      sub: env.jitsi.appId,
      room: roomName,
      nbf: now - CLOCK_TOLERANCE_SECONDS,
      exp,
      context: {
        user: contextUser,
        features: {
          livestreaming: false,
          recording: false,
          transcription: false,
          'sip-inbound-call': false,
          'sip-outbound-call': false,
          'inbound-call': false,
          'outbound-call': false,
          'file-upload': false,
          'list-visitors': false,
        },
        room: { regex: false },
      },
    },
    env.jitsi.privateKey,
    {
      algorithm: 'RS256',
      header: { kid: env.jitsi.keyId, typ: 'JWT' },
    },
  );
}

export function buildJaasRoomName(roomName) {
  return `${env.jitsi.appId}/${roomName}`;
}
