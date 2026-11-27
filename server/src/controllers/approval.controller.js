import { ApprovalRequest } from '../models/ApprovalRequest.js';
import { Permission } from '../models/Permission.js';
import { StudentDailyReport } from '../models/StudentDailyReport.js';
import { Student } from '../models/Student.js';
import { Teacher } from '../models/Teacher.js';
import { User } from '../models/User.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/apiError.js';
import { getPagination, paginationMeta, parseDate, sendSuccess } from '../utils/http.js';
import { getAccessibleStudent } from '../utils/scope.js';
import { notifyAdmins, notifyParentsOfStudent, notifyUsers } from '../services/notification.service.js';
import { recordAudit } from '../services/audit.service.js';

function fullName(student) {
  return student ? `${student.firstName || ''} ${student.lastName || ''}`.trim() : 'A student';
}

async function notifyRequester(request, status, actorId) {
  const recipient = await User.findById(request.requestedBy).select('role').lean();
  if (!recipient) return;
  await notifyUsers({
    recipients: [request.requestedBy],
    role: recipient.role,
    type: 'approval_reviewed',
    title: 'Request reviewed',
    message: `${request.title}: ${status}.`,
    student: request.student,
    relatedId: request._id,
    relatedModel: 'ApprovalRequest',
    link: recipient.role === 'teacher' ? '/teacher/approvals' : recipient.role === 'parent' ? '/parent/approvals' : '/admin/approvals',
  });
  if (request.student) {
    await notifyParentsOfStudent(request.student, {
      type: 'approval_reviewed',
      title: 'Request reviewed',
      message: `${request.title}: ${status}.`,
      student: request.student,
      relatedId: request._id,
      relatedModel: 'ApprovalRequest',
      link: '/parent/approvals',
    });
  }
}

export const createApproval = asyncHandler(async (req, res) => {
  if (!['admin', 'teacher', 'parent'].includes(req.user.role)) throw forbidden();
  if (req.body.student) await getAccessibleStudent(req, req.body.student);
  const classReference = req.body.class || req.body.classId;
  if (req.user.role === 'teacher' && !req.body.teacher && !req.body.student && !classReference) {
    throw badRequest('A teacher request must reference a class, teacher or student');
  }

  // The validated payload uses classId for API consistency; the stored model
  // names the same relationship `class`. Normalize here so it is persisted.
  const payload = { ...req.body, class: classReference };
  delete payload.classId;
  const request = await ApprovalRequest.create({
    ...payload,
    dueDate: parseDate(req.body.dueDate),
    requestedBy: req.user._id,
    decisionHistory: [{ action: 'submitted', actor: req.user._id, actorRole: req.user.role, remarks: req.body.remarks }],
  });

  await notifyAdmins({
    type: 'approval_submitted',
    title: 'New approval request',
    message: `${request.title} — ${request.priority}`,
    student: request.student,
    relatedId: request._id,
    relatedModel: 'ApprovalRequest',
    link: `/admin/approvals/${request._id}`,
  });
  await recordAudit({
    req,
    action: 'APPROVAL_REQUESTED',
    resourceType: 'ApprovalRequest',
    resourceId: request._id,
    details: { type: request.type, priority: request.priority },
  });
  return sendSuccess(res, request, 201);
});

function normalizePermission(item) {
  const student = item.student?._id ? item.student : null;
  return {
    _id: item._id,
    source: 'permission',
    sourceId: item._id,
    type: 'permission',
    title: `Permission request — ${fullName(student)}`,
    description: item.reason,
    status: item.status,
    priority: 'normal',
    dueDate: item.expectedReturnTime || null,
    student: student ? { _id: student._id, name: fullName(student), admissionNumber: student.admissionNumber } : null,
    requestedBy: item.requestedBy,
    createdAt: item.createdAt,
    link: `/admin/permissions/${item._id}`,
  };
}

function normalizeCorrection(item) {
  const student = item.student?._id ? item.student : null;
  return {
    _id: item._id,
    source: 'correction',
    sourceId: item._id,
    type: 'sabaq_correction',
    title: `Sabaq report correction — ${fullName(student)}`,
    description: item.correctionNote || `${item.subject} report dated ${new Date(item.date).toISOString().slice(0, 10)}`,
    status: item.status === 'correction_requested' ? 'pending' : item.status,
    priority: 'normal',
    dueDate: null,
    student: student ? { _id: student._id, name: fullName(student), admissionNumber: student.admissionNumber } : null,
    requestedBy: item.teacher,
    createdAt: item.updatedAt || item.createdAt,
    link: `/admin/reports/${item._id}`,
  };
}

function normalizeApproval(item) {
  return {
    _id: item._id,
    source: 'approval',
    sourceId: item._id,
    type: item.type,
    title: item.title,
    description: item.description,
    status: item.status,
    priority: item.priority,
    dueDate: item.dueDate,
    student: item.student
      ? { _id: item.student._id, name: fullName(item.student), admissionNumber: item.student.admissionNumber }
      : null,
    requestedBy: item.requestedBy,
    createdAt: item.createdAt,
    link: `/admin/approvals/${item._id}`,
  };
}

export const listApprovals = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const [approvals, permissions, corrections] = await Promise.all([
    ApprovalRequest.find({})
      .populate('student', 'firstName lastName admissionNumber')
      .populate('requestedBy', 'name role')
      .lean(),
    Permission.find({})
      .populate('student', 'firstName lastName admissionNumber')
      .populate('requestedBy', 'name')
      .lean(),
    StudentDailyReport.find({ status: 'correction_requested' })
      .populate('student', 'firstName lastName admissionNumber')
      .populate('teacher', 'name')
      .lean(),
  ]);

  let items = [
    ...approvals.map(normalizeApproval),
    ...permissions.map(normalizePermission),
    ...corrections.map(normalizeCorrection),
  ];
  if (req.query.status) items = items.filter((item) => item.status === req.query.status);
  if (req.query.type) items = items.filter((item) => item.type === req.query.type);
  if (req.query.priority) items = items.filter((item) => item.priority === req.query.priority);
  if (req.query.search) {
    const needle = String(req.query.search).toLowerCase();
    items = items.filter((item) => `${item.title} ${item.description} ${item.student?.name || ''}`.toLowerCase().includes(needle));
  }
  items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const total = items.length;
  return sendSuccess(res, items.slice(skip, skip + limit), 200, paginationMeta(total, page, limit));
});

export const approvalSummary = asyncHandler(async (req, res) => {
  const [approvals, permissions, corrections] = await Promise.all([
    ApprovalRequest.find({}).select('status type priority').lean(),
    Permission.find({}).select('status').lean(),
    StudentDailyReport.find({ status: 'correction_requested' }).select('status').lean(),
  ]);
  const statuses = {};
  const types = {};
  const priorities = {};
  const bump = (object, key) => { object[key] = (object[key] || 0) + 1; };
  approvals.forEach((item) => { bump(statuses, item.status); bump(types, item.type); bump(priorities, item.priority); });
  permissions.forEach((item) => { bump(statuses, item.status); bump(types, 'permission'); bump(priorities, 'normal'); });
  corrections.forEach(() => { bump(statuses, 'pending'); bump(types, 'sabaq_correction'); bump(priorities, 'normal'); });
  return sendSuccess(res, {
    statuses,
    types,
    priorities,
    pending: (statuses.pending || 0) + (statuses.needs_info || 0),
  });
});

export const getApproval = asyncHandler(async (req, res) => {
  const request = await ApprovalRequest.findById(req.params.id)
    .populate('student', 'firstName lastName admissionNumber')
    .populate('requestedBy', 'name role')
    .lean();
  if (!request) throw notFound('Request not found');
  if (req.user.role !== 'admin' && String(request.requestedBy?._id || request.requestedBy) !== String(req.user._id)) {
    if (request.student) await getAccessibleStudent(req, request.student._id || request.student);
    else throw forbidden('You do not have access to this request');
  }
  return sendSuccess(res, request);
});

export const myApprovals = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = { requestedBy: req.user._id };
  const [items, total] = await Promise.all([
    ApprovalRequest.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ApprovalRequest.countDocuments(filter),
  ]);
  return sendSuccess(res, items, 200, paginationMeta(total, page, limit));
});

export const decideApproval = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const request = await ApprovalRequest.findById(req.params.id);
  if (!request) throw notFound('Request not found');
  if (!['pending', 'needs_info'].includes(request.status)) {
    throw conflict('Only pending requests can be decided');
  }
  request.status = req.body.status;
  request.remarks = req.body.remarks || request.remarks;
  request.resolvedBy = req.user._id;
  request.resolvedAt = new Date();
  request.decisionHistory.push({
    action: req.body.status,
    actor: req.user._id,
    actorRole: req.user.role,
    remarks: req.body.remarks,
    at: new Date(),
  });
  await request.save();
  await notifyRequester(request, req.body.status, req.user._id);
  await recordAudit({
    req,
    action: 'APPROVAL_DECIDED',
    resourceType: 'ApprovalRequest',
    resourceId: request._id,
    details: { status: req.body.status, remarks: req.body.remarks },
  });
  return sendSuccess(res, request);
});

export const decideCorrection = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const report = await StudentDailyReport.findById(req.params.id);
  if (!report) throw notFound('Correction request not found');
  if (report.status !== 'correction_requested') throw conflict('This report has no pending correction request');
  if (!['approved', 'rejected', 'needs_info', 'completed'].includes(req.body.status)) {
    throw badRequest('Invalid decision');
  }

  report.status = req.body.status === 'approved' || req.body.status === 'completed' ? 'reviewed' : 'submitted';
  report.reviewedBy = req.user._id;
  report.reviewedAt = new Date();
  report.correctionNote = req.body.remarks || '';
  await report.save();
  await recordAudit({
    req,
    action: 'CORRECTION_DECIDED',
    resourceType: 'StudentDailyReport',
    resourceId: report._id,
    details: { status: req.body.status, remarks: req.body.remarks },
  });
  if (report.teacher) {
    // StudentDailyReport.teacher is a Teacher profile id, not a User id.
    const teacher = await Teacher.findById(report.teacher).select('user').lean();
    if (teacher?.user) {
      await notifyUsers({
        recipients: [teacher.user],
        role: 'teacher',
        type: 'approval_reviewed',
        title: 'Correction decision',
        message: `The Sabaq correction request was ${req.body.status}.`,
        student: report.student,
        relatedId: report._id,
        relatedModel: 'StudentDailyReport',
        link: '/teacher/reports',
      });
    }
  }
  return sendSuccess(res, report);
});
