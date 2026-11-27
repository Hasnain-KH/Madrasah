import { Permission } from '../models/Permission.js';
import { Student } from '../models/Student.js';
import { Class } from '../models/Class.js';
import { Teacher } from '../models/Teacher.js';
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
import { notifyAdmins, notifyParentsOfStudent, notifyUsers } from '../services/notification.service.js';

export const createPermission = asyncHandler(async (req, res) => {
  const student = await getAccessibleStudent(req, req.body.student);
  let requestedBy;
  if (req.user.role === 'admin') {
    if (!req.body.requestedBy) {
      throw badRequest('requestedBy is required when an administrator creates a permission request');
    }
    const teacher = await Teacher.findById(req.body.requestedBy).select('_id isActive').lean();
    if (!teacher || !teacher.isActive) {
      throw badRequest('requestedBy must be an active teacher');
    }
    requestedBy = teacher._id;
  } else {
    const teacher = await teacherProfileForUser(req.user._id);
    if (!teacher) throw forbidden('Teacher profile not found');
    requestedBy = teacher._id;
  }
  const classId = student.currentClass;
  const classDoc = classId ? await Class.findById(classId).select('name').lean() : null;
  const record = await Permission.create({
    ...req.body,
    dateTime: parseDate(req.body.dateTime) || new Date(),
    expectedReturnTime: parseDate(req.body.expectedReturnTime),
    requestedBy,
    classSnapshot: classId,
    className: classDoc?.name,
  });
  await notifyAdmins({
    type: 'permission_requested',
    title: 'New permission request',
    message: `${student.firstName} ${student.lastName}: ${record.reason}`,
    student: student._id,
    relatedId: record._id,
    relatedModel: 'Permission',
    link: `/admin/permissions/${record._id}`,
  });
  await recordAudit({ req, action: 'PERMISSION_REQUESTED', resourceType: 'Permission', resourceId: record._id });
  return sendSuccess(res, record, 201);
});

export const listPermissions = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = await scopedStudentFilter(req, req.query.student);
  if (req.query.status) filter.status = req.query.status;
  if (req.query.requestedBy) filter.requestedBy = req.query.requestedBy;
  const dateFilter = buildDateFilter(req.query);
  if (dateFilter) filter.dateTime = dateFilter;

  const [records, total] = await Promise.all([
    Permission.find(filter)
      .populate('student', 'firstName lastName admissionNumber')
      .populate('requestedBy', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Permission.countDocuments(filter),
  ]);
  return sendSuccess(res, records, 200, paginationMeta(total, page, limit));
});

export const getPermission = asyncHandler(async (req, res) => {
  const record = await Permission.findById(req.params.id)
    .populate('student', 'firstName lastName admissionNumber')
    .populate('requestedBy', 'name')
    .lean();
  if (!record) throw notFound('Permission record not found');
  await getAccessibleStudent(req, record.student._id);
  return sendSuccess(res, record);
});

export const studentPermissions = asyncHandler(async (req, res) => {
  const student = await getAccessibleStudent(req, req.params.id);
  const records = await Permission.find({ student: student._id }).sort({ createdAt: -1 }).lean();
  return sendSuccess(res, records);
});

export const decidePermission = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const existing = await Permission.findById(req.params.id).select('status').lean();
  if (!existing) throw notFound('Permission record not found');
  if (existing.status !== 'pending') throw conflict('Only pending permission requests can be decided');
  const record = await Permission.findOneAndUpdate(
    { _id: req.params.id, status: 'pending' },
    {
      status: req.body.status,
      adminRemarks: req.body.adminRemarks,
      reviewedBy: req.user._id,
      reviewedAt: new Date(),
    },
    { new: true },
  );
  if (!record) throw conflict('Permission request was already decided');

  const student = await Student.findById(record.student).select('firstName lastName').lean();
  const name = student ? `${student.firstName} ${student.lastName}` : 'A student';
  const message = `Permission request for ${name} was ${record.status}.`;
  await notifyParentsOfStudent(record.student, {
    type: 'permission_decided',
    title: 'Permission update',
    message,
    student: record.student,
    relatedId: record._id,
    relatedModel: 'Permission',
    link: `/parent/permissions/${record._id}`,
  });
  if (record.requestedBy) {
    const teacher = await Teacher.findById(record.requestedBy).select('user').lean();
    if (teacher?.user) {
      await notifyUsers({
        recipients: [teacher.user],
        role: 'teacher',
        type: 'permission_decided',
        title: 'Permission decision',
        message,
        student: record.student,
        relatedId: record._id,
        relatedModel: 'Permission',
        link: `/teacher/permissions/${record._id}`,
      });
    }
  }
  await recordAudit({ req, action: 'PERMISSION_DECIDED', resourceType: 'Permission', resourceId: record._id, details: { status: record.status } });
  return sendSuccess(res, record);
});
