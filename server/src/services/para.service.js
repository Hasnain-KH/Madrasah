import mongoose from 'mongoose';
import { ParaCompletion } from '../models/ParaCompletion.js';
import { ParaTest } from '../models/ParaTest.js';
import { Teacher } from '../models/Teacher.js';
import { Student } from '../models/Student.js';
import { User } from '../models/User.js';
import { badRequest, conflict, notFound } from '../utils/apiError.js';
import { recordAudit } from './audit.service.js';
import { notifyUsers, notifyAdmins, notifyParentsOfStudent } from './notification.service.js';

export const same = (a, b) => !!a && !!b && String(a) === String(b);
export const version = (revision) => (revision ? { revision } : { revision: { $in: [null, 0] } });

// Deployments on replica sets support multi-document transactions. Standalone
// development databases use guarded writes and a compensating schedule change.
export async function atomic(work) {
  const type = mongoose.connection.getClient().topology?.description?.type;
  if (!['ReplicaSetWithPrimary', 'Sharded'].includes(type)) return work(null);
  return mongoose.connection.transaction(work);
}

export async function eligible(examiner) {
  const profile = await Teacher.findOne({ _id: examiner, isActive: true, isExaminer: true })
    .select('user name')
    .lean();
  if (!profile?.user || !(await User.exists({ _id: profile.user, role: 'teacher', isActive: true }))) {
    throw badRequest('Examiner unavailable');
  }
  return profile;
}

export function slotFields(examiner, student, date, time, offset = 0) {
  const examDate = new Date(date || Date.now());
  if (!Number.isFinite(examDate.getTime())) throw badRequest('Invalid date');
  if (!time) return { examDate };
  const [h, m] = time.split(':').map(Number);
  const mins = h * 60 + m + offset;
  if (mins >= 1440) throw badRequest('Schedule exceeds one day');
  const clock = [Math.floor(mins / 60), mins % 60].map((v) => String(v).padStart(2, '0')).join(':');
  const slotFor = (who) => [who, examDate.toISOString().slice(0, 10), clock].join('/');
  return { examDate, time: clock, slot: slotFor(examiner), studentSlot: slotFor(student) };
}

export async function notifyExaminer(test, examiner, change = 'assigned') {
  await notifyUsers({
    recipients: [examiner.user],
    role: 'teacher',
    type: 'para_test_scheduled',
    title: 'Para examination update',
    message: 'Review the updated examination schedule in the Para Test Center.',
    student: test.student,
    relatedId: test._id,
    relatedModel: 'ParaTest',
    link: '/teacher/para',
    eventKey: [test._id, change, test.revision || 0].join('/'),
  }).catch(() => {});
}

export async function schedule(req, completion, examiner, fields) {
  const item = await atomic(async (session) => {
    const last = await ParaTest.findOne({ paraCompletion: completion._id })
      .sort({ attemptNumber: -1 })
      .session(session)
      .lean();
    if (await ParaTest.exists({ paraCompletion: completion._id, status: 'scheduled' }).session(session)) {
      throw conflict('Already assigned');
    }
    const test = new ParaTest({
      paraCompletion: completion._id,
      openFor: completion._id,
      student: completion.student,
      examiner: examiner._id,
      scheduledBy: req.user._id,
      paraNumber: completion.paraNumber,
      attemptNumber: (last?.attemptNumber || 0) + 1,
      className: completion.className,
      ...fields,
    });
    await test.save({ session });
    try {
      const update = await ParaCompletion.updateOne(
        {
          _id: completion._id,
          latestTest: completion.latestTest || null,
          status: completion.status,
        },
        { $set: { status: 'scheduled', latestTest: test._id } },
        { session },
      );
      if (!update.matchedCount) throw conflict('Schedule changed');
    } catch (error) {
      if (!session)
        await ParaTest.updateOne(
          { _id: test._id, status: 'scheduled' },
          { $set: { status: 'cancelled' }, $unset: { slot: 1, studentSlot: 1, openFor: 1 } },
        );
      throw error;
    }
    return test.toObject();
  });
  await recordAudit({
    req,
    action: 'PARA_TEST_SCHEDULED',
    resourceType: 'ParaTest',
    resourceId: item._id,
    details: { examiner: examiner._id, attemptNumber: item.attemptNumber },
  });
  await notifyExaminer(item, examiner);
  delete item.openFor;
  delete item.slot;
  delete item.studentSlot;
  return item;
}

export async function completionFor(id) {
  const completion = await ParaCompletion.findById(id).lean();
  if (!completion || !(await Student.exists({ _id: completion.student, isActive: true }))) {
    throw notFound('Completion unavailable');
  }
  return completion;
}

export async function syncProgress(test, session) {
  let result = test.result;
  if (test.status === 'cancelled') {
    result = (
      await ParaTest.findOne({ paraCompletion: test.paraCompletion, status: 'completed' })
        .sort({ attemptNumber: -1 })
        .session(session)
        .lean()
    )?.result;
  }
  // A delayed retry must never change the status of a newer attempt.
  await ParaCompletion.updateOne(
    { _id: test.paraCompletion, latestTest: test._id },
    { $set: { status: result ? (result === 'pass' ? 'passed' : 'failed') : 'pending_exam' } },
    { session },
  );
}

export async function publish(test) {
  const data = {
    type: 'para_test_published',
    title: 'Para examination update',
    message: 'A new result is available in the Para Test Center.',
    student: test.student,
    relatedId: test._id,
    relatedModel: 'ParaTest',
    eventKey: 'published/' + test._id,
  };
  const teacherNotice = async () => {
    const student = await Student.findById(test.student).select('assignedTeacher').lean();
    const teacher =
      student?.assignedTeacher &&
      (await Teacher.findOne({ _id: student.assignedTeacher, isActive: true }).lean());
    if (teacher?.user)
      await notifyUsers({ ...data, recipients: [teacher.user], role: 'teacher', link: '/teacher/para' });
  };
  await Promise.allSettled([
    notifyAdmins({ ...data, link: '/admin/para' }),
    notifyParentsOfStudent(test.student, { ...data, link: '/parent/para' }),
    teacherNotice(),
  ]);
}
