import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { env } from '../src/config/env.js';
import { runSeed } from '../src/scripts/seed.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { Notification, ParentNotification } from '../src/models/Notification.js';
import { Parent } from '../src/models/Parent.js';
import { User } from '../src/models/User.js';
import {
  app,
  authAs,
  createStudent,
  createUser,
  del,
  get,
  patch,
  post,
} from './helpers.js';
import request from 'supertest';

const ADMIN_PASSWORD = 'SeedAdmin@123';
const TEMP_PASSWORD = 'TempPass@123';
const FINAL_PASSWORD = 'FinalPass@123';

async function provisionTeacher(adminToken, email = 'onboard-teacher@test.local') {
  const response = await post('/api/teachers', adminToken).send({
    name: 'Onboard Teacher',
    email,
    password: TEMP_PASSWORD,
    employeeId: `EMP-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
  });
  expect(response.status).toBe(201);
  return response.body.data;
}

async function provisionParent(adminToken, email = 'onboard-parent@test.local') {
  const response = await post('/api/parents', adminToken).send({
    name: 'Onboard Parent',
    email,
    password: TEMP_PASSWORD,
    phone: '03001234567',
    relation: 'Father',
  });
  expect(response.status).toBe(201);
  return response.body.data;
}

async function changeTempPassword(token, currentPassword = TEMP_PASSWORD) {
  const response = await post('/api/auth/change-password', token).send({
    currentPassword,
    newPassword: FINAL_PASSWORD,
  });
  expect(response.status).toBe(200);
  return response.body.data;
}

describe('Onboarding and account security', () => {
  it('creates the initial admin via seed without demo data when demo seeding is off', async () => {
    const result = await runSeed({ adminPassword: ADMIN_PASSWORD, demoData: false });
    expect(result.demoData).toBe(false);
    expect(result.admin.role).toBe('admin');

    const admin = await User.findOne({ email: env.seed.adminEmail }).select('+password');
    expect(admin).toBeTruthy();
    expect(admin.password).not.toBe(ADMIN_PASSWORD);
    expect(await bcrypt.compare(ADMIN_PASSWORD, admin.password)).toBe(true);
    expect(await User.exists({ email: 'teacher@madrasa.local' })).toBeFalsy();
  });

  it('gates production seeding behind an explicit strong admin password without printing it', () => {
    const seedUrl = new URL('../src/scripts/seed.js', import.meta.url).href;
    const serverDir = fileURLToPath(new URL('..', import.meta.url));
    const result = spawnSync(process.execPath, [fileURLToPath(new URL('../src/scripts/seed.js', import.meta.url))], {
      cwd: serverDir,
      encoding: 'utf8',
      env: {
        ...process.env,
        NODE_ENV: 'production',
        MONGO_URI: 'mongodb://127.0.0.1:27017/madrasa',
        JWT_SECRET: 'production-test-secret-with-at-least-32-chars',
        CORS_ORIGINS: 'https://frontend.example.test',
        UPSTASH_REDIS_REST_URL: 'https://redis.example.test',
        UPSTASH_REDIS_REST_TOKEN: 'test-token',
        REDIS_KEY_PREFIX: 'madrasah:test',
        SEED_DEMO_DATA: 'false',
        SEED_ADMIN_PASSWORD: 'weak',
      },
    });
    const output = `${result.stdout || ''}${result.stderr || ''}`;
    expect(result.status).not.toBe(0);
    expect(output).toContain('SEED_ADMIN_PASSWORD');
    expect(output).not.toContain('weak');
    expect(seedUrl).toContain('seed.js');
  });

  it('defaults production demo data to off and only enables it explicitly', () => {
    const envUrl = new URL('../src/config/env.js', import.meta.url).href;
    const serverDir = fileURLToPath(new URL('..', import.meta.url));
    const probe = 'import(process.argv[1]).then(({ env }) => console.log(JSON.stringify({ demoData: env.seed.demoData })))';
    const run = (demoValue) => spawnSync(process.execPath, ['--input-type=module', '-e', probe, envUrl], {
      cwd: serverDir,
      encoding: 'utf8',
      env: {
        ...process.env,
        NODE_ENV: 'production',
        MONGO_URI: 'mongodb://127.0.0.1:27017/madrasa',
        JWT_SECRET: 'production-test-secret-with-at-least-32-chars',
        CORS_ORIGINS: 'https://frontend.example.test',
        UPSTASH_REDIS_REST_URL: 'https://redis.example.test',
        UPSTASH_REDIS_REST_TOKEN: 'test-token',
        REDIS_KEY_PREFIX: 'madrasah:test',
        SEED_DEMO_DATA: demoValue,
      },
    });

    expect(JSON.parse(run('').stdout.trim()).demoData).toBe(false);
    expect(JSON.parse(run('true').stdout.trim()).demoData).toBe(true);
  });

  it('logs in the seeded admin and rejects invalid, weak and deactivated logins', async () => {
    await runSeed({ adminPassword: ADMIN_PASSWORD, demoData: false });
    const response = await request(app())
      .post('/api/auth/login')
      .send({ email: env.seed.adminEmail, password: ADMIN_PASSWORD });
    expect(response.status).toBe(200);
    expect(response.body.data.user.role).toBe('admin');
    expect(response.body.data.user.password).toBeUndefined();

    const badPassword = await request(app())
      .post('/api/auth/login')
      .send({ email: env.seed.adminEmail, password: 'WrongPass@123' });
    expect(badPassword.status).toBe(401);

    const weak = await post('/api/users', response.body.data.token).send({
      name: 'Weak User',
      email: 'weak-onboard@test.local',
      password: '123',
      role: 'teacher',
    });
    expect(weak.status).toBe(400);

    await User.updateOne({ email: env.seed.adminEmail }, { isActive: false });
    const disabled = await request(app())
      .post('/api/auth/login')
      .send({ email: env.seed.adminEmail, password: ADMIN_PASSWORD });
    expect(disabled.status).toBe(401);
  });

  it('hashes provisioned teacher passwords, forces first change and records audit/notification', async () => {
    const admin = await createUser({ name: 'Provision Admin', email: 'prov-admin@test.local', role: 'admin' });
    const adminToken = await authAs(admin);
    const teacher = await provisionTeacher(adminToken);

    const user = await User.findById(teacher.user).select('+password');
    expect(user.role).toBe('teacher');
    expect(user.password).not.toBe(TEMP_PASSWORD);
    expect(await bcrypt.compare(TEMP_PASSWORD, user.password)).toBe(true);
    expect(user.mustChangePassword).toBe(true);

    const login = await request(app())
      .post('/api/auth/login')
      .send({ email: user.email, password: TEMP_PASSWORD });
    expect(login.status).toBe(200);
    expect(login.body.data.user.mustChangePassword).toBe(true);
    const teacherToken = login.body.data.token;

    expect((await get('/api/auth/me', teacherToken)).status).toBe(200);
    const blocked = await get('/api/teachers', teacherToken);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.message).toMatch(/password change required/i);
    expect((await post('/api/teachers', teacherToken).send({})).status).toBe(403);

    const audit = await AuditLog.findOne({ action: 'TEACHER_CREATED', resourceId: teacher._id });
    expect(audit).toBeTruthy();
    const note = await Notification.findOne({ recipient: user._id, title: /teacher account is ready/i });
    expect(note).toBeTruthy();
  });

  it('clears the forced-change flag, issues a fresh token and invalidates the old one', async () => {
    const admin = await createUser({ name: 'Change Admin', email: 'change-admin@test.local', role: 'admin' });
    const adminToken = await authAs(admin);
    const teacher = await provisionTeacher(adminToken, 'change-teacher@test.local');
    const login = await request(app())
      .post('/api/auth/login')
      .send({ email: teacher.email || 'change-teacher@test.local', password: TEMP_PASSWORD });
    const oldToken = login.body.data.token;

    const changed = await changeTempPassword(oldToken);
    expect(changed.token).toEqual(expect.any(String));
    expect(changed.user.mustChangePassword).toBe(false);
    expect((await get('/api/auth/me', oldToken)).status).toBe(401);
    expect((await get('/api/teachers', changed.token)).status).toBe(200);

    const user = await User.findById(teacher.user).select('+password');
    expect(await bcrypt.compare(FINAL_PASSWORD, user.password)).toBe(true);
    const relogin = await request(app())
      .post('/api/auth/login')
      .send({ email: user.email, password: FINAL_PASSWORD });
    expect(relogin.status).toBe(200);
  });

  it('links a parent only to their children, enforces row-level access and syncs deactivation', async () => {
    const admin = await createUser({ name: 'Link Admin', email: 'link-admin@test.local', role: 'admin' });
    const adminToken = await authAs(admin);
    const ownStudent = await createStudent({ admissionNumber: 'LINK-OWN' });
    const otherStudent = await createStudent({ admissionNumber: 'LINK-OTHER' });
    const parent = await provisionParent(adminToken);

    let login = await request(app())
      .post('/api/auth/login')
      .send({ email: parent.email, password: TEMP_PASSWORD });
    expect(login.body.data.user.mustChangePassword).toBe(true);
    let parentToken = (await changeTempPassword(login.body.data.token)).token;

    expect((await get('/api/parents/me/children', parentToken)).body.data).toHaveLength(0);
    const link = await post(`/api/parents/${parent._id}/link`, adminToken)
      .send({ student: String(ownStudent._id), relation: 'Father', isPrimary: true });
    expect(link.status).toBe(201);

    const children = await get('/api/parents/me/children', parentToken);
    expect(children.body.data.map((item) => String(item._id))).toEqual([String(ownStudent._id)]);
    expect((await get(`/api/parents/me/report/${ownStudent._id}`, parentToken)).status).toBe(200);
    expect((await get(`/api/parents/me/report/${otherStudent._id}`, parentToken)).status).toBe(403);

    const unlink = await del(`/api/parents/${parent._id}/link/${ownStudent._id}`, adminToken);
    expect(unlink.status).toBe(200);
    expect((await get('/api/parents/me/children', parentToken)).body.data).toHaveLength(0);

    const deactivated = await del(`/api/parents/${parent._id}`, adminToken);
    expect(deactivated.status).toBe(200);
    const parentUser = await User.findById(parent.user);
    expect(parentUser.isActive).toBe(false);
    expect((await get('/api/auth/me', parentToken)).status).toBe(401);
    expect((await request(app())
      .post('/api/auth/login')
      .send({ email: parent.email, password: FINAL_PASSWORD })).status).toBe(401);

    const parentProfile = await Parent.findById(parent._id).lean();
    expect(parentProfile.isActive).toBe(false);
    for (const action of ['PARENT_CREATED', 'GUARDIAN_LINK_CREATED', 'GUARDIAN_LINK_REMOVED', 'PARENT_DEACTIVATED']) {
      const filter = action.includes('GUARDIAN') ? { action } : { action, resourceId: parent._id };
      expect(await AuditLog.exists(filter)).toBeTruthy();
    }
    expect(await ParentNotification.exists({ recipient: parent.user })).toBeTruthy();
  });

  it('lets an admin reset a password with a temporary credential and invalidates sessions', async () => {
    const admin = await createUser({ name: 'Reset Admin', email: 'reset-admin@test.local', role: 'admin' });
    const adminToken = await authAs(admin);
    const teacherUser = await createUser({
      name: 'Reset Teacher',
      email: 'reset-teacher@test.local',
      role: 'teacher',
      password: TEMP_PASSWORD,
    });
    const oldToken = await authAs(teacherUser, TEMP_PASSWORD);

    const weak = await post(`/api/users/${teacherUser._id}/reset-password`, adminToken).send({ password: 'weak' });
    expect(weak.status).toBe(400);

    const reset = await post(`/api/users/${teacherUser._id}/reset-password`, adminToken)
      .send({ password: 'ResetPassword@12345' });
    expect(reset.status).toBe(200);
    expect(reset.body.data.mustChangePassword).toBe(true);
    expect(reset.body.data.password).toBeUndefined();
    expect((await get('/api/auth/me', oldToken)).status).toBe(401);

    const login = await request(app())
      .post('/api/auth/login')
      .send({ email: teacherUser.email, password: 'ResetPassword@12345' });
    expect(login.status).toBe(200);
    expect(login.body.data.user.mustChangePassword).toBe(true);
    expect((await get('/api/teachers', login.body.data.token)).status).toBe(403);

    const changed = await post('/api/auth/change-password', login.body.data.token).send({
      currentPassword: 'ResetPassword@12345',
      newPassword: FINAL_PASSWORD,
    });
    expect(changed.status).toBe(200);
    expect(changed.body.data.user.mustChangePassword).toBe(false);
    expect(await AuditLog.exists({ action: 'USER_PASSWORD_RESET', resourceId: teacherUser._id })).toBeTruthy();
  });

  it('invalidates all sessions on server-side logout', async () => {
    const admin = await createUser({ name: 'Logout Admin', email: 'logout-admin@test.local', role: 'admin' });
    const firstToken = await authAs(admin);
    const secondToken = await authAs(admin);
    expect((await get('/api/auth/me', secondToken)).status).toBe(200);

    const logout = await post('/api/auth/logout', firstToken).send({});
    expect(logout.status).toBe(200);
    expect((await get('/api/auth/me', firstToken)).status).toBe(401);
    expect((await get('/api/auth/me', secondToken)).status).toBe(401);
    expect(await AuditLog.exists({ action: 'LOGOUT', resourceId: admin._id })).toBeTruthy();
  });

  it('keeps parent profiles in sync with account status changes', async () => {
    const admin = await createUser({ name: 'Sync Admin', email: 'sync-admin@test.local', role: 'admin' });
    const adminToken = await authAs(admin);
    const parent = await provisionParent(adminToken, 'sync-parent@test.local');

    const deactivated = await patch(`/api/users/${parent.user}`, adminToken).send({ isActive: false });
    expect(deactivated.status).toBe(200);
    expect((await Parent.findById(parent._id)).isActive).toBe(false);

    const reactivated = await patch(`/api/users/${parent.user}`, adminToken).send({ isActive: true });
    expect(reactivated.status).toBe(200);
    expect((await Parent.findById(parent._id)).isActive).toBe(true);
  });

  it('exposes account history only to admins', async () => {
    const admin = await createUser({ name: 'History Admin', email: 'history-admin@test.local', role: 'admin' });
    const adminToken = await authAs(admin);
    const target = await createUser({
      name: 'History Target',
      email: 'history-target@test.local',
      role: 'teacher',
      password: TEMP_PASSWORD,
    });
    await post(`/api/users/${target._id}/reset-password`, adminToken).send({ password: 'HistoryPass@12345' });

    const history = await get(`/api/users/${target._id}/audit`, adminToken);
    expect(history.status).toBe(200);
    const actions = history.body.data.map((item) => item.action);
    expect(actions).toContain('USER_PASSWORD_RESET');

    const teacherToken = await authAs(
      await createUser({ name: 'Reader', email: 'history-reader@test.local', role: 'teacher' }),
    );
    expect((await get(`/api/users/${target._id}/audit`, teacherToken)).status).toBe(403);
  });
});
