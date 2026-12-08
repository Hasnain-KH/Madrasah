import { createUser, authAs, createTeacher, createStudent, get, post, patch } from './helpers.js';

describe('Daily reports and permission workflow', () => {
  it('submits a report, notifies admins, and supports correction/review', async () => {
    const admin = await createUser({ name: 'Admin', email: 'r-admin@test.local', role: 'admin' });
    const adminToken = await authAs(admin);
    const { teacher, user } = await createTeacher({ name: 'RepTeacher', email: 'rep@test.local', employeeId: 'REP-1' });
    const token = await authAs(user);
    const student = await createStudent({ firstName: 'ReportStudent', assignedTeacher: teacher._id });

    const submitted = await post('/api/reports', token).send({
      student: String(student._id),
      date: '2026-04-05',
      subject: 'Quran',
      surahName: 'Al-Baqarah',
      newLesson: 'Verses 1-10',
      memorizationProgress: '10 verses memorised',
      mistakes: 3,
      performanceRating: 4,
      remarks: 'Good progress',
    });
    expect(submitted.status).toBe(201);
    expect(submitted.body.data.status).toBe('submitted');

    const adminReports = await get('/api/reports?unread=true', adminToken);
    expect(adminReports.body.data).toHaveLength(1);

    const notifications = await get('/api/notifications', adminToken);
    expect(notifications.body.data.some((item) => item.type === 'daily_report_submitted')).toBe(true);

    const correction = await patch(`/api/reports/${submitted.body.data._id}/request-correction`, token).send({
      note: 'Please add revision details',
    });
    expect(correction.status).toBe(200);
    expect(correction.body.data.status).toBe('correction_requested');

    const reviewed = await patch(`/api/reports/${submitted.body.data._id}/review`, adminToken).send({ note: 'Verified' });
    expect(reviewed.status).toBe(200);
    expect(reviewed.body.data.status).toBe('reviewed');
  });

  it('prevents teachers from requesting correction on another teacher’s report', async () => {
    const t1 = await createTeacher({ name: 'T1', email: 't1@test.local', employeeId: 'T1' });
    const t2 = await createTeacher({ name: 'T2', email: 't2@test.local', employeeId: 'T2' });
    const student1 = await createStudent({ assignedTeacher: t1.teacher._id });
    const token2 = await authAs(t2.user);

    // A teacher cannot see another teacher's student, so direct report creation is blocked at access check.
    const report = await post('/api/reports', await authAs(t1.user)).send({
      student: String(student1._id),
      subject: 'Quran',
    });
    expect(report.status).toBe(201);

    const forbiddenCorrection = await patch(`/api/reports/${report.body.data._id}/request-correction`, token2).send({
      note: 'Trying to interfere',
    });
    expect(forbiddenCorrection.status).toBe(403);
  });

  it('runs a permission request through pending to approved and notifies the parent', async () => {
    const admin = await createUser({ name: 'Admin', email: 'p-admin@test.local', role: 'admin' });
    const adminToken = await authAs(admin);
    const { teacher, user } = await createTeacher({ name: 'PermTeacher', email: 'perm@test.local', employeeId: 'PERM-1' });
    const token = await authAs(user);
    const student = await createStudent({ assignedTeacher: teacher._id });
    const { Parent } = await import('../src/models/Parent.js');
    const { User } = await import('../src/models/User.js');
    const { StudentGuardian } = await import('../src/models/StudentGuardian.js');
    const parentUser = await User.create({ name: 'Parent', email: 'perm-parent@test.local', password: 'TestPass@12345', role: 'parent' });
    const parent = await Parent.create({ name: 'Parent', user: parentUser._id, email: 'perm-parent@test.local' });
    await StudentGuardian.create({ parent: parent._id, student: student._id });
    const parentToken = await authAs(parentUser);

    const created = await post('/api/permissions', token).send({
      student: String(student._id),
      reasonType: 'going_home_early',
      reason: 'Family emergency',
      expectedReturnTime: '2026-05-01T14:00:00.000Z',
    });
    expect(created.status).toBe(201);
    expect(created.body.data.status).toBe('pending');

    const pending = await get('/api/permissions?status=pending', adminToken);
    expect(pending.body.data).toHaveLength(1);

    const decided = await patch(`/api/permissions/${created.body.data._id}/decision`, adminToken).send({
      status: 'approved',
      adminRemarks: 'Approved by administration',
    });
    expect(decided.status).toBe(200);
    expect(decided.body.data.status).toBe('approved');

    const parentNotifications = await get('/api/notifications', parentToken);
    expect(parentNotifications.body.data.some((item) => item.type === 'permission_decided')).toBe(true);
  });
});
