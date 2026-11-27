import { StudentDailyReport } from '../models/StudentDailyReport.js';
import { Class } from '../models/Class.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { badRequest, forbidden, notFound } from '../utils/apiError.js';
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
import { notifyAdmins } from '../services/notification.service.js';

function normalizeDate(value) {
  const source = parseDate(value) || new Date();
  return new Date(Date.UTC(source.getUTCFullYear(), source.getUTCMonth(), source.getUTCDate()));
}

export const createReport = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin' && req.user.role !== 'teacher') throw forbidden();
  const student = await getAccessibleStudent(req, req.body.student);
  const teacher = await teacherProfileForUser(req.user._id);
  if (req.user.role === 'teacher' && !teacher) throw forbidden('Teacher profile not found');

  const teacherId = teacher?._id || req.body.teacher;
  if (!teacherId) throw badRequest('Teacher is required when creating a daily report');

  const classId = req.body.classId || student.currentClass;
  const classDoc = classId ? await Class.findById(classId).select('name').lean() : null;
  const report = await StudentDailyReport.create({
    ...req.body,
    date: normalizeDate(req.body.date),
    teacher: teacherId,
    classSnapshot: classId,
    className: classDoc?.name,
  });

  if (report.status === 'submitted') {
    await notifyAdmins({
      type: 'daily_report_submitted',
      title: 'New daily report submitted',
      message: `${student.firstName} ${student.lastName} — ${report.subject} (${report.date.toISOString().slice(0, 10)})`,
      student: student._id,
      relatedId: report._id,
      relatedModel: 'StudentDailyReport',
      link: `/admin/reports/${report._id}`,
    });
  }
  await recordAudit({ req, action: 'DAILY_REPORT_SUBMITTED', resourceType: 'StudentDailyReport', resourceId: report._id });
  return sendSuccess(res, report, 201);
});

export const listReports = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = await scopedStudentFilter(req, req.query.student);
  if (req.query.teacher) filter.teacher = req.query.teacher;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.subject) filter.subject = { $regex: req.query.subject, $options: 'i' };
  if (req.query.unread === 'true') filter.status = 'submitted';
  const dateFilter = buildDateFilter(req.query);
  if (dateFilter) filter.date = dateFilter;

  const [reports, total] = await Promise.all([
    StudentDailyReport.find(filter)
      .populate('student', 'firstName lastName admissionNumber')
      .populate('teacher', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    StudentDailyReport.countDocuments(filter),
  ]);
  return sendSuccess(res, reports, 200, paginationMeta(total, page, limit));
});

export const getReport = asyncHandler(async (req, res) => {
  const report = await StudentDailyReport.findById(req.params.id)
    .populate('student', 'firstName lastName admissionNumber')
    .populate('teacher', 'name')
    .lean();
  if (!report) throw notFound('Report not found');
  await getAccessibleStudent(req, report.student._id);
  return sendSuccess(res, report);
});

export const studentReports = asyncHandler(async (req, res) => {
  const student = await getAccessibleStudent(req, req.params.id);
  const dateFilter = buildDateFilter(req.query);
  const filter = { student: student._id };
  if (dateFilter) filter.date = dateFilter;
  const reports = await StudentDailyReport.find(filter).sort({ date: -1 }).lean();
  return sendSuccess(res, reports);
});

export const requestCorrection = asyncHandler(async (req, res) => {
  const report = await StudentDailyReport.findById(req.params.id);
  if (!report) throw notFound('Report not found');
  await getAccessibleStudent(req, report.student);
  if (req.user.role === 'teacher') {
    const teacher = await teacherProfileForUser(req.user._id);
    if (!teacher || String(report.teacher) !== String(teacher._id)) {
      throw forbidden('Only the submitting teacher can request a correction');
    }
  }
  if (!['submitted', 'reviewed'].includes(report.status)) {
    throw badRequest('Correction can only be requested on a submitted report');
  }
  report.status = 'correction_requested';
  report.correctionNote = req.body.note;
  await report.save();
  await recordAudit({ req, action: 'CORRECTION_REQUESTED', resourceType: 'StudentDailyReport', resourceId: report._id });
  return sendSuccess(res, report);
});

export const reviewReport = asyncHandler(async (req, res) => {
  const report = await StudentDailyReport.findByIdAndUpdate(
    req.params.id,
    {
      status: 'reviewed',
      reviewedBy: req.user._id,
      reviewedAt: new Date(),
      ...(req.body.note ? { correctionNote: req.body.note } : {}),
    },
    { new: true },
  ).lean();
  if (!report) throw notFound('Report not found');
  await recordAudit({ req, action: 'REPORT_REVIEWED', resourceType: 'StudentDailyReport', resourceId: report._id });
  return sendSuccess(res, report);
});
