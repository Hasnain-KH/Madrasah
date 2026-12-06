import { Student } from '../models/Student.js';
import { Class } from '../models/Class.js';
import { Attendance } from '../models/Attendance.js';
import { StudentDailyReport } from '../models/StudentDailyReport.js';
import { Permission } from '../models/Permission.js';
import { ParaCompletion } from '../models/ParaCompletion.js';
import { ParaTest } from '../models/ParaTest.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { conflict, notFound } from '../utils/apiError.js';
import { getPagination, paginationMeta, sendSuccess } from '../utils/http.js';
import { withResolvedPhoto, withResolvedPhotos } from '../utils/photo.js';
import { recordAudit } from '../services/audit.service.js';
import { getAccessibleStudent, studentScope } from '../utils/scope.js';

export const listStudents = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const scope = await studentScope(req);
  const filter = { ...scope };

  const searchOr = req.query.search
    ? (() => {
        const search = req.query.search.trim();
        return [
          { firstName: { $regex: search, $options: 'i' } },
          { lastName: { $regex: search, $options: 'i' } },
          { fatherName: { $regex: search, $options: 'i' } },
          { admissionNumber: { $regex: search, $options: 'i' } },
        ];
      })()
    : null;

  if (req.query.admissionNumber) filter.admissionNumber = req.query.admissionNumber;
  if (req.query.classId) filter.currentClass = req.query.classId;
  if (req.query.teacherId) filter.assignedTeacher = req.query.teacherId;
  if (req.query.enrollmentStatus) filter.enrollmentStatus = req.query.enrollmentStatus;
  if (req.query.isActive !== undefined) filter.isActive = req.query.isActive === 'true';

  if (searchOr) {
    if (scope.$or) {
      filter.$and = [...(scope.$and || []), { $or: scope.$or }, { $or: searchOr }];
      delete filter.$or;
    } else {
      filter.$or = searchOr;
    }
  }

  const [students, total] = await Promise.all([
    Student.find(filter)
      .populate('assignedTeacher', 'name employeeId')
      .populate('currentClass', 'name category academicYear')
      .sort({ admissionNumber: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Student.countDocuments(filter),
  ]);
  return sendSuccess(res, withResolvedPhotos(students), 200, paginationMeta(total, page, limit));
});

export const createStudent = asyncHandler(async (req, res) => {
  if (await Student.exists({ admissionNumber: req.body.admissionNumber })) {
    throw conflict('A student with this admission number already exists');
  }
  const student = await Student.create({ ...req.body, createdBy: req.user._id });
  await recordAudit({ req, action: 'STUDENT_CREATED', resourceType: 'Student', resourceId: student._id });
  return sendSuccess(res, withResolvedPhoto(student), 201);
});

export const getStudent = asyncHandler(async (req, res) => {
  const student = await getAccessibleStudent(req, req.params.id, {
    populate: [
      { path: 'assignedTeacher', select: 'name employeeId phone' },
      { path: 'currentClass', select: 'name category academicYear description' },
    ],
  });
  return sendSuccess(res, withResolvedPhoto(student));
});

export const updateStudent = asyncHandler(async (req, res) => {
  const existing = await Student.findById(req.params.id);
  if (!existing) throw notFound('Student not found');
  if (req.body.admissionNumber && req.body.admissionNumber !== existing.admissionNumber) {
    if (await Student.exists({ admissionNumber: req.body.admissionNumber })) {
      throw conflict('A student with this admission number already exists');
    }
  }
  const student = await Student.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  }).lean();
  await recordAudit({ req, action: 'STUDENT_UPDATED', resourceType: 'Student', resourceId: student._id });
  return sendSuccess(res, withResolvedPhoto(student));
});

export const deactivateStudent = asyncHandler(async (req, res) => {
  const student = await Student.findByIdAndUpdate(
    req.params.id,
    { isActive: false, enrollmentStatus: 'inactive' },
    { new: true },
  ).lean();
  if (!student) throw notFound('Student not found');
  await recordAudit({ req, action: 'STUDENT_DEACTIVATED', resourceType: 'Student', resourceId: student._id });
  return sendSuccess(res, withResolvedPhoto(student));
});

// Transfers change currentClass only; all historical records keep their own snapshots.
export const transferStudent = asyncHandler(async (req, res) => {
  const { classId, assignedTeacher, note } = req.body;
  const targetClass = await Class.findById(classId);
  if (!targetClass) throw notFound('Target class not found');
  const update = { currentClass: classId, enrollmentStatus: 'active' };
  if (assignedTeacher) update.assignedTeacher = assignedTeacher;
  const student = await Student.findByIdAndUpdate(req.params.id, update, { new: true }).lean();
  if (!student) throw notFound('Student not found');
  await recordAudit({
    req,
    action: 'STUDENT_TRANSFERRED',
    resourceType: 'Student',
    resourceId: student._id,
    details: { classId, assignedTeacher, note },
  });
  return sendSuccess(res, withResolvedPhoto(student));
});

export const studentHistory = asyncHandler(async (req, res) => {
  const student = await getAccessibleStudent(req, req.params.id);
  const studentId = student._id;
  const [attendance, reports, permissions, paras, tests] = await Promise.all([
    Attendance.find({ student: studentId }).sort({ date: -1 }).limit(500).lean(),
    StudentDailyReport.find({ student: studentId }).sort({ date: -1 }).limit(500).lean(),
    Permission.find({ student: studentId }).sort({ createdAt: -1 }).lean(),
    ParaCompletion.find({ student: studentId }).sort({ paraNumber: 1 }).lean(),
    ParaTest.find({ student: studentId }).sort({ examDate: -1 }).lean(),
  ]);
  return sendSuccess(res, {
    student: withResolvedPhoto(student),
    attendance,
    reports,
    permissions,
    paras,
    tests,
  });
});
