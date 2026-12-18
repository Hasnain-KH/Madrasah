import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import jwt from 'jsonwebtoken';
import { afterEach, describe, expect, it } from '@jest/globals';
import {
  authAs,
  createClass,
  createParentUser,
  createStudent,
  createTeacher,
  linkGuardian,
  post,
  patch,
  get,
} from './helpers.js';
import { env } from '../src/config/env.js';

const appId = 'vpaas-magic-cookie-0123456789abcdef0123456789abcdef';
const keyId = `${appId}/test-key-01`;
const originalJitsi = env.jitsi;

function generatedKeys() {
  return crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
}

function useJaas(privateKey, publicKey) {
  env.jitsi = {
    domain: '8x8.vc',
    appId,
    keyId,
    privateKey,
    configured: true,
  };
  return publicKey;
}

function runEnvProbe({ domain = '8x8.vc', app = appId, kid = keyId, pem }) {
  const envModule = new URL('../src/config/env.js', import.meta.url).href;
  return spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `import(${JSON.stringify(envModule)}).then(({ env }) => process.stdout.write(String(env.jitsi.configured)))`,
    ],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        NODE_ENV: 'development',
        MADRASAH_AUTOMATED_TEST: 'true',
        JITSI_DOMAIN: domain,
        JITSI_APP_ID: app,
        JITSI_KEY_ID: kid,
        JITSI_PRIVATE_KEY: pem,
      },
    },
  );
}

afterEach(() => {
  env.jitsi = originalJitsi;
});

describe('JaaS configuration and RS256 authorization', () => {
  it('accepts multiline and escaped-newline RSA PEM values while rejecting invalid configuration', () => {
    const { privateKey } = generatedKeys();
    const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
    const multiline = runEnvProbe({ pem });
    const escaped = runEnvProbe({ pem: pem.replace(/\n/g, '\\n') });
    expect(multiline.status).toBe(0);
    expect(multiline.stdout).toBe('true');
    expect(escaped.status).toBe(0);
    expect(escaped.stdout).toBe('true');

    const invalidPem = runEnvProbe({ pem: 'not-a-private-key' });
    expect(invalidPem.status).not.toBe(0);
    expect(invalidPem.stderr).toMatch(/valid RSA private key/i);
    expect(invalidPem.stderr).not.toContain('not-a-private-key');

    const invalidKid = runEnvProbe({ pem, kid: `${appId}-wrong/key` });
    expect(invalidKid.status).not.toBe(0);
    expect(invalidKid.stderr).toMatch(/must belong to JITSI_APP_ID/i);

    const wrongDomain = runEnvProbe({ pem, domain: 'meet.example.invalid' });
    expect(wrongDomain.status).not.toBe(0);
    expect(wrongDomain.stderr).toMatch(/must be 8x8\.vc/i);
  });

  it('signs exact-room, short-lived JWTs and keeps moderator privileges role-specific', async () => {
    const { privateKey, publicKey } = generatedKeys();
    useJaas(privateKey, publicKey);
    const fixture = await (async () => {
      const teacher = await createTeacher({
        name: 'Synthetic Teacher',
        email: 'jaas-teacher@test.local',
        employeeId: 'JAAS-T1',
      });
      const classDoc = await createClass({
        name: 'Synthetic Class',
        category: 'Hifz',
        academicYear: '2026/27',
        teachers: [teacher.teacher._id],
      });
      const student = await createStudent({
        admissionNumber: 'JAAS-S1',
        firstName: 'Synthetic',
        lastName: 'Student',
        currentClass: classDoc._id,
        assignedTeacher: teacher.teacher._id,
      });
      const parent = await createParentUser({
        name: 'Synthetic Parent',
        email: 'jaas-parent@test.local',
      });
      await linkGuardian(parent.parent, student);
      return {
        teacher,
        classDoc,
        student,
        teacherToken: await authAs(teacher.user),
        parentToken: await authAs(parent.user),
      };
    })();

    const peer = await createStudent({
      admissionNumber: 'JAAS-PEER',
      firstName: 'Class',
      lastName: 'Peer',
      currentClass: fixture.classDoc._id,
      assignedTeacher: fixture.teacher.teacher._id,
    });
    const sessionResponse = await post('/api/online-sessions', fixture.teacherToken).send({
      title: 'Synthetic JaaS lesson',
      class: String(fixture.classDoc._id),
      teacher: String(fixture.teacher.teacher._id),
      startsAt: new Date(Date.now() - 60_000).toISOString(),
      endsAt: new Date(Date.now() + 60 * 60_000).toISOString(),
      participants: [String(fixture.student._id), String(peer._id)],
    });
    expect(sessionResponse.status).toBe(201);
    const sessionId = sessionResponse.body.data._id;

    const teacherJoin = await post(`/api/online-sessions/${sessionId}/join`, fixture.teacherToken).send({});
    const parentJoin = await post(`/api/online-sessions/${sessionId}/join`, fixture.parentToken).send({
      student: String(fixture.student._id),
    });
    expect(teacherJoin.status).toBe(200);
    expect(teacherJoin.headers['cache-control']).toBe('no-store');
    expect(parentJoin.status).toBe(200);

    const teacherToken = teacherJoin.body.data.token;
    const parentToken = parentJoin.body.data.token;
    const teacherClaims = jwt.verify(teacherToken, publicKey, { algorithms: ['RS256'] });
    const parentClaims = jwt.verify(parentToken, publicKey, { algorithms: ['RS256'] });
    const roomName = teacherJoin.body.data.roomName.slice(`${appId}/`.length);
    expect(sessionResponse.body.data).not.toHaveProperty('roomName');

    expect(jwt.decode(teacherToken, { complete: true }).header).toEqual({
      alg: 'RS256',
      typ: 'JWT',
      kid: keyId,
    });
    expect(teacherClaims).toEqual(expect.objectContaining({
      aud: 'jitsi',
      iss: 'chat',
      sub: appId,
      room: roomName,
    }));
    expect(teacherClaims.exp).toBeLessThanOrEqual(Math.floor(new Date(sessionResponse.body.data.endsAt).getTime() / 1000));
    expect(teacherClaims.exp - Math.floor(Date.now() / 1000)).toBeLessThanOrEqual(15 * 60);
    expect(teacherClaims.nbf).toBeLessThanOrEqual(Math.floor(Date.now() / 1000));
    expect(teacherClaims.context.user.moderator).toBe('true');
    expect(parentClaims.context.user).not.toHaveProperty('moderator');
    expect(parentClaims.context.user).not.toHaveProperty('email');
    expect(parentClaims.context.user).not.toHaveProperty('avatar');
    expect(parentClaims.context.user.id).not.toBe(teacherClaims.context.user.id);
    expect(teacherClaims.context.room).toEqual({ regex: false });
    expect(Object.values(teacherClaims.context.features).every((enabled) => enabled === false)).toBe(true);
    expect(teacherJoin.body.data.roomName).toBe(`${appId}/${roomName}`);

    const unauthorized = await post(`/api/online-sessions/${sessionId}/join`, fixture.parentToken).send({
      student: '507f1f77bcf86cd799439011',
    });
    expect(unauthorized.status).toBe(403);
    const path = '/api/online-sessions/' + sessionId;
    const detail = await get(path, fixture.parentToken);
    expect(detail.status).toBe(200);
    for (const field of ['participants', 'history', 'roomName']) expect(detail.body.data).not.toHaveProperty(field);
    expect((await post(path + '/leave', fixture.parentToken).send({ student: String(peer._id) })).status).toBe(403);
    expect((await post(`/api/online-sessions/${sessionId}/join`, fixture.parentToken).send({ student: String(peer._id) })).status).toBe(403);
    expect((await post(`/api/online-sessions/${sessionId}/join`).send({})).status).toBe(401);

    const { OnlineSessionAttendance } = await import('../src/models/OnlineSessionAttendance.js');
    expect(await OnlineSessionAttendance.countDocuments({ session: sessionId })).toBe(0);
    await fixture.student.updateOne({ isActive: false });
    const inactiveJoin = await post(path + '/join', fixture.parentToken).send({ student: String(fixture.student._id) });
    expect(inactiveJoin.status).toBe(403);
  });

  it('returns configuration-required without credentials and rejects cancelled or expired sessions', async () => {
    const { privateKey, publicKey } = generatedKeys();
    useJaas(privateKey, publicKey);
    const teacher = await createTeacher({
      name: 'Synthetic Status Teacher',
      email: 'jaas-status-teacher@test.local',
      employeeId: 'JAAS-T2',
    });
    const classDoc = await createClass({
      name: 'Synthetic Status Class',
      category: 'Hifz',
      academicYear: '2026/27',
      teachers: [teacher.teacher._id],
    });
    const student = await createStudent({
      admissionNumber: 'JAAS-S2',
      firstName: 'Synthetic',
      lastName: 'Learner',
      currentClass: classDoc._id,
      assignedTeacher: teacher.teacher._id,
    });
    const teacherToken = await authAs(teacher.user);
    const payload = {
      title: 'Synthetic JaaS status lesson',
      class: String(classDoc._id),
      teacher: String(teacher.teacher._id),
      startsAt: new Date(Date.now() - 60_000).toISOString(),
      endsAt: new Date(Date.now() + 60 * 60_000).toISOString(),
      participants: [String(student._id)],
    };

    const created = await post('/api/online-sessions', teacherToken).send(payload);
    expect(created.status).toBe(201);
    const { OnlineSession } = await import('../src/models/OnlineSession.js');
    await OnlineSession.findByIdAndUpdate(created.body.data._id, { status: 'cancelled' });
    expect((await post(`/api/online-sessions/${created.body.data._id}/join`, teacherToken).send({})).status).toBe(409);

    const expired = await post('/api/online-sessions', teacherToken).send({
      ...payload,
      title: 'Synthetic expired lesson',
    });
    expect(expired.status).toBe(201);
    await OnlineSession.findByIdAndUpdate(expired.body.data._id, {
      endsAt: new Date(Date.now() - 1000),
    });
    expect((await post(`/api/online-sessions/${expired.body.data._id}/join`, teacherToken).send({})).status).toBe(409);

    const unconfigured = { domain: '', appId: '', keyId: '', privateKey: null, configured: false };
    env.jitsi = unconfigured;
    const disabled = await post('/api/online-sessions', teacherToken).send({
      ...payload,
      title: 'Synthetic unconfigured lesson',
    });
    expect(disabled.status).toBe(201);
    const unavailableResponse = await post(`/api/online-sessions/${disabled.body.data._id}/join`, teacherToken).send({});
    expect(unavailableResponse.status).toBe(503);
    expect(unavailableResponse.body.error.message).toMatch(/JITSI_PRIVATE_KEY/i);
    useJaas(privateKey, publicKey);
    const enabled = await post('/api/online-sessions/' + disabled.body.data._id + '/join', teacherToken).send({});
    expect(enabled.status).toBe(200);
  });

  it('keeps scheduled edits scoped, rechecks moderator assignment and clears corrected attendance times', async () => {
    const { privateKey, publicKey } = generatedKeys();
    useJaas(privateKey, publicKey);
    const { user, teacher } = await createTeacher({ name: 'QA Teacher', email: 'edit@test.local', employeeId: 'JAAS-EDIT' });
    const group = await createClass({ teachers: [teacher._id] });
    const student = await createStudent({ currentClass: group._id });
    const token = await authAs(user);
    const start = Date.now() - 60000;
    const created = await post('/api/online-sessions', token).send({
      title: 'QA schedule', class: String(group._id),
      startsAt: new Date(start).toISOString(),
      endsAt: new Date(Date.now() + 3600000).toISOString(),
    });
    expect(created.status).toBe(201);
    const path = '/api/online-sessions/' + created.body.data._id;
    expect((await patch(path, token).send({ teacher: String(student._id) })).status).toBe(403);
    expect((await patch(path, token).send({ endsAt: new Date(0).toISOString() })).status).toBe(400);
    const updated = await patch(path, token).send({ endsAt: new Date(start + 31 * 60_000).toISOString() });
    expect(updated.status).toBe(200);
    expect(updated.body.data.durationMinutes).toBe(31);
    const mark = (status) => post(path + '/attendance', token).send({ student: String(student._id), status });
    expect((await mark('joined')).status).toBe(200);
    expect((await mark('left')).status).toBe(200);
    expect((await mark('absent')).status).toBe(200);
    const attendance = await get(path + '/attendance', token);
    expect(attendance.body.data.rows[0].status).toBe('absent');
    expect(attendance.body.data.rows[0].joinedAt).toBeUndefined();
    expect(attendance.body.data.rows[0].leftAt).toBeUndefined();
    await group.updateOne({ $pull: { teachers: teacher._id } });
    expect((await post(path + '/join', token).send({})).status).toBe(403);
  });
});
