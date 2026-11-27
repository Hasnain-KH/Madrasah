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

async function advancedFixture(prefix) {
  const admin = await createUser({ name: `${prefix} Admin`, email: `${prefix}-admin@test.local`, role: 'admin' });
  const adminToken = await authAs(admin);

  const t1 = await createTeacher({
    name: `${prefix} Teacher One`,
    email: `${prefix}-t1@test.local`,
    employeeId: `${prefix}-T1`,
  });
  const t2 = await createTeacher({
    name: `${prefix} Teacher Two`,
    email: `${prefix}-t2@test.local`,
    employeeId: `${prefix}-T2`,
  });

  const class1 = await createClass({
    name: `${prefix} Class A`,
    category: 'Hifz',
    academicYear: '2026/27',
    teachers: [t1.teacher._id],
  });
  const class2 = await createClass({
    name: `${prefix} Class B`,
    category: 'Hifz',
    academicYear: '2026/27',
    teachers: [t2.teacher._id],
  });

  const s1 = await createStudent({
    admissionNumber: `${prefix}-S1`,
    firstName: `${prefix}One`,
    currentClass: class1._id,
    assignedTeacher: t1.teacher._id,
  });
  const s2 = await createStudent({
    admissionNumber: `${prefix}-S2`,
    firstName: `${prefix}Two`,
    currentClass: class2._id,
    assignedTeacher: t2.teacher._id,
  });

  const { parent: p1, user: p1User } = await createParentUser({
    name: `${prefix} Parent One`,
    email: `${prefix}-p1@test.local`,
  });
  const { parent: p2, user: p2User } = await createParentUser({
    name: `${prefix} Parent Two`,
    email: `${prefix}-p2@test.local`,
  });
  await linkGuardian(p1, s1);
  await linkGuardian(p2, s2);

  return {
    admin,
    adminToken,
    t1,
    t2,
    t1Token: await authAs(t1.user),
    t2Token: await authAs(t2.user),
    p1,
    p2,
    p1Token: await authAs(p1User),
    p2Token: await authAs(p2User),
    class1,
    class2,
    s1,
    s2,
  };
}

function timetablePayload(f, overrides = {}) {
  return {
    class: String(f.class1._id),
    teacher: String(f.t1.teacher._id),
    subject: 'Quran',
    dayOfWeek: 1,
    period: 1,
    startTime: '09:00',
    endTime: '10:00',
    academicYear: '2026/27',
    ...overrides,
  };
}

function calendarPayload(f, overrides = {}) {
  return {
    title: 'Academic meeting',
    type: 'madrasa_event',
    startDate: '2026-12-01',
    endDate: '2026-12-02',
    audience: ['teacher'],
    ...overrides,
  };
}

function certificatePayload(student, overrides = {}) {
  return {
    student: String(student._id),
    type: 'general_achievement',
    title: 'Achievement certificate',
    description: 'Awarded for consistent participation',
    signatoryName: 'Madrasa Director',
    signatoryTitle: 'Director',
    ...overrides,
  };
}

function sessionPayload(f, overrides = {}) {
  return {
    title: 'Online Quran class',
    subject: 'Quran',
    class: String(f.class1._id),
    teacher: String(f.t1.teacher._id),
    startsAt: '2030-01-01T10:00:00.000Z',
    endsAt: '2030-01-01T11:00:00.000Z',
    academicYear: '2026/27',
    participants: [String(f.s1._id)],
    ...overrides,
  };
}

describe('Advanced authorization and row-level access', () => {
  it('rejects privileged advanced writes from teachers and parents', async () => {
    const f = await advancedFixture('AUTH1');
    const writes = [
      ['/api/timetable', timetablePayload(f)],
      ['/api/calendar', calendarPayload(f)],
      ['/api/promotion/academic-years', { label: '2030/31', startDate: '2030-07-01', endDate: '2031-06-30' }],
      [
        '/api/promotion/commit',
        {
          academicYear: '2026/27',
          fromClass: String(f.class1._id),
          toClass: String(f.class2._id),
          decision: 'promote',
          studentIds: [String(f.s1._id)],
          confirm: 'CONFIRM',
        },
      ],
      ['/api/identity/certificates', certificatePayload(f.s2)],
      ['/api/backups', { reason: 'Administrative backup' }],
      [
        '/api/imports/preview',
        { type: 'students', fileName: 'students.csv', contentBase64: Buffer.from('header\nvalue').toString('base64') },
      ],
    ];
    const adminReads = [
      '/api/audit',
      '/api/audit/summary',
      '/api/backups/config',
      '/api/imports',
      '/api/approvals',
      '/api/approvals/summary',
    ];

    for (const token of [f.t1Token, f.p1Token]) {
      for (const [path, payload] of writes) {
        const response = await post(path, token).send(payload);
        expect(response.status).toBe(403);
      }
      for (const path of adminReads) {
        const response = await get(path, token);
        expect(response.status).toBe(403);
      }
    }

    // Teachers may read the global absence threshold but may not change it.
    const teacherPolicy = await get('/api/attendance-insights/policy', f.t1Token);
    expect(teacherPolicy.status).toBe(200);
    const parentPolicy = await get('/api/attendance-insights/policy', f.p1Token);
    expect(parentPolicy.status).toBe(403);
  });

  it('requires authentication on admin-only advanced endpoints', async () => {
    const reads = [
      '/api/audit',
      '/api/backups/config',
      '/api/imports',
      '/api/attendance-insights/policy',
      '/api/approvals',
    ];
    const writes = ['/api/promotion/preview', '/api/timetable', '/api/calendar', '/api/identity/certificates', '/api/backups'];

    for (const path of reads) {
      const response = await request(app()).get(path);
      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    }
    for (const path of writes) {
      const response = await request(app()).post(path).send({});
      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    }
  });

  it('limits timetable lists to the caller’s own teacher/class rows', async () => {
    const f = await advancedFixture('AUTH3');
    const first = await post('/api/timetable', f.adminToken).send(timetablePayload(f));
    expect(first.status).toBe(201);
    const second = await post('/api/timetable', f.adminToken).send(
      timetablePayload(f, {
        class: String(f.class2._id),
        teacher: String(f.t2.teacher._id),
        subject: 'Tajweed',
        period: 2,
        startTime: '11:00',
        endTime: '12:00',
      }),
    );
    expect(second.status).toBe(201);
    const firstId = String(first.body.data._id);
    const secondId = String(second.body.data._id);

    const teacher = await get('/api/timetable', f.t1Token);
    expect(teacher.status).toBe(200);
    expect(teacher.body.data.map((item) => String(item._id))).toEqual([firstId]);

    const teacherWidened = await get(`/api/timetable?teacherId=${f.t2.teacher._id}`, f.t1Token);
    expect(teacherWidened.body.data).toHaveLength(0);

    const parent = await get('/api/timetable', f.p1Token);
    expect(parent.body.data.map((item) => String(item._id))).toEqual([firstId]);

    const parentWidened = await get(`/api/timetable?classId=${f.class2._id}`, f.p1Token);
    expect(parentWidened.body.data).toHaveLength(0);

    const admin = await get('/api/timetable', f.adminToken);
    expect(admin.body.data.map((item) => String(item._id))).toEqual(expect.arrayContaining([firstId, secondId]));
  });

  it('limits online sessions to the assigned teacher and linked parent', async () => {
    const f = await advancedFixture('AUTH4');
    const own = await post('/api/online-sessions', f.t1Token).send(sessionPayload(f));
    expect(own.status).toBe(201);
    const other = await post('/api/online-sessions', f.adminToken).send(
      sessionPayload(f, {
        class: String(f.class2._id),
        teacher: String(f.t2.teacher._id),
        participants: [String(f.s2._id)],
      }),
    );
    expect(other.status).toBe(201);
    const ownId = String(own.body.data._id);
    const otherId = String(other.body.data._id);

    const teacherList = await get('/api/online-sessions', f.t1Token);
    expect(teacherList.body.data.map((item) => String(item._id))).toEqual([ownId]);
    expect((await get(`/api/online-sessions/${ownId}`, f.t1Token)).status).toBe(200);
    expect((await get(`/api/online-sessions/${otherId}`, f.t1Token)).status).toBe(404);

    const parentList = await get('/api/online-sessions', f.p1Token);
    expect(parentList.body.data.map((item) => String(item._id))).toEqual([ownId]);
    expect((await get(`/api/online-sessions/${otherId}`, f.p1Token)).status).toBe(404);
  });

  it('restricts conversations and messages to their teacher and parent', async () => {
    const f = await advancedFixture('AUTH5');
    const first = await post('/api/communication', f.t1Token).send({
      student: String(f.s1._id),
      body: 'Hello from the assigned teacher',
    });
    expect(first.status).toBe(201);
    const second = await post('/api/communication', f.t2Token).send({
      student: String(f.s2._id),
      body: 'Hello from the other teacher',
    });
    expect(second.status).toBe(201);
    const firstId = String(first.body.data._id);
    const secondId = String(second.body.data._id);

    const teacherList = await get('/api/communication', f.t1Token);
    expect(teacherList.body.data.map((item) => String(item._id))).toEqual([firstId]);
    const parentList = await get('/api/communication', f.p1Token);
    expect(parentList.body.data.map((item) => String(item._id))).toEqual([firstId]);

    expect((await get(`/api/communication/${firstId}/messages`, f.t1Token)).status).toBe(200);
    expect((await get(`/api/communication/${firstId}/messages`, f.p1Token)).status).toBe(200);
    expect((await get(`/api/communication/${firstId}/messages`, f.t2Token)).status).toBe(404);
    expect((await get(`/api/communication/${firstId}/messages`, f.p2Token)).status).toBe(404);
    expect((await get(`/api/communication/${secondId}/messages`, f.p1Token)).status).toBe(404);

    const adminList = await get('/api/communication', f.adminToken);
    expect(adminList.body.data.map((item) => String(item._id))).toEqual(expect.arrayContaining([firstId, secondId]));
    expect((await get(`/api/communication/${firstId}/messages`, f.adminToken)).status).toBe(403);
  });

  it('shows calendar events only to the audiences they were created for', async () => {
    const f = await advancedFixture('AUTH6');
    const teacherEvent = await post('/api/calendar', f.adminToken).send(
      calendarPayload(f, { title: 'Staff briefing', audience: ['teacher'] }),
    );
    expect(teacherEvent.status).toBe(201);
    const parentEvent = await post('/api/calendar', f.adminToken).send(
      calendarPayload(f, { title: 'Parent day', audience: ['parent'] }),
    );
    expect(parentEvent.status).toBe(201);
    const teacherId = String(teacherEvent.body.data._id);
    const parentId = String(parentEvent.body.data._id);

    const teacherList = await get('/api/calendar', f.t1Token);
    expect(teacherList.body.data.map((item) => String(item._id))).toEqual([teacherId]);
    const parentList = await get('/api/calendar', f.p1Token);
    expect(parentList.body.data.map((item) => String(item._id))).toEqual([parentId]);

    expect((await get(`/api/calendar/${teacherId}`, f.t1Token)).status).toBe(200);
    expect((await get(`/api/calendar/${teacherId}`, f.p1Token)).status).toBe(403);
    expect((await get(`/api/calendar/${parentId}`, f.p1Token)).status).toBe(200);
    expect((await get(`/api/calendar/${parentId}`, f.t1Token)).status).toBe(403);
  });

  it('denies a parent access to another child’s certificate, approval, conversation and session', async () => {
    const f = await advancedFixture('AUTH7');
    const certificate = await post('/api/identity/certificates', f.adminToken).send(certificatePayload(f.s2));
    expect(certificate.status).toBe(201);
    const certificateId = String(certificate.body.data._id);
    expect((await get(`/api/identity/certificates/${certificateId}`, f.p1Token)).status).toBe(403);
    expect((await get(`/api/identity/certificates/${certificateId}`, f.p2Token)).status).toBe(200);

    const approval = await post('/api/approvals', f.p2Token).send({
      type: 'certificate_approval',
      student: String(f.s2._id),
      title: 'Completion approval',
      description: 'Approval for the child of the other parent',
    });
    expect(approval.status).toBe(201);
    const approvalId = String(approval.body.data._id);
    expect((await get(`/api/approvals/${approvalId}`, f.p1Token)).status).toBe(403);
    expect((await get(`/api/approvals/${approvalId}`, f.p2Token)).status).toBe(200);

    const conversation = await post('/api/communication', f.t2Token).send({
      student: String(f.s2._id),
      body: 'A private message for the other family',
    });
    expect(conversation.status).toBe(201);
    const conversationId = String(conversation.body.data._id);
    expect((await get(`/api/communication/${conversationId}/messages`, f.p1Token)).status).toBe(404);
    expect((await get(`/api/communication/${conversationId}/messages`, f.p2Token)).status).toBe(200);

    const session = await post('/api/online-sessions', f.t2Token).send(
      sessionPayload(f, {
        class: String(f.class2._id),
        teacher: String(f.t2.teacher._id),
        participants: [String(f.s2._id)],
      }),
    );
    expect(session.status).toBe(201);
    const sessionId = String(session.body.data._id);
    expect((await get(`/api/online-sessions/${sessionId}`, f.p1Token)).status).toBe(404);
    expect((await get(`/api/online-sessions/${sessionId}`, f.p2Token)).status).toBe(200);
  });

  it('keeps teacher approval requests private and decisions admin-only', async () => {
    const f = await advancedFixture('AUTH8');
    const created = await post('/api/approvals', f.t1Token).send({
      type: 'other',
      student: String(f.s1._id),
      title: 'Additional resources',
      description: 'Request from the assigned teacher',
    });
    expect(created.status).toBe(201);
    const id = String(created.body.data._id);

    const mine = await get('/api/approvals/mine', f.t1Token);
    expect(mine.body.data.map((item) => String(item._id))).toEqual([id]);
    const otherMine = await get('/api/approvals/mine', f.t2Token);
    expect(otherMine.body.data).toHaveLength(0);

    expect((await get(`/api/approvals/${id}`, f.t2Token)).status).toBe(403);
    expect((await patch(`/api/approvals/${id}/decision`, f.t1Token).send({ status: 'approved' })).status).toBe(403);

    const adminList = await get('/api/approvals', f.adminToken);
    expect(adminList.body.data.map((item) => String(item._id))).toContain(id);
  });
});
