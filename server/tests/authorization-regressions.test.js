import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import {
  app,
  authAs,
  createClass,
  createParentUser,
  createStudent,
  createTeacher,
  createUser,
  get,
  linkGuardian,
  patch,
  post,
} from './helpers.js';

async function scopedFixture() {
  const admin = await createUser({ name: 'Scope Admin', email: 'scope-admin@test.local', role: 'admin' });
  const adminToken = await authAs(admin);

  const t1 = await createTeacher({ name: 'Scope Teacher One', email: 'scope-t1@test.local', employeeId: 'SCOPE-T1' });
  const t2 = await createTeacher({ name: 'Scope Teacher Two', email: 'scope-t2@test.local', employeeId: 'SCOPE-T2' });
  const examiner = await createTeacher({
    name: 'Scope Examiner',
    email: 'scope-ex@test.local',
    employeeId: 'SCOPE-E1',
    isExaminer: true,
  });
  const t1Token = await authAs(t1.user);
  const t2Token = await authAs(t2.user);
  const examinerToken = await authAs(examiner.user);

  const class1 = await createClass({ name: 'Scope A', category: 'Hifz', teachers: [t1.teacher._id] });
  const class2 = await createClass({ name: 'Scope B', category: 'Hifz', teachers: [t2.teacher._id] });
  const student1 = await createStudent({
    admissionNumber: 'SCOPE-1',
    assignedTeacher: t1.teacher._id,
    currentClass: class1._id,
  });
  const student2 = await createStudent({
    admissionNumber: 'SCOPE-2',
    assignedTeacher: t2.teacher._id,
    currentClass: class2._id,
  });
  const { parent, user: parentUser } = await createParentUser({
    name: 'Scope Parent',
    email: 'scope-parent@test.local',
  });
  await linkGuardian(parent, student1);
  const parentToken = await authAs(parentUser);

  for (const student of [student1, student2]) {
    expect((await post('/api/attendance', adminToken).send({
      student: String(student._id),
      date: '2026-07-01',
      status: 'present',
    })).status).toBe(201);

    expect((await post('/api/reports', adminToken).send({
      student: String(student._id),
      date: '2026-07-01',
      subject: 'Quran',
      teacher: String(t1.teacher._id),
    })).status).toBe(201);

    expect((await post('/api/permissions', adminToken).send({
      student: String(student._id),
      requestedBy: String(t1.teacher._id),
      reasonType: 'other',
      reason: 'Scope fixture',
    })).status).toBe(201);

    const completion = await post('/api/para/completions', adminToken).send({
      student: String(student._id),
      paraNumber: 2,
      completionDate: '2026-07-01',
    });
    expect(completion.status).toBe(201);
    const scheduled = await post(`/api/para/completions/${completion.body.data._id}/schedule-test`, adminToken).send({
      examiner: String(examiner.teacher._id),
      examDate: '2026-07-05',
    });
    expect(scheduled.status).toBe(201);
    expect((await post(`/api/para/tests/${scheduled.body.data._id}/result`, examinerToken).send({
      totalMarks: 100,
      obtainedMarks: 80,
      result: 'pass',
    })).status).toBe(200);
  }

  return {
    adminToken,
    t1,
    t2,
    t1Token,
    t2Token,
    class1,
    class2,
    student1,
    student2,
    parentToken,
  };
}

describe('Authorization regressions', () => {
  it('isolates test configuration from externally supplied service settings', () => {
    const envUrl = new URL('../src/config/env.js', import.meta.url).href;
    const serverDir = fileURLToPath(new URL('..', import.meta.url));
    const result = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import(${JSON.stringify(envUrl)}).then(({ env }) => console.log(JSON.stringify({
          isTest: env.isTest,
          mongoConfigured: Boolean(env.mongoUri),
          redisConfigured: env.redis.configured,
          redisPrefix: env.redis.keyPrefix,
          cloudinaryConfigured: env.cloudinary.configured,
          jitsiConfigured: env.jitsi.configured,
          backupConfigured: env.backup.configured,
          restoreEnabled: env.backup.restoreEnabled,
        })))`,
      ],
      {
        cwd: serverDir,
        encoding: 'utf8',
        env: {
          ...process.env,
          NODE_ENV: 'test',
          MONGO_URI: 'mongodb://198.51.100.10:27017/production',
          JWT_SECRET: 'not-a-real-production-secret',
          UPSTASH_REDIS_REST_URL: 'https://redis.example.invalid',
          UPSTASH_REDIS_REST_TOKEN: 'not-a-real-token',
          REDIS_KEY_PREFIX: 'madrasah:production',
          CLOUDINARY_CLOUD_NAME: 'not-a-real-cloud',
          CLOUDINARY_API_KEY: 'not-a-real-key',
          CLOUDINARY_API_SECRET: 'not-a-real-secret',
          JITSI_DOMAIN: 'jitsi.example.invalid',
          JITSI_APP_ID: 'not-a-real-app',
          JITSI_KEY_ID: 'not-a-real-key-id',
          JITSI_PRIVATE_KEY: 'not-a-real-private-key',
          BACKUP_PROVIDER: 'webhook',
          BACKUP_WEBHOOK_URL: 'https://backup.example.invalid',
          BACKUP_WEBHOOK_TOKEN: 'not-a-real-token',
          ALLOW_RESTORE: 'true',
        },
      },
    );

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout.trim())).toEqual({
      isTest: true,
      mongoConfigured: false,
      redisConfigured: false,
      redisPrefix: 'madrasah:test',
      cloudinaryConfigured: false,
      jitsiConfigured: false,
      backupConfigured: false,
      restoreEnabled: false,
    });
  });

  it('prevents ?student= from widening list scope for teachers and parents', async () => {
    const { t1Token, parentToken, student1, student2 } = await scopedFixture();
    const paths = [
      '/api/attendance',
      '/api/reports',
      '/api/permissions',
      '/api/para/completions',
      '/api/para/tests',
    ];

    for (const path of paths) {
      const own = await get(`${path}?student=${student1._id}`, t1Token);
      expect(own.status).toBe(200);
      expect(own.body.data.length).toBeGreaterThan(0);

      const teacherBypass = await get(`${path}?student=${student2._id}`, t1Token);
      expect(teacherBypass.status).toBe(200);
      expect(teacherBypass.body.data).toHaveLength(0);

      const parentOwn = await get(`${path}?student=${student1._id}`, parentToken);
      expect(parentOwn.status).toBe(200);
      expect(parentOwn.body.data.length).toBeGreaterThan(0);

      const parentBypass = await get(`${path}?student=${student2._id}`, parentToken);
      expect(parentBypass.status).toBe(200);
      expect(parentBypass.body.data).toHaveLength(0);
    }
  });

  it('limits classes and teacher profiles to the caller’s assigned records', async () => {
    const { t1, t2, t1Token, class1, class2, parentToken } = await scopedFixture();

    const teacherClasses = await get('/api/classes', t1Token);
    expect(teacherClasses.status).toBe(200);
    expect(teacherClasses.body.data.map((item) => String(item._id))).toEqual([String(class1._id)]);

    for (const path of [
      `/api/classes/${class2._id}`,
      `/api/classes/${class2._id}/students`,
      `/api/classes/${class2._id}/attendance`,
      `/api/classes/${class2._id}/progress`,
    ]) {
      expect((await get(path, t1Token)).status).toBe(403);
    }

    const teacherList = await get('/api/teachers', t1Token);
    expect(teacherList.body.data.map((item) => String(item._id))).toEqual([String(t1.teacher._id)]);
    expect((await get(`/api/teachers/${t1.teacher._id}`, t1Token)).status).toBe(200);
    expect((await get(`/api/teachers/${t2.teacher._id}`, t1Token)).status).toBe(403);
    expect((await get(`/api/teachers/${t2.teacher._id}/students`, t1Token)).status).toBe(403);
    expect((await get('/api/classes', parentToken)).status).toBe(403);
  });

  it('requires an active requesting teacher for admin-created permissions and blocks re-decisions', async () => {
    const admin = await createUser({ name: 'Permission Admin', email: 'perm-r-admin@test.local', role: 'admin' });
    const adminToken = await authAs(admin);
    const active = await createTeacher({ name: 'Active Requester', email: 'perm-r-active@test.local', employeeId: 'PRM-A' });
    const inactive = await createTeacher({
      name: 'Inactive Requester',
      email: 'perm-r-inactive@test.local',
      employeeId: 'PRM-I',
      isActive: false,
    });
    const student = await createStudent({ admissionNumber: 'PRM-1', assignedTeacher: active.teacher._id });
    const payload = {
      student: String(student._id),
      reasonType: 'temporary_leave',
      reason: 'Family commitment',
    };

    const missing = await post('/api/permissions', adminToken).send(payload);
    expect(missing.status).toBe(400);
    const wrongTeacher = await post('/api/permissions', adminToken).send({
      ...payload,
      requestedBy: String(inactive.teacher._id),
    });
    expect(wrongTeacher.status).toBe(400);

    const created = await post('/api/permissions', adminToken).send({
      ...payload,
      requestedBy: String(active.teacher._id),
    });
    expect(created.status).toBe(201);
    expect(String(created.body.data.requestedBy)).toBe(String(active.teacher._id));

    const decided = await patch(`/api/permissions/${created.body.data._id}/decision`, adminToken).send({
      status: 'approved',
    });
    expect(decided.status).toBe(200);
    const decidedAgain = await patch(`/api/permissions/${created.body.data._id}/decision`, adminToken).send({
      status: 'rejected',
    });
    expect(decidedAgain.status).toBe(409);
  });

  it('invalidates tokens after password changes and deactivation', async () => {
    const admin = await createUser({ name: 'Token Admin', email: 'token-admin@test.local', role: 'admin' });
    const adminToken = await authAs(admin);
    const user = await createUser({ name: 'Token User', email: 'token-user@test.local', role: 'teacher' });
    const originalToken = await authAs(user);
    expect((await get('/api/auth/me', originalToken)).status).toBe(200);

    const changed = await post('/api/auth/change-password', originalToken).send({
      currentPassword: 'TestPass@12345',
      newPassword: 'ChangedPass@12345',
    });
    expect(changed.status).toBe(200);
    expect((await get('/api/auth/me', originalToken)).status).toBe(401);

    const relogin = await post('/api/auth/login', null).send({
      email: user.email,
      password: 'ChangedPass@12345',
    });
    expect(relogin.status).toBe(200);

    const deactivatedUser = await patch(`/api/users/${user._id}`, adminToken).send({ isActive: false });
    expect(deactivatedUser.status).toBe(200);
    expect((await get('/api/auth/me', relogin.body.data.token)).status).toBe(401);

    const teacher = await createTeacher({ name: 'Disabled Teacher', email: 'token-teacher@test.local', employeeId: 'TOK-T' });
    const teacherToken = await authAs(teacher.user);
    const deactivated = await patch(`/api/teachers/${teacher.teacher._id}`, adminToken).send({ isActive: false });
    expect(deactivated.status).toBe(200);
    expect((await get('/api/auth/me', teacherToken)).status).toBe(401);
  });

  it('fails fast on placeholder production configuration without printing values', () => {
    const envUrl = new URL('../src/config/env.js', import.meta.url).href;
    const serverDir = fileURLToPath(new URL('..', import.meta.url));
    const result = spawnSync(
      process.execPath,
      ['--input-type=module', '-e', `import(${JSON.stringify(envUrl)})`],
      {
        cwd: serverDir,
        encoding: 'utf8',
        env: {
          ...process.env,
          NODE_ENV: 'production',
          MONGO_URI: 'PASTE_YOUR_MONGODB_ATLAS_URI_HERE',
          JWT_SECRET: 'replace-with-a-long-random-secret-at-least-32-chars',
          CORS_ORIGINS: '*',
          UPSTASH_REDIS_REST_URL: 'https://redis.example.test',
          UPSTASH_REDIS_REST_TOKEN: 'test-token',
          REDIS_KEY_PREFIX: 'madrasah:test',
        },
      },
    );

    expect(result.status).not.toBe(0);
    const output = `${result.stdout || ''}${result.stderr || ''}`;
    expect(output).toContain('Invalid production environment configuration');
    expect(output).toContain('CORS_ORIGINS cannot be *');
    expect(output).not.toContain('mongodb://');
  });

  it('requires distributed rate-limit credentials in production', () => {
    const envUrl = new URL('../src/config/env.js', import.meta.url).href;
    const serverDir = fileURLToPath(new URL('..', import.meta.url));
    const result = spawnSync(
      process.execPath,
      ['--input-type=module', '-e', `import(${JSON.stringify(envUrl)})`],
      {
        cwd: serverDir,
        encoding: 'utf8',
        env: {
          ...process.env,
          NODE_ENV: 'production',
          MONGO_URI: 'mongodb://127.0.0.1:27017/madrasa',
          JWT_SECRET: 'production-test-secret-with-at-least-32-chars',
          CORS_ORIGINS: 'https://frontend.example.test',
          UPSTASH_REDIS_REST_URL: '',
          UPSTASH_REDIS_REST_TOKEN: '',
          REDIS_KEY_PREFIX: 'madrasah:test',
        },
      },
    );

    expect(result.status).not.toBe(0);
    expect(`${result.stdout || ''}${result.stderr || ''}`).toContain(
      'UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required in production',
    );
  });

  it('serves only configured HTTPS origins via the production Express entry point', () => {
    const serverDir = fileURLToPath(new URL('..', import.meta.url));
    const script = `
      import request from 'supertest';
      import app from './src/app.js';
      const allowed = await request(app)
        .options('/api/health')
        .timeout({ response: 3000 })
        .set('Origin', 'https://frontend.example.test')
        .set('Access-Control-Request-Method', 'GET');
      const denied = await request(app)
        .options('/api/health')
        .timeout({ response: 3000 })
        .set('Origin', 'https://unlisted.example.test')
        .set('Access-Control-Request-Method', 'GET');
      console.log(JSON.stringify({ allowed: allowed.status, denied: denied.status }));
    `;
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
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
      },
    });

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout.trim())).toEqual({ allowed: 204, denied: 403 });
  });

  it('requires a Redis key namespace in production', () => {
    const envUrl = new URL('../src/config/env.js', import.meta.url).href;
    const serverDir = fileURLToPath(new URL('..', import.meta.url));
    const result = spawnSync(
      process.execPath,
      ['--input-type=module', '-e', `import(${JSON.stringify(envUrl)})`],
      {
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
          REDIS_KEY_PREFIX: '',
        },
      },
    );

    expect(result.status).not.toBe(0);
    expect(`${result.stdout || ''}${result.stderr || ''}`).toContain('REDIS_KEY_PREFIX is required in production');
  });

  it('requires the Preview namespace in Vercel Preview', () => {
    const envUrl = new URL('../src/config/env.js', import.meta.url).href;
    const serverDir = fileURLToPath(new URL('..', import.meta.url));
    const result = spawnSync(
      process.execPath,
      ['--input-type=module', '-e', `import(${JSON.stringify(envUrl)})`],
      {
        cwd: serverDir,
        encoding: 'utf8',
        env: {
          ...process.env,
          NODE_ENV: 'production',
          VERCEL_ENV: 'preview',
          MONGO_URI: 'mongodb://127.0.0.1:27017/madrasa',
          JWT_SECRET: 'production-test-secret-with-at-least-32-chars',
          CORS_ORIGINS: 'https://frontend.example.test',
          UPSTASH_REDIS_REST_URL: 'https://redis.example.test',
          UPSTASH_REDIS_REST_TOKEN: 'test-token',
          REDIS_KEY_PREFIX: 'madrasah:production',
        },
      },
    );

    expect(result.status).not.toBe(0);
    expect(`${result.stdout || ''}${result.stderr || ''}`).toContain(
      'REDIS_KEY_PREFIX must be madrasah:preview for Vercel Preview deployments',
    );
  });

  it('supports notification read and mark-all-read endpoints', async () => {
    const { Notification } = await import('../src/models/Notification.js');
    const admin = await createUser({ name: 'Notify Admin', email: 'notify-admin@test.local', role: 'admin' });
    const token = await authAs(admin);
    const first = await Notification.create({
      recipient: admin._id,
      recipientRole: 'admin',
      type: 'system',
      title: 'First',
      message: 'First notification',
    });
    await Notification.create({
      recipient: admin._id,
      recipientRole: 'admin',
      type: 'system',
      title: 'Second',
      message: 'Second notification',
    });

    const unread = await get('/api/notifications/unread-count', token);
    expect(unread.body.data.count).toBe(2);
    const listed = await get('/api/notifications?isRead=false', token);
    expect(listed.body.data).toHaveLength(2);

    const marked = await patch(`/api/notifications/${first._id}`, token);
    expect(marked.status).toBe(200);
    expect(marked.body.data.isRead).toBe(true);

    const all = await patch('/api/notifications/read-all', token);
    expect(all.body.data.modified).toBe(1);
    expect((await get('/api/notifications/unread-count', token)).body.data.count).toBe(0);
  });

  it('serves health and generates real PDF/Excel exports', async () => {
    const health = await request(app()).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.success).toBe(true);
    expect(health.body.status).toBe('ok');
    expect(typeof health.body.uptime).toBe('number');

    const admin = await createUser({ name: 'Export Admin', email: 'export-admin@test.local', role: 'admin' });
    const token = await authAs(admin);
    const student = await createStudent({ admissionNumber: 'EXP-1' });

    const pdf = await get(`/api/student-reports/${student._id}/pdf`, token);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toMatch(/pdf/i);

    const excel = await get(`/api/student-reports/${student._id}/excel`, token);
    expect(excel.status).toBe(200);
    expect(excel.headers['content-type']).toMatch(/spreadsheet|excel/i);
  });
});
