import { ParaCompletion } from '../models/ParaCompletion.js';
import { ParaTest } from '../models/ParaTest.js';
import { Student } from '../models/Student.js';
import { Teacher } from '../models/Teacher.js';
import { Class } from '../models/Class.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/apiError.js';
import {
  getPagination,
  paginationMeta,
  sendSuccess,
  buildDateFilter,
  parseDate,
} from '../utils/http.js';
import {
  getAccessibleStudent,
  scopedStudentFilter,
  teacherProfileForUser,
} from '../utils/scope.js';
import { recordAudit } from '../services/audit.service.js';
import {
  notifyAdmins,
  notifyParentsOfStudent,
  notifyUsers,
} from '../services/notification.service.js';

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
    message: `${student.firstName} ${student.lastName} completed Para ${completion.paraNumber}. Assign an examiner.`,
    student: student._id,
    relatedId: completion._id,
    relatedModel: 'ParaCompletion',
    link: `/admin/para/${completion._id}`,
  });
  await recordAudit({ req, action: 'PARA_COMPLETION_RECORDED', resourceType: 'ParaCompletion', resourceId: completion._id });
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
  const tests = await ParaTest.find({ paraCompletion: item._id }).populate('examiner', 'name').sort({ attemptNumber: 1 }).lean();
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

// Assigns an examiner (must be an authorised examiner) and creates a test attempt.
export const scheduleTest = asyncHandler(async (req, res) => {
  const completion = await ParaCompletion.findById(req.params.id);
  if (!completion) throw notFound('Para completion not found');
  await getAccessibleStudent(req, completion.student);

  const examiner = await Teacher.findById(req.body.examiner);
  if (!examiner || !examiner.isActive || !examiner.isExaminer) {
    throw badRequest('Selected examiner is not authorised to conduct para tests');
  }
  const attemptNumber = (await ParaTest.countDocuments({ paraCompletion: completion._id })) + 1;
  const test = await ParaTest.create({
    paraCompletion: completion._id,
    student: completion.student,
    paraNumber: completion.paraNumber,
    examiner: examiner._id,
    scheduledBy: req.user._id,
    examDate: parseDate(req.body.examDate) || new Date(),
    attemptNumber,
    status: 'scheduled',
  });
  completion.status = 'scheduled';
  completion.latestTest = test._id;
  await completion.save();

  if (examiner.user) {
    await notifyUsers({
      recipients: [examiner.user],
      role: 'teacher',
      type: 'para_test_scheduled',
      title: 'Para examination assigned',
      message: `You have been assigned as examiner for Para ${completion.paraNumber} (attempt ${attemptNumber}).`,
      student: completion.student,
      relatedId: test._id,
      relatedModel: 'ParaTest',
      link: `/teacher/para-tests/${test._id}`,
    });
  }
  await recordAudit({
    req,
    action: 'PARA_TEST_SCHEDULED',
    resourceType: 'ParaTest',
    resourceId: test._id,
    details: { examiner: examiner._id, attemptNumber },
  });
  return sendSuccess(res, test, 201);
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

export const submitResult = asyncHandler(async (req, res) => {
  const test = await ParaTest.findById(req.params.id);
  if (!test) throw notFound('Para test not found');
  if (test.status !== 'scheduled') throw conflict('This test result has already been submitted');

  const teacher = await teacherProfileForUser(req.user._id);
  if (!teacher || String(teacher._id) !== String(test.examiner)) {
    throw forbidden('Only the assigned examiner can submit this result');
  }
  if (req.body.obtainedMarks > req.body.totalMarks) throw badRequest('Obtained marks exceed total marks');

  test.totalMarks = req.body.totalMarks;
  test.obtainedMarks = req.body.obtainedMarks;
  test.mistakes = req.body.mistakes;
  test.performanceRating = req.body.performanceRating;
  test.result = req.body.result;
  test.remarks = req.body.remarks;
  test.nextRecommendation = req.body.nextRecommendation;
  test.status = 'completed';
  test.publishedAt = new Date();
  await test.save();

  const completion = await ParaCompletion.findById(test.paraCompletion);
  completion.status = test.result === 'pass' ? 'passed' : 'failed';
  completion.latestTest = test._id;
  await completion.save();

  const student = await Student.findById(test.student).select('firstName lastName').lean();
  const name = student ? `${student.firstName} ${student.lastName}` : 'A student';
  const message = `Para ${test.paraNumber} examination result for ${name}: ${test.result.toUpperCase()} (${test.obtainedMarks}/${test.totalMarks}).`;

  await notifyAdmins({
    type: 'para_test_published',
    title: 'Para test result published',
    message,
    student: test.student,
    relatedId: test._id,
    relatedModel: 'ParaTest',
    link: `/admin/para-tests/${test._id}`,
  });
  await notifyParentsOfStudent(test.student, {
    type: 'para_test_published',
    title: 'Your child’s Para test result',
    message,
    student: test.student,
    relatedId: test._id,
    relatedModel: 'ParaTest',
    link: `/parent/para-tests/${test._id}`,
  });

  await recordAudit({
    req,
    action: 'PARA_TEST_RESULT_SUBMITTED',
    resourceType: 'ParaTest',
    resourceId: test._id,
    details: { result: test.result, obtainedMarks: test.obtainedMarks, attemptNumber: test.attemptNumber },
  });
  return sendSuccess(res, test);
});
