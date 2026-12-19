import {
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
import { buildDateFilter } from '../src/utils/http.js';
import { AttendancePolicy } from '../src/models/AttendancePolicy.js';

function utcDay(offset = 0) {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset))
    .toISOString()
    .slice(0, 10);
}

function minutesFromNow(minutes) {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

async function calculationFixture(prefix) {
  const admin = await createUser({ name: `${prefix} Admin`, email: `${prefix}-admin@test.local`, role: 'admin' });
  const adminToken = await authAs(admin);

  const t1 = await createTeacher({
    name: `${prefix} Teacher One`,
    email: `${prefix}-t1@test.local`,
    employeeId: `${prefix}-T1`,
    isExaminer: true,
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

function sessionPayload(title, f, overrides = {}) {
  return {
    title,
    subject: 'Quran',
    class: String(f.class1._id),
    teacher: String(f.t1.teacher._id),
    startsAt: minutesFromNow(-5),
    endsAt: minutesFromNow(55),
    academicYear: '2026/27',
    participants: [String(f.s1._id)],
    ...overrides,
  };
}

describe('Advanced calculations and join rules', () => {
  it('initializes the global absence policy once during concurrent first visits', async () => {
    const admin = await createUser({ name: 'Policy Admin', email: 'policy-admin@example.test' });
    const session = await authAs(admin);
    await AttendancePolicy.init();
    const url = '/api/attendance-insights/policy';
    const reads = () => Promise.all(Array.from({ length: 6 }, () => get(url, session)));
    const first = await reads();
    expect(first.map((r) => r.status)).toEqual([200, 200, 200, 200, 200, 200]);
    const initial = first[0].body.data;
    expect(initial).toMatchObject({ scopeKey: 'global', absenceThreshold: 3, windowDays: 30 });
    for (const r of first) expect(r.body.data._id).toBe(initial._id);
    const changed = await patch(url, session).send({ absenceThreshold: 5, notifyParents: false });
    expect(changed.status).toBe(200);
    for (const r of await reads()) {
      expect(r.status).toBe(200);
      expect(r.body.data).toMatchObject({
        _id: initial._id, absenceThreshold: 5, notifyParents: false, updatedAt: changed.body.data.updatedAt,
      });
    }
    expect(await AttendancePolicy.countDocuments({ scopeKey: 'global' })).toBe(1);
  });

  it('uses UTC end-of-day boundaries for date-only report ranges', () => {
    const date = utcDay();
    const filter = buildDateFilter({ from: date, to: date });

    expect(filter.$gte.toISOString()).toBe(`${date}T00:00:00.000Z`);
    expect(filter.$lte.toISOString()).toBe(`${date}T23:59:59.999Z`);
  });

  it('computes absence follow-up from real attendance records and enforces row-level access', async () => {
    const f = await calculationFixture('CALC1');
    const today = utcDay(0);

    const badThreshold = await patch('/api/attendance-insights/policy', f.adminToken).send({
      absenceThreshold: 0,
    });
    expect(badThreshold.status).toBe(400);
    const badWindow = await patch('/api/attendance-insights/policy', f.adminToken).send({ windowDays: 0 });
    expect(badWindow.status).toBe(400);

    const policy = await patch('/api/attendance-insights/policy', f.adminToken).send({
      absenceThreshold: 3,
      windowDays: 7,
      notifyParents: false,
      notifyAdmins: false,
    });
    expect(policy.status).toBe(200);
    expect(policy.body.data).toEqual(expect.objectContaining({
      absenceThreshold: 3,
      windowDays: 7,
      notifyParents: false,
      notifyAdmins: false,
    }));

    for (const date of [today, utcDay(-1), utcDay(-2)]) {
      const recorded = await post('/api/attendance', f.adminToken).send({
        student: String(f.s1._id),
        date,
        status: 'absent',
        remarks: 'Follow-up required',
      });
      expect(recorded.status).toBe(201);
    }
    const otherAbsence = await post('/api/attendance', f.adminToken).send({
      student: String(f.s2._id),
      date: today,
      status: 'absent',
    });
    expect(otherAbsence.status).toBe(201);

    const adminToday = await get(`/api/attendance-insights/absent-today?date=${today}`, f.adminToken);
    expect(adminToday.status).toBe(200);
    expect(adminToday.body.data).toHaveLength(2);
    const s1Row = adminToday.body.data.find((item) => String(item.student._id) === String(f.s1._id));
    const s2Row = adminToday.body.data.find((item) => String(item.student._id) === String(f.s2._id));
    expect(s1Row).toEqual(expect.objectContaining({ repeatedAbsences: 3, needsFollowUp: true }));
    expect(s2Row).toEqual(expect.objectContaining({ repeatedAbsences: 1, needsFollowUp: false }));

    const teacherToday = await get(`/api/attendance-insights/absent-today?date=${today}`, f.t1Token);
    expect(teacherToday.body.data.map((item) => String(item.student._id))).toEqual([String(f.s1._id)]);
    const parentToday = await get(`/api/attendance-insights/absent-today?date=${today}`, f.p1Token);
    expect(parentToday.body.data.map((item) => String(item.student._id))).toEqual([String(f.s1._id)]);

    const repeated = await get(`/api/attendance-insights/repeated?date=${today}`, f.adminToken);
    expect(repeated.body.data.map((item) => String(item.student._id))).toEqual([String(f.s1._id)]);
    expect(repeated.body.data[0]).toEqual(expect.objectContaining({ count: 3, threshold: 3 }));

    const otherRepeated = await get(`/api/attendance-insights/repeated?date=${today}`, f.t2Token);
    expect(otherRepeated.body.data).toHaveLength(0);

    expect((await get(`/api/attendance-insights/access/${f.s1._id}`, f.t1Token)).status).toBe(200);
    expect((await get(`/api/attendance-insights/access/${f.s2._id}`, f.t1Token)).status).toBe(403);
    expect((await get(`/api/attendance-insights/access/${f.s2._id}`, f.p1Token)).status).toBe(403);
    expect((await get(`/api/attendance-insights/access/${f.s2._id}`, f.p2Token)).status).toBe(200);
  });

  it('derives performance totals from recorded attendance, reports, exams and approvals', async () => {
    const f = await calculationFixture('CALC2');
    const from = utcDay(-7);
    const to = utcDay(0);
    const firstDate = utcDay(-1);
    const secondDate = utcDay(0);

    for (const [student, date, status] of [
      [f.s1, firstDate, 'present'],
      [f.s1, secondDate, 'absent'],
    ]) {
      const recorded = await post('/api/attendance', f.adminToken).send({
        student: String(student._id),
        date,
        status,
        classId: String(f.class1._id),
      });
      expect(recorded.status).toBe(201);
    }
    const otherAttendance = await post('/api/attendance', f.adminToken).send({
      student: String(f.s2._id),
      date: firstDate,
      status: 'absent',
      classId: String(f.class2._id),
    });
    expect(otherAttendance.status).toBe(201);

    const firstReport = await post('/api/reports', f.t1Token).send({
      student: String(f.s1._id),
      date: firstDate,
      subject: 'Quran',
      performanceRating: 4,
      memorizationProgress: 'Two pages memorised',
    });
    expect(firstReport.status).toBe(201);
    const secondReport = await post('/api/reports', f.t1Token).send({
      student: String(f.s1._id),
      date: secondDate,
      subject: 'Quran',
      performanceRating: 2,
      revision: 'Reviewed previous lesson',
    });
    expect(secondReport.status).toBe(201);
    const otherReport = await post('/api/reports', f.t2Token).send({
      student: String(f.s2._id),
      date: firstDate,
      subject: 'Quran',
      performanceRating: 5,
    });
    expect(otherReport.status).toBe(201);

    const { Types } = await import('mongoose');
    const { ParaTest } = await import('../src/models/ParaTest.js');
    await ParaTest.create({
      paraCompletion: new Types.ObjectId(),
      student: f.s1._id,
      paraNumber: 1,
      examiner: f.t1.teacher._id,
      examDate: new Date(`${firstDate}T10:00:00.000Z`),
      status: 'completed',
      result: 'pass',
    });
    await ParaTest.create({
      paraCompletion: new Types.ObjectId(),
      student: f.s1._id,
      paraNumber: 2,
      examiner: f.t1.teacher._id,
      examDate: new Date(`${secondDate}T10:00:00.000Z`),
      status: 'scheduled',
    });
    await ParaTest.create({
      paraCompletion: new Types.ObjectId(),
      student: f.s2._id,
      paraNumber: 1,
      examiner: f.t2.teacher._id,
      examDate: new Date(`${firstDate}T10:00:00.000Z`),
      status: 'completed',
      result: 'pass',
    });

    const approval = await post('/api/approvals', f.t1Token).send({
      type: 'leave',
      student: String(f.s1._id),
      teacher: String(f.t1.teacher._id),
      title: 'Leave for a family commitment',
      description: 'Recorded to verify pending responsibility counts',
    });
    expect(approval.status).toBe(201);

    const range = `from=${from}&to=${to}`;
    const adminReport = await get(`/api/performance?teacher=${f.t1.teacher._id}&${range}`, f.adminToken);
    expect(adminReport.status).toBe(200);
    expect(String(adminReport.body.data.scope.teacher._id)).toBe(String(f.t1.teacher._id));
    expect(adminReport.body.data.teachers).toHaveLength(1);
    expect(adminReport.body.data.totals).toEqual(expect.objectContaining({
      attendanceRecords: 2,
      attendanceSubmissionDates: 2,
      sabaqReports: 2,
      examinationsCompleted: 1,
      pendingResponsibilities: 1,
    }));
    expect(adminReport.body.data.teachers[0].sabaq).toEqual(expect.objectContaining({
      reports: 2,
      averageRating: 3,
      memorizationEntries: 1,
      revisionEntries: 1,
    }));
    expect(adminReport.body.data.teachers[0].examinations).toEqual(expect.objectContaining({
      scheduled: 1,
      completed: 1,
    }));
    expect(adminReport.body.data.byClass).toHaveLength(1);
    expect(adminReport.body.data.byClass[0]).toEqual(expect.objectContaining({
      attendanceRecords: 2,
      reports: 2,
      averageRating: 3,
    }));

    const ownReport = await get(`/api/performance?${range}`, f.t1Token);
    expect(ownReport.status).toBe(200);
    expect(ownReport.body.data.totals.sabaqReports).toBe(2);
    const denied = await get(`/api/performance?teacher=${f.t2.teacher._id}&${range}`, f.t1Token);
    expect(denied.status).toBe(403);
    expect(denied.body.success).toBe(false);
  });

  it('reports provider configuration truthfully and restricts joins to the session roster', async () => {
    const f = await calculationFixture('CALC3');
    const { env } = await import('../src/config/env.js');

    const provider = await get('/api/online-sessions/provider', f.t1Token);
    expect(provider.status).toBe(200);
    expect(provider.body.data).toEqual(expect.objectContaining({
      configured: Boolean(env.jitsi.configured),
      provider: env.jitsi.configured ? 'jaas' : 'unconfigured',
    }));
    if (env.jitsi.configured) {
      expect(provider.body.data.domain).toBeTruthy();
    } else {
      expect(provider.body.data.domain).toBeNull();
      expect(provider.body.data.note).toMatch(/must be configured/i);
    }

    const created = await post('/api/online-sessions', f.t1Token).send(
      sessionPayload('CALC3 Online Quran class', f),
    );
    expect(created.status).toBe(201);
    expect(created.body.data.provider).toBe(env.jitsi.configured ? 'jaas' : 'unconfigured');
    expect(created.body.data.durationMinutes).toBe(60);
    const sessionId = String(created.body.data._id);

    expect((await get(`/api/online-sessions/${sessionId}`, f.t2Token)).status).toBe(404);
    expect((await get(`/api/online-sessions/${sessionId}`, f.p2Token)).status).toBe(404);
    expect((await post(`/api/online-sessions/${sessionId}/join`, f.adminToken).send({})).status).toBe(403);
    expect((await post(`/api/online-sessions/${sessionId}/join`, f.t2Token).send({})).status).toBe(404);

    const wrongChild = await post(`/api/online-sessions/${sessionId}/join`, f.p1Token).send({
      student: String(f.s2._id),
    });
    expect(wrongChild.status).toBe(403);

    const teacherJoin = await post(`/api/online-sessions/${sessionId}/join`, f.t1Token).send({});
    const parentJoin = await post(`/api/online-sessions/${sessionId}/join`, f.p1Token).send({
      student: String(f.s1._id),
    });
    if (env.jitsi.configured) {
      expect(teacherJoin.status).toBe(200);
      expect(parentJoin.status).toBe(200);
      expect(parentJoin.body.data.provider).toBe('jaas');
      expect(parentJoin.body.data.token).toBeTruthy();
      expect(parentJoin.body.data.appId).toBeTruthy();
      expect(parentJoin.body.data.roomName).toMatch(/\/mms-[a-f0-9]{32}$/);
    } else {
      expect(teacherJoin.status).toBe(503);
      expect(teacherJoin.body.error.message).toMatch(/must be configured/i);
      expect(parentJoin.status).toBe(503);
      expect(parentJoin.body.error.message).toMatch(/must be configured/i);
    }
  });

  it('keeps online participation separate from physical attendance and daily reports', async () => {
    const f = await calculationFixture('CALC4');
    const { Attendance } = await import('../src/models/Attendance.js');
    const { OnlineSessionAttendance } = await import('../src/models/OnlineSessionAttendance.js');

    const created = await post('/api/online-sessions', f.t1Token).send(
      sessionPayload('CALC4 Online Quran class', f),
    );
    expect(created.status).toBe(201);
    const sessionId = String(created.body.data._id);

    const report = await post('/api/reports', f.t1Token).send({
      student: String(f.s1._id),
      date: utcDay(0),
      subject: 'Quran',
      performanceRating: 4,
    });
    expect(report.status).toBe(201);
    expect(report.body.data.status).toBe('submitted');

    await post(`/api/online-sessions/${sessionId}/join`, f.p1Token).send({
      student: String(f.s1._id),
    });
    const left = await post(`/api/online-sessions/${sessionId}/leave`, f.p1Token).send({
      student: String(f.s1._id),
    });
    expect(left.status).toBe(200);

    const physical = await get(`/api/attendance/student/${f.s1._id}`, f.adminToken);
    expect(physical.status).toBe(200);
    expect(physical.body.data.records).toHaveLength(0);
    expect(await Attendance.countDocuments({ student: f.s1._id })).toBe(0);

    const onlineBefore = await get(`/api/online-sessions/${sessionId}/attendance`, f.t1Token);
    expect(onlineBefore.status).toBe(200);
    expect(onlineBefore.body.data.separateFromPhysicalAttendance).toBe(true);
    expect(onlineBefore.body.data.rows).toHaveLength(1);
    expect(onlineBefore.body.data.rows[0]).toEqual(expect.objectContaining({ status: 'unrecorded' }));
    expect(await OnlineSessionAttendance.countDocuments({ session: sessionId })).toBe(0);

    const parentRecord = await post(`/api/online-sessions/${sessionId}/attendance`, f.p1Token).send({
      student: String(f.s1._id),
      status: 'joined',
    });
    expect(parentRecord.status).toBe(403);

    const manual = await post(`/api/online-sessions/${sessionId}/attendance`, f.adminToken).send({
      student: String(f.s1._id),
      status: 'joined',
      notes: 'Marked by administrator',
    });
    expect(manual.status).toBe(200);
    expect(manual.body.data.source).toBe('manual');

    const onlineAfter = await get(`/api/online-sessions/${sessionId}/attendance`, f.adminToken);
    expect(onlineAfter.body.data.summary).toEqual({ joined: 1, absent: 0 });
    expect(onlineAfter.body.data.rows[0]).toEqual(expect.objectContaining({
      status: 'joined',
      notes: 'Marked by administrator',
    }));
    expect(await OnlineSessionAttendance.countDocuments({ session: created.body.data._id })).toBe(1);

    const reportsAfter = await get(`/api/reports/student/${f.s1._id}`, f.t1Token);
    expect(reportsAfter.status).toBe(200);
    expect(reportsAfter.body.data).toHaveLength(1);
    expect(String(reportsAfter.body.data[0]._id)).toBe(String(report.body.data._id));
    expect(reportsAfter.body.data[0].status).toBe('submitted');
  });

  it('computes scoped attendance summaries and submission gaps from the policy window', async () => {
    const f = await calculationFixture('CALC5');
    const today = utcDay(0);
    const yesterday = utcDay(-1);

    const policy = await patch('/api/attendance-insights/policy', f.adminToken).send({
      absenceThreshold: 2,
      windowDays: 7,
    });
    expect(policy.status).toBe(200);

    const class3 = await createClass({
      name: 'CALC5 Class C',
      category: 'Nazra',
      academicYear: '2026/27',
      teachers: [f.t1.teacher._id],
    });
    const s3 = await createStudent({
      admissionNumber: 'CALC5-S3',
      firstName: 'CALC5Three',
      currentClass: f.class1._id,
      assignedTeacher: f.t1.teacher._id,
    });
    const s4 = await createStudent({
      admissionNumber: 'CALC5-S4',
      firstName: 'CALC5Four',
      currentClass: class3._id,
      assignedTeacher: f.t1.teacher._id,
    });

    for (const [student, date, status] of [
      [f.s1, today, 'present'],
      [f.s1, yesterday, 'absent'],
      [f.s2, today, 'absent'],
    ]) {
      const recorded = await post('/api/attendance', f.adminToken).send({
        student: String(student._id),
        date,
        status,
        classId: String(student.currentClass),
      });
      expect(recorded.status).toBe(201);
    }

    const adminSummary = await get(`/api/attendance-insights/summary?date=${today}`, f.adminToken);
    expect(adminSummary.status).toBe(200);
    expect(adminSummary.body.data.period).toEqual(expect.objectContaining({
      windowDays: 7,
      to: new Date(`${today}T00:00:00.000Z`).toISOString(),
    }));
    expect(adminSummary.body.data.threshold).toBe(2);
    expect(adminSummary.body.data.overall).toEqual({ total: 3, absent: 2, percentage: 33.33 });

    const adminClasses = new Map(adminSummary.body.data.classes.map((item) => [String(item.classId), item]));
    expect(adminClasses.get(String(f.class1._id))).toEqual(expect.objectContaining({
      students: 2,
      total: 2,
      absent: 1,
      percentage: 50,
    }));
    expect(adminClasses.get(String(f.class2._id))).toEqual(expect.objectContaining({
      students: 1,
      total: 1,
      absent: 1,
      percentage: 0,
    }));
    expect(adminClasses.get(String(class3._id))).toEqual(expect.objectContaining({
      students: 1,
      total: 0,
      percentage: 0,
    }));

    const adminSubmission = new Map(
      adminSummary.body.data.submission.map((item) => [String(item.classId), item]),
    );
    expect(adminSubmission.get(String(class3._id))).toEqual(expect.objectContaining({
      expected: 1,
      submitted: 0,
      isMissing: true,
    }));

    const teacherSummary = await get(`/api/attendance-insights/summary?date=${today}`, f.t1Token);
    expect(teacherSummary.status).toBe(200);
    expect(teacherSummary.body.data.overall).toEqual({ total: 2, absent: 1, percentage: 50 });
    const teacherClassIds = teacherSummary.body.data.classes.map((item) => String(item.classId));
    expect(teacherClassIds).toEqual(expect.arrayContaining([String(f.class1._id), String(class3._id)]));
    expect(teacherClassIds).not.toContain(String(f.class2._id));
    expect(teacherSummary.body.data.submission.find((item) => String(item.classId) === String(class3._id)))
      .toEqual(expect.objectContaining({ isMissing: true }));

    const parentSummary = await get(`/api/attendance-insights/summary?date=${today}`, f.p1Token);
    expect(parentSummary.status).toBe(200);
    expect(parentSummary.body.data.overall).toEqual({ total: 2, absent: 1, percentage: 50 });
    expect(parentSummary.body.data.classes).toHaveLength(1);
    expect(String(parentSummary.body.data.classes[0].classId)).toBe(String(f.class1._id));
    expect(parentSummary.body.data.submission).toEqual([]);

    expect(s3.currentClass).toBeDefined();
    expect(s4.currentClass).toBeDefined();
  });
});
