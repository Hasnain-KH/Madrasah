import { randomUUID } from 'node:crypto';
import {
  createUser,
  createTeacher,
  createParentUser,
  createStudent,
  linkGuardian,
  authAs,
  get,
  post,
  patch,
} from './helpers.js';
import { ParaTest } from '../src/models/ParaTest.js';
import { ParaCompletion } from '../src/models/ParaCompletion.js';
import { Notification, ParentNotification } from '../src/models/Notification.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { Teacher } from '../src/models/Teacher.js';

async function setup() {
  const admin = await authAs(await createUser({ name: 'Admin', email: 'office@example.test' }));
  const examiner = await createTeacher({
    name: 'Examiner',
    email: 'exam@example.test',
    employeeId: 'EX',
    isExaminer: true,
  });
  const teacher = await createTeacher({ name: 'Teacher', email: 'teacher@example.test', employeeId: 'TE' });
  const family = await createParentUser({ name: 'Family', email: 'home@example.test' });
  const student = await createStudent({ assignedTeacher: teacher.teacher._id });
  await linkGuardian(family.parent, student);
  const items = await ParaCompletion.create(
    [5, 8, 23].map((paraNumber) => ({ student: student._id, paraNumber, recordedBy: teacher.teacher._id })),
  );
  const ids = items.map((item) => String(item._id));
  const plan = { examiner: String(examiner.teacher._id), examDate: '2026-12-18', time: '10:00' };
  const url = '/api/para/completions/' + ids[0] + '/schedule-test';
  const schedule = () => post(url, admin).send(plan);
  return {
    admin,
    examiner,
    teacher,
    family,
    student,
    ids,
    plan,
    schedule,
    url,
    token: await authAs(examiner.user),
  };
}

const counts = { hifz: 2, tajweed: 1, talaffuz: 0, luqma: 3, hesitation: 1 };
const result = {
  totalMarks: 100,
  obtainedMarks: 78,
  result: 'fail',
  counts,
  durationMs: 54530,
  quickRemarks: ['review'],
  remarks: 'Review once more',
  weakPortions: [{ page: 'Page A', category: 'luqma', instruction: 'Revise' }],
  suggestedDate: '2026-12-27',
  retestReason: 'Pause for revision',
  submissionId: randomUUID(),
};

it('scopes assignments, private drafts, conflicts and a single publication including notifications', async () => {
  const { admin, teacher, student, family, ids, schedule, token, url, plan } = await setup();
  const parent = await authAs(family.user);
  const ordinary = await authAs(teacher.user);
  const other = await authAs((await createParentUser({ name: 'Other', email: 'other@example.test' })).user);
  const scheduled = await schedule();
  expect(scheduled.status).toBe(201);
  const id = scheduled.body.data._id;
  const path = '/api/para/tests/' + id;
  expect((await post(url, token).send(plan)).status).toBe(403);
  expect((await schedule()).status).toBe(409);
  const queue = (await get('/api/para/center', token)).body.data;
  expect(queue.students).toHaveLength(0);
  expect(queue.tests[0].student.admissionNumber).toBe(student.admissionNumber);
  expect((await get('/api/para/center', other)).body.data.tests).toHaveLength(0);
  expect((await get(path + '/workspace', ordinary)).status).toBe(403);
  expect((await get(path + '/workspace', admin)).status).toBe(403);
  const data = { counts, quickRemarks: ['good'], remarks: 'Private draft', durationMs: 5000 };
  const write = (body, who = token) => patch(path + '/draft', who).send(body);
  expect((await write({ revision: 0, data }, parent)).status).toBe(403);
  expect((await write({ revision: 0, data: { counts: { ...counts, hifz: -1 } } })).status).toBe(400);
  const writes = await Promise.all([write({ revision: 0, data }), write({ revision: 0, data })]);
  expect(writes.map((x) => x.status).sort()).toEqual([200, 409]);
  expect((await get(path + '/workspace', token)).body.data).toMatchObject({ revision: 1, draft: data });
  expect((await get('/api/para/center', token)).body.data.tests[0].hasDraft).toBe(true);
  for (const route of [
    path,
    '/api/para/center',
    '/api/para/completions',
    '/api/students/' + student._id + '/history',
  ]) {
    expect(JSON.stringify((await get(route, parent)).body)).not.toContain('Private draft');
  }
  const send = (body) => post(path + '/result', token).send(body);
  expect((await send({ ...result, revision: 0 })).status).toBe(409);
  expect(
    (await send({ ...result, revision: 1, weakPortions: [{ surah: 'Reference', from: 9, to: 2 }] })).status,
  ).toBe(400);
  const submissions = await Promise.all([send({ ...result, revision: 1 }), send({ ...result, revision: 1 })]);
  expect(submissions.some((x) => x.status === 200)).toBe(true);
  expect((await send({ ...result, revision: 1 })).status).toBe(200);
  expect((await send({ ...result, submissionId: randomUUID(), revision: 1 })).status).toBe(409);
  expect((await ParaTest.findById(id).select('+draft').lean()).draft).toBeUndefined();
  expect((await ParaCompletion.findById(ids[0])).status).toBe('failed');
  expect(await AuditLog.countDocuments({ action: 'PARA_TEST_RESULT_SUBMITTED' })).toBe(1);
  expect(
    await Notification.countDocuments({ recipient: teacher.user._id, type: 'para_test_published' }),
  ).toBe(1);
  expect(
    await ParentNotification.countDocuments({ recipient: family.user._id, type: 'para_test_published' }),
  ).toBe(1);
  expect(await ParentNotification.countDocuments()).toBe(1);
  expect(await ParentNotification.countDocuments({ isRead: false })).toBe(1);
  expect((await get(path, parent)).body.data.weakPortions[0].instruction).toBe('Revise');
  expect((await get(path, other)).status).toBe(403);
  const retests = await Promise.all([schedule(), schedule()]);
  expect(retests.filter((x) => x.status === 201)).toHaveLength(1);
  expect(await ParaTest.countDocuments({ paraCompletion: ids[0] })).toBe(2);
  expect((await ParaTest.findById(id)).result).toBe('fail');
  const next = retests.find((x) => x.status === 201).body.data;
  expect(
    (await get('/api/para/tests/' + next._id + '/workspace', token)).body.data.history[0].counts,
  ).toEqual(counts);
});

it('previews workload, rejects unauthorized bulk changes and protects rescheduling', async () => {
  const { admin, examiner, ids, plan, token } = await setup();
  const bulk = (preview, who = admin) =>
    post('/api/para/bulk', who).send({ ...plan, ids: [...ids, ids[0]], interval: 15, preview });
  expect((await bulk(false, token)).status).toBe(403);
  expect((await bulk(true)).body.data.rows.map((r) => r.state)).toEqual([
    'eligible',
    'eligible',
    'eligible',
    'duplicate',
  ]);
  expect(await ParaTest.countDocuments()).toBe(0);
  expect((await bulk(false)).body.data.rows.filter((r) => r.state === 'saved')).toHaveLength(3);
  expect((await bulk(false)).body.data.workload).toBe(3);
  const first = await ParaTest.findOne({ paraCompletion: ids[0] });
  const second = await createTeacher({
    name: 'Second',
    email: 'second@example.test',
    employeeId: 'EX2',
    isExaminer: true,
  });
  const fourth = await ParaCompletion.create({ student: first.student, paraNumber: 12 });
  const overlap = await post('/api/para/bulk', admin).send({
    ...plan,
    examiner: String(second.teacher._id),
    ids: [String(fourth._id)],
  });
  expect(overlap.body.data.rows[0].state).toBe('busy');
  const path = '/api/para/tests/' + first._id;
  const change = (action, time, revision = 0) =>
    patch(path + '/schedule', admin).send({ action, time, examDate: plan.examDate, revision });
  expect((await change('move', '10:15')).status).toBe(409);
  expect((await change('move', '13:10')).status).toBe(200);
  expect((await change('cancel')).status).toBe(409);
  expect((await change('cancel', undefined, 1)).status).toBe(200);
  expect((await ParaCompletion.findById(ids[0])).status).toBe('pending_exam');
  const active = await ParaTest.findOne({ status: 'scheduled' });
  await Teacher.updateOne({ _id: examiner.teacher._id }, { isExaminer: false });
  expect((await post('/api/para/tests/' + active._id + '/result', token).send(result)).status).toBe(403);
  expect((await bulk(false)).status).toBe(400);
});
