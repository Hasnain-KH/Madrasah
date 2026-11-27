import {
  createUser,
  authAs,
  createParentUser,
  createStudent,
  linkGuardian,
  get,
  post,
  patch,
} from './helpers.js';

describe('Para completion and examination — complete workflow', () => {
  it('runs the full 12-step workflow against real database operations', async () => {
    // --- Setup: admin, teacher, examiner, parents ---
    const admin = await createUser({ name: 'Admin', email: 'w-admin@test.local', role: 'admin' });
    const adminToken = await authAs(admin);

    const dailyTeacher = await (async () => {
      const user = await createUser({ name: 'Daily Teacher', email: 'w-teacher@test.local', role: 'teacher' });
      const { Teacher } = await import('../src/models/Teacher.js');
      const teacher = await Teacher.create({
        user: user._id,
        name: user.name,
        email: user.email,
        employeeId: 'W-T1',
        isExaminer: false,
      });
      user.profileRef = teacher._id;
      user.profileModel = 'Teacher';
      await user.save({ validateBeforeSave: false });
      return { teacher, user };
    })();

    const examiner = await (async () => {
      const user = await createUser({ name: 'Examiner', email: 'w-examiner@test.local', role: 'teacher' });
      const { Teacher } = await import('../src/models/Teacher.js');
      const teacher = await Teacher.create({
        user: user._id,
        name: user.name,
        email: user.email,
        employeeId: 'W-E1',
        isExaminer: true,
      });
      user.profileRef = teacher._id;
      user.profileModel = 'Teacher';
      await user.save({ validateBeforeSave: false });
      return { teacher, user };
    })();

    const teacherToken = await authAs(dailyTeacher.user);
    const examinerToken = await authAs(examiner.user);

    const { parent: correctParent, user: correctParentUser } = await createParentUser({
      name: 'Correct Parent',
      email: 'w-parent@test.local',
    });
    const { parent: otherParent, user: otherParentUser } = await createParentUser({
      name: 'Other Parent',
      email: 'w-other-parent@test.local',
    });
    const parentToken = await authAs(correctParentUser);
    const otherParentToken = await authAs(otherParentUser);

    // 1. Administrator creates a class.
    const classResponse = await post('/api/classes', adminToken).send({
      name: 'Hifz Workflow',
      description: 'Workflow test class',
      category: 'Hifz',
      academicYear: '2026/27',
    });
    expect(classResponse.status).toBe(201);
    const classId = String(classResponse.body.data._id);

    // 2. Administrator adds the teacher to that class.
    const addedTeacher = await post(`/api/classes/${classId}/teachers`, adminToken).send({
      teachers: [String(dailyTeacher.teacher._id), String(examiner.teacher._id)],
    });
    expect(addedTeacher.status).toBe(200);
    expect(addedTeacher.body.data.teachers).toHaveLength(2);

    // 3. Administrator enrolls students.
    const student = await createStudent({ firstName: 'Workflow', lastName: 'Student', admissionNumber: 'WF-001' });
    const enrolled = await post(`/api/classes/${classId}/students`, adminToken).send({
      students: [String(student._id)],
      assignedTeacher: String(dailyTeacher.teacher._id),
    });
    expect(enrolled.status).toBe(200);
    await linkGuardian(correctParent, student);

    // 4. Teacher records Para completion.
    const completion = await post('/api/para/completions', teacherToken).send({
      student: String(student._id),
      paraNumber: 7,
      completionDate: '2026-06-01',
      notes: 'Completed with focus',
    });
    expect(completion.status).toBe(201);
    expect(completion.body.data.status).toBe('pending_exam');
    const completionId = String(completion.body.data._id);

    // 5. Administrator assigns an authorised examiner.
    const scheduled = await post(`/api/para/completions/${completionId}/schedule-test`, adminToken).send({
      examiner: String(examiner.teacher._id),
      examDate: '2026-06-05',
    });
    expect(scheduled.status).toBe(201);
    expect(scheduled.body.data.status).toBe('scheduled');
    expect(scheduled.body.data.attemptNumber).toBe(1);
    const testId = String(scheduled.body.data._id);

    // 6. Examiner submits the test result.
    const result = await post(`/api/para/tests/${testId}/result`, examinerToken).send({
      totalMarks: 100,
      obtainedMarks: 86,
      mistakes: 'Two tajweed errors',
      performanceRating: 4,
      result: 'pass',
      remarks: 'Strong memorisation',
      nextRecommendation: 'Proceed to Para 8',
    });
    expect(result.status).toBe(200);
    expect(result.body.data.status).toBe('completed');
    expect(result.body.data.publishedAt).toBeDefined();

    // 7. Administrator can view the result.
    const adminView = await get(`/api/para/tests/${testId}`, adminToken);
    expect(adminView.status).toBe(200);
    expect(adminView.body.data.obtainedMarks).toBe(86);

    // 8. Correct parent can view the result and full report.
    const parentView = await get(`/api/para/tests/${testId}`, parentToken);
    expect(parentView.status).toBe(200);
    const parentChildren = await get('/api/parents/me/children', parentToken);
    expect(parentChildren.body.data).toHaveLength(1);
    const parentReport = await get(`/api/parents/me/report/${student._id}`, parentToken);
    expect(parentReport.status).toBe(200);
    expect(parentReport.body.data.tests).toHaveLength(1);

    // 9. Unrelated parent cannot access the student's information.
    expect((await get(`/api/students/${student._id}`, otherParentToken)).status).toBe(403);
    expect((await get(`/api/para/tests/${testId}`, otherParentToken)).status).toBe(403);
    expect((await get(`/api/parents/me/report/${student._id}`, otherParentToken)).status).toBe(403);

    // 10. Retest preserves previous examination history.
    const retest = await post(`/api/para/completions/${completionId}/schedule-test`, adminToken).send({
      examiner: String(examiner.teacher._id),
      examDate: '2026-06-20',
    });
    expect(retest.status).toBe(201);
    expect(retest.body.data.attemptNumber).toBe(2);
    const retestResult = await post(`/api/para/tests/${retest.body.data._id}/result`, examinerToken).send({
      totalMarks: 100,
      obtainedMarks: 92,
      performanceRating: 5,
      result: 'pass',
      remarks: 'Excellent retest',
    });
    expect(retestResult.status).toBe(200);

    const allTests = await get(`/api/para/tests/student/${student._id}`, adminToken);
    expect(allTests.body.data).toHaveLength(2);
    expect(allTests.body.data.map((item) => item.attemptNumber).sort()).toEqual([1, 2]);
    expect(allTests.body.data.find((item) => item.attemptNumber === 1).obtainedMarks).toBe(86);

    // 11. Class transfers preserve historical records.
    const newClass = await post('/api/classes', adminToken).send({
      name: 'Advanced Hifz',
      category: 'Hifz',
      academicYear: '2026/27',
    });
    const transfer = await patch(`/api/students/${student._id}/transfer`, adminToken).send({
      classId: String(newClass.body.data._id),
    });
    expect(transfer.status).toBe(200);
    const historyAfterTransfer = await get(`/api/students/${student._id}/history`, adminToken);
    expect(historyAfterTransfer.body.data.tests).toHaveLength(2);

    // 12. Notifications are associated with the correct student and result.
    const adminNotifications = await get('/api/notifications', adminToken);
    const paraNotifications = adminNotifications.body.data.filter((item) => item.type === 'para_test_published');
    expect(paraNotifications.length).toBeGreaterThanOrEqual(2);
    expect(paraNotifications.every((item) => String(item.student) === String(student._id))).toBe(true);
    expect(paraNotifications.some((item) => String(item.relatedId) === String(testId))).toBe(true);

    const parentNotifications = await get('/api/notifications', parentToken);
    expect(parentNotifications.body.data).toHaveLength(2);
    expect(
      parentNotifications.body.data.every(
        (item) => item.type === 'para_test_published' && String(item.student) === String(student._id),
      ),
    ).toBe(true);
  });

  it('rejects results submitted by an unauthorised examiner', async () => {
    const admin = await createUser({ name: 'Admin', email: 'w2-admin@test.local', role: 'admin' });
    const adminToken = await authAs(admin);
    const student = await createStudent({ admissionNumber: 'WF-002' });

    const { Teacher } = await import('../src/models/Teacher.js');
    const examinerUser = await createUser({ name: 'Examiner', email: 'w2-ex@test.local', role: 'teacher' });
    const examiner = await Teacher.create({
      user: examinerUser._id,
      name: examinerUser.name,
      email: examinerUser.email,
      employeeId: 'W2-E',
      isExaminer: true,
    });
    examinerUser.profileRef = examiner._id;
    examinerUser.profileModel = 'Teacher';
    await examinerUser.save({ validateBeforeSave: false });

    const recorderUser = await createUser({ name: 'Recorder', email: 'w2-rec@test.local', role: 'teacher' });
    const recorder = await Teacher.create({
      user: recorderUser._id,
      name: recorderUser.name,
      email: recorderUser.email,
      employeeId: 'W2-R',
      isExaminer: false,
    });
    recorderUser.profileRef = recorder._id;
    recorderUser.profileModel = 'Teacher';
    await recorderUser.save({ validateBeforeSave: false });

    const completion = await post('/api/para/completions', adminToken).send({
      student: String(student._id),
      paraNumber: 3,
      recordedBy: String(recorder._id),
    });
    const scheduled = await post(`/api/para/completions/${completion.body.data._id}/schedule-test`, adminToken).send({
      examiner: String(examiner._id),
    });
    const response = await post(`/api/para/tests/${scheduled.body.data._id}/result`, await authAs(recorderUser)).send({
      totalMarks: 100,
      obtainedMarks: 50,
      result: 'fail',
    });
    expect(response.status).toBe(403);
  });

  it('refuses to schedule an examiner who is not authorised', async () => {
    const admin = await createUser({ name: 'Admin', email: 'w3-admin@test.local', role: 'admin' });
    const token = await authAs(admin);
    const student = await createStudent({ admissionNumber: 'WF-003' });
    const { teacher } = await (async () => {
      const user = await createUser({ name: 'Recorder', email: 'w3-rec@test.local', role: 'teacher' });
      const { Teacher } = await import('../src/models/Teacher.js');
      const t = await Teacher.create({ user: user._id, name: user.name, email: user.email, employeeId: 'W3-R' });
      return { teacher: t, user };
    })();
    const completion = await post('/api/para/completions', token).send({
      student: String(student._id),
      paraNumber: 2,
      recordedBy: String(teacher._id),
    });
    const response = await post(`/api/para/completions/${completion.body.data._id}/schedule-test`, token).send({
      examiner: String(teacher._id),
    });
    expect(response.status).toBe(400);
  });
});
