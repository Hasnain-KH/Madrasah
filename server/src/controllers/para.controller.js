import { ParaCompletion } from '../models/ParaCompletion.js';
import { ParaTest } from '../models/ParaTest.js';
import { Student } from '../models/Student.js';
import { Teacher } from '../models/Teacher.js';
import { Class } from '../models/Class.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { conflict, forbidden, notFound } from '../utils/apiError.js';
import { getPagination, paginationMeta, sendSuccess, buildDateFilter, parseDate } from '../utils/http.js';
import { getAccessibleStudent, scopedStudentFilter, teacherProfileForUser } from '../utils/scope.js';
import { recordAudit } from '../services/audit.service.js';
import { notifyAdmins } from '../services/notification.service.js';
import { env } from '../config/env.js';
import {
  atomic,
  completionFor,
  eligible,
  notifyExaminer,
  publish,
  same,
  schedule,
  slotFields,
  syncProgress,
  version,
} from '../services/para.service.js';

async function snapshotFor(student) {
  const classDoc = student.currentClass
    ? await Class.findById(student.currentClass).select('name').lean()
    : null;
  return { classSnapshot: student.currentClass, className: classDoc?.name };
}

export const createCompletion = asyncHandler(async (req, res) => {
  const student = await getAccessibleStudent(req, req.body.student);
  const teacher = await teacherProfileForUser(req.user._id);
  if (req.user.role === 'teacher' && !teacher) throw forbidden('Teacher profile not found');

  if (await ParaCompletion.exists({ student: student._id, paraNumber: req.body.paraNumber })) {
    throw conflict(`Para ${req.body.paraNumber} is already recorded for this student`);
  }

  const completion = await ParaCompletion.create({
    student: student._id,
    paraNumber: req.body.paraNumber,
    completionDate: parseDate(req.body.completionDate) || new Date(),
    recordedBy: teacher?._id || req.body.recordedBy || student.assignedTeacher,
    notes: req.body.notes,
    ...(await snapshotFor(student)),
  });

  await notifyAdmins({
    type: 'para_test_scheduled',
    title: 'Para completion awaiting examination',
    message: 'Review pending assignments in the Para Test Center.',
    student: student._id,
    relatedId: completion._id,
    relatedModel: 'ParaCompletion',
    link: '/admin/para',
  });
  await recordAudit({
    req,
    action: 'PARA_COMPLETION_RECORDED',
    resourceType: 'ParaCompletion',
    resourceId: completion._id,
  });
  return sendSuccess(res, completion, 201);
});

export const listCompletions = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = await scopedStudentFilter(req, req.query.student);
  if (req.query.paraNumber) filter.paraNumber = Number(req.query.paraNumber);
  if (req.query.status) filter.status = req.query.status;
  const dateFilter = buildDateFilter(req.query);
  if (dateFilter) filter.completionDate = dateFilter;

  const [items, total] = await Promise.all([
    ParaCompletion.find(filter)
      .populate('student', 'firstName lastName admissionNumber')
      .populate('recordedBy', 'name')
      .populate('latestTest')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    ParaCompletion.countDocuments(filter),
  ]);
  return sendSuccess(res, items, 200, paginationMeta(total, page, limit));
});

export const getCompletion = asyncHandler(async (req, res) => {
  const item = await ParaCompletion.findById(req.params.id)
    .populate('student', 'firstName lastName admissionNumber')
    .populate('recordedBy', 'name')
    .lean();
  if (!item) throw notFound('Para completion not found');
  await getAccessibleStudent(req, item.student._id);
  const tests = await ParaTest.find({ paraCompletion: item._id })
    .populate('examiner', 'name')
    .sort({ attemptNumber: 1 })
    .lean();
  return sendSuccess(res, { ...item, tests });
});

export const studentCompletions = asyncHandler(async (req, res) => {
  const student = await getAccessibleStudent(req, req.params.id);
  const items = await ParaCompletion.find({ student: student._id })
    .populate('latestTest')
    .sort({ paraNumber: 1 })
    .lean();
  return sendSuccess(res, items);
});

export const listTests = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = await scopedStudentFilter(req, req.query.student);
  if (req.query.paraCompletion) filter.paraCompletion = req.query.paraCompletion;
  if (req.query.examiner) filter.examiner = req.query.examiner;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.paraNumber) filter.paraNumber = Number(req.query.paraNumber);
  const dateFilter = buildDateFilter(req.query);
  if (dateFilter) filter.examDate = dateFilter;

  const [items, total] = await Promise.all([
    ParaTest.find(filter)
      .populate('student', 'firstName lastName admissionNumber')
      .populate('examiner', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    ParaTest.countDocuments(filter),
  ]);
  return sendSuccess(res, items, 200, paginationMeta(total, page, limit));
});

export const getTest = asyncHandler(async (req, res) => {
  const item = await ParaTest.findById(req.params.id)
    .populate('student', 'firstName lastName admissionNumber')
    .populate('examiner', 'name')
    .lean();
  if (!item) throw notFound('Para test not found');
  await getAccessibleStudent(req, item.student._id);
  return sendSuccess(res, item);
});

export const studentTests = asyncHandler(async (req, res) => {
  const student = await getAccessibleStudent(req, req.params.id);
  const tests = await ParaTest.find({ student: student._id })
    .populate('examiner', 'name')
    .sort({ paraNumber: 1, attemptNumber: 1 })
    .lean();
  return sendSuccess(res, tests);
});

// The center includes explicitly assigned exams even outside the teacher's
// roster. This does not grant access to other exams or to the student profile.
const studentFields = 'firstName lastName admissionNumber assignedTeacher currentClass photoUrl';
const populateStudent = {
  path: 'student',
  select: studentFields,
  populate: [
    { path: 'assignedTeacher', select: 'name' },
    { path: 'currentClass', select: 'name academicYear' },
  ],
};

export const center = asyncHandler(async (req, res) => {
  const { page, skip, limit } = getPagination(req.query);
  const teacher =
    req.user.role === 'teacher'
      ? await Teacher.findOne({ user: req.user._id, isActive: true, isExaminer: true }).select('_id').lean()
      : null;
  const roster = await scopedStudentFilter(req);
  const filter = teacher ? { $or: [roster, { examiner: teacher._id }] } : roster;
  const [tests, completions, students, examiners] = await Promise.all([
    ParaTest.find(filter)
      .select(
        'student examiner paraNumber examDate time status attemptNumber paraCompletion publishedAt result revision totalMarks obtainedMarks suggestedDate className' +
          (req.query.details === 'yes'
            ? ' counts durationMs performanceRating weakPortions remarks quickRemarks nextRecommendation retestReason mistakes'
            : ''),
      )
      .populate(populateStudent)
      .populate('examiner', 'name')
      .sort({ _id: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    ParaCompletion.find(roster)
      .select('student paraNumber recordedBy className status latestTest completionDate')
      .populate('recordedBy', 'name')
      .sort({ _id: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Student.find({ _id: roster.student })
      .select(studentFields + ' isActive')
      .populate('assignedTeacher', 'name')
      .populate('currentClass', 'name academicYear')
      .sort({ _id: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    req.user.role === 'admin'
      ? Teacher.find({ isActive: true, isExaminer: true, user: { $ne: null } })
          .select('name')
          .sort({ _id: 1 })
          .skip(skip)
          .limit(limit)
          .lean()
      : [],
  ]);
  const myDrafts = teacher
    ? await ParaTest.distinct('_id', {
        _id: { $in: tests.map((t) => t._id) },
        examiner: teacher._id,
        status: 'scheduled',
        'draft.owner': req.user._id,
      })
    : [];
  const ids = new Set(myDrafts.map(String));
  return sendSuccess(res, {
    tests: tests.filter((t) => t.student).map((t) => ({ ...t, hasDraft: ids.has(String(t._id)) })),
    students,
    examiners,
    completions,
    examinerId: teacher?._id,
    school: { name: env.branding?.name, logo: env.branding?.logoUrl },
    more: [tests, completions, students, examiners].some((list) => list.length === limit),
    page,
  });
});

async function assigned(req, allowCompleted = false) {
  const teacher = await Teacher.findOne({ user: req.user._id, isActive: true, isExaminer: true }).lean();
  if (!teacher) throw forbidden('Only the assigned examiner can mark this test');
  const test = await ParaTest.findById(req.params.id).select('+draft +submissionId').lean();
  if (!test) throw notFound('Para test not found');
  if (!same(test.examiner, teacher._id)) throw forbidden('Only the assigned examiner can mark this test');
  if (test.status !== 'scheduled' && !allowCompleted) throw conflict('Test closed');
  if (test.draft && !same(test.draft.owner, req.user._id)) throw forbidden('Draft owner changed');
  if (
    test.status === 'scheduled' &&
    !(await ParaCompletion.exists({
      _id: test.paraCompletion,
      latestTest: test._id,
      student: test.student,
      paraNumber: test.paraNumber,
      status: 'scheduled',
    }))
  )
    throw conflict('Assignment changed');
  return test;
}

export const workspace = asyncHandler(async (req, res) => {
  const test = await assigned(req);
  const student = await Student.findById(test.student)
    .select(studentFields)
    .populate('assignedTeacher', 'name')
    .populate('currentClass', 'name academicYear')
    .lean();
  if (!student) throw notFound('Student not found');
  const [history, passed] = await Promise.all([
    ParaTest.find({ paraCompletion: test.paraCompletion, status: 'completed' })
      .populate('examiner', 'name')
      .sort({ attemptNumber: -1 })
      .lean(),
    ParaTest.distinct('paraNumber', { student: test.student, status: 'completed', result: 'pass' }),
  ]);
  return sendSuccess(res, {
    student,
    history,
    passed: passed.length,
    draft: test.draft?.data || null,
    revision: test.revision || 0,
    examDate: test.examDate,
    time: test.time,
  });
});

export const saveDraft = asyncHandler(async (req, res) => {
  const test = await assigned(req);
  const { revision, data } = req.body;
  const change = data ? { $set: { draft: { owner: req.user._id, data } } } : { $unset: { draft: 1 } };
  const saved = await ParaTest.findOneAndUpdate(
    { _id: test._id, examiner: test.examiner, status: 'scheduled', ...version(revision) },
    { ...change, $inc: { revision: 1 } },
    { new: true },
  )
    .select('revision')
    .lean();
  if (!saved) throw conflict('A newer draft exists');
  return sendSuccess(res, saved);
});

export const scheduleTest = asyncHandler(async (req, res) => {
  const completion = await completionFor(req.params.id);
  const examiner = await eligible(req.body.examiner);
  const test = await schedule(
    req,
    completion,
    examiner,
    slotFields(examiner._id, completion.student, req.body.examDate, req.body.time),
  );
  return sendSuccess(res, test, 201);
});

export const bulkSchedule = asyncHandler(async (req, res) => {
  const { ids, examDate, time, interval, preview } = req.body;
  const examiner = await eligible(req.body.examiner);
  const start = new Date(examDate);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start.getTime() + 86400000);
  const workload = await ParaTest.countDocuments({
    examiner: examiner._id,
    status: 'scheduled',
    examDate: { $gte: start, $lt: end },
  });
  const rows = [];
  const occupied = new Set();
  for (const [index, id] of ids.entries()) {
    try {
      const completion = await completionFor(id);
      const fields = slotFields(examiner._id, completion.student, examDate, time, (interval || 0) * index);
      const duplicate =
        ids.indexOf(id) !== index || (await ParaTest.exists({ paraCompletion: id, status: 'scheduled' }));
      const busy =
        fields.slot &&
        (occupied.has(fields.slot) ||
          (await ParaTest.exists({
            $or: [{ slot: fields.slot }, { studentSlot: fields.studentSlot }],
          })));
      const state = duplicate ? 'duplicate' : busy ? 'busy' : preview ? 'eligible' : 'saved';
      if (!duplicate && !busy) {
        if (!preview) await schedule(req, completion, examiner, fields);
        occupied.add(fields.slot);
      }
      rows.push({ id, state, time: fields.time });
    } catch (error) {
      rows.push({ id, state: error.code === 11000 || error.statusCode === 409 ? 'duplicate' : 'failed' });
    }
  }
  return sendSuccess(res, { rows, workload, preview });
});

export const changeSchedule = asyncHandler(async (req, res) => {
  const { revision, action, examDate, time } = req.body;
  const original = await ParaTest.findById(req.params.id).select('+draft').lean();
  if (!original) throw notFound('Test not found');
  if (action === 'cancel' && original.draft) throw conflict('An active draft needs review');
  if (action === 'move' && !examDate) throw badRequest('Select a date');
  const examiner =
    action === 'move' ? await eligible(original.examiner) : await Teacher.findById(original.examiner).lean();
  const changes =
    action === 'cancel'
      ? { $set: { status: 'cancelled' }, $unset: { slot: 1, studentSlot: 1, openFor: 1 } }
      : {
          $set: slotFields(original.examiner, original.student, examDate, time),
          ...(!time && { $unset: { time: 1, slot: 1, studentSlot: 1 } }),
        };
  const saved = await atomic(async (session) => {
    const test = await ParaTest.findOneAndUpdate(
      { _id: original._id, status: 'scheduled', ...version(revision) },
      { ...changes, $inc: { revision: 1 } },
      { session, new: true },
    ).lean();
    if (!test) throw conflict('Schedule changed');
    if (action === 'cancel') await syncProgress(test, session);
    return test;
  });
  await recordAudit({
    req,
    action: action === 'cancel' ? 'PARA_TEST_CANCELLED' : 'PARA_TEST_RESCHEDULED',
    resourceType: 'ParaTest',
    resourceId: saved._id,
    details: {
      previous: original.examDate,
      examDate: saved.examDate,
      previousTime: original.time,
      time: saved.time,
    },
  });
  if (examiner?.user) await notifyExaminer(saved, examiner, action);
  return sendSuccess(res, saved);
});

export const submitResult = asyncHandler(async (req, res) => {
  const test = await assigned(req, true);
  const { revision, submissionId, ...result } = req.body;
  const replay = async () => {
    if (!submissionId) throw conflict('Result already recorded');
    const existing = await ParaTest.findOne({
      _id: test._id,
      examiner: test.examiner,
      status: 'completed',
      submissionId,
    }).lean();
    if (!existing) throw conflict('Test or draft changed');
    await syncProgress(existing, null);
    await publish(existing);
    return sendSuccess(res, existing);
  };
  if (test.status !== 'scheduled') return replay();
  if (test.draft && revision === undefined) throw conflict('Resume your saved draft first');
  const saved = await atomic(async (session) => {
    const current = await ParaTest.findOneAndUpdate(
      {
        _id: test._id,
        examiner: test.examiner,
        status: 'scheduled',
        ...version(revision ?? test.revision),
      },
      {
        $set: { ...result, submissionId, status: 'completed', publishedAt: new Date() },
        $inc: { revision: 1 },
        $unset: { draft: 1, slot: 1, studentSlot: 1, openFor: 1 },
      },
      { new: true, session, runValidators: true },
    ).lean();
    if (current) await syncProgress(current, session);
    return current;
  });
  if (!saved) return replay();
  await recordAudit({
    req,
    action: 'PARA_TEST_RESULT_SUBMITTED',
    resourceType: 'ParaTest',
    resourceId: saved._id,
    details: { result: saved.result, obtainedMarks: saved.obtainedMarks, attemptNumber: saved.attemptNumber },
  });
  await publish(saved);
  return sendSuccess(res, saved);
});
