import { Class } from '../models/Class.js';
import { Teacher } from '../models/Teacher.js';
import { Student } from '../models/Student.js';
import { Attendance } from '../models/Attendance.js';
import { StudentDailyReport } from '../models/StudentDailyReport.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { conflict, notFound, badRequest } from '../utils/apiError.js';
import { getPagination, paginationMeta, sendSuccess, buildDateFilter } from '../utils/http.js';
import { recordAudit } from '../services/audit.service.js';
import { accessibleClassIds, requireAccessibleClass } from '../utils/scope.js';

export const listClasses = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = req.user.role === 'admin'
    ? {}
    : { _id: { $in: await accessibleClassIds(req) } };
  if (req.query.isActive !== undefined) filter.isActive = req.query.isActive === 'true';
  if (req.query.category) filter.category = { $regex: req.query.category, $options: 'i' };
  if (req.query.academicYear) filter.academicYear = req.query.academicYear;
  if (req.query.search) filter.name = { $regex: req.query.search, $options: 'i' };

  const [classes, total] = await Promise.all([
    Class.find(filter)
      .populate('teachers', 'name employeeId')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Class.countDocuments(filter),
  ]);
  const withCounts = await Promise.all(
    classes.map(async (item) => ({
      ...item,
      studentCount: await Student.countDocuments({ currentClass: item._id, isActive: true }),
    })),
  );
  return sendSuccess(res, withCounts, 200, paginationMeta(total, page, limit));
});

export const getClass = asyncHandler(async (req, res) => {
  await requireAccessibleClass(req, req.params.id);
  const item = await Class.findById(req.params.id).populate('teachers', 'name employeeId').lean();
  if (!item) throw notFound('Class not found');
  const students = await Student.find({ currentClass: item._id, isActive: true })
    .select('firstName lastName admissionNumber enrollmentStatus')
    .sort({ admissionNumber: 1 })
    .lean();
  return sendSuccess(res, { ...item, students });
});

export const createClass = asyncHandler(async (req, res) => {
  const duplicate = await Class.exists({
    name: req.body.name,
    academicYear: req.body.academicYear,
    isActive: true,
  });
  if (duplicate) throw conflict('A class with this name already exists for the academic year');
  const item = await Class.create({ ...req.body, createdBy: req.user._id });
  await recordAudit({ req, action: 'CLASS_CREATED', resourceType: 'Class', resourceId: item._id });
  return sendSuccess(res, item, 201);
});

export const updateClass = asyncHandler(async (req, res) => {
  const item = await Class.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  }).lean();
  if (!item) throw notFound('Class not found');
  await recordAudit({ req, action: 'CLASS_UPDATED', resourceType: 'Class', resourceId: item._id });
  return sendSuccess(res, item);
});

export const deactivateClass = asyncHandler(async (req, res) => {
  const item = await Class.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true }).lean();
  if (!item) throw notFound('Class not found');
  await recordAudit({ req, action: 'CLASS_DEACTIVATED', resourceType: 'Class', resourceId: item._id });
  return sendSuccess(res, item);
});

export const addTeachers = asyncHandler(async (req, res) => {
  const teacherIds = req.body.teachers || [];
  if (!teacherIds.length) throw badRequest('At least one teacher is required');
  const found = await Teacher.countDocuments({ _id: { $in: teacherIds } });
  if (found !== new Set(teacherIds.map(String)).size) throw badRequest('One or more teachers are invalid');
  const item = await Class.findByIdAndUpdate(
    req.params.id,
    { $addToSet: { teachers: { $each: teacherIds } } },
    { new: true },
  ).populate('teachers', 'name employeeId');
  if (!item) throw notFound('Class not found');
  await recordAudit({ req, action: 'CLASS_TEACHERS_ADDED', resourceType: 'Class', resourceId: item._id, details: { teacherIds } });
  return sendSuccess(res, item);
});

export const removeTeacher = asyncHandler(async (req, res) => {
  const item = await Class.findByIdAndUpdate(
    req.params.id,
    { $pull: { teachers: req.params.teacherId } },
    { new: true },
  ).populate('teachers', 'name employeeId');
  if (!item) throw notFound('Class not found');
  await recordAudit({ req, action: 'CLASS_TEACHER_REMOVED', resourceType: 'Class', resourceId: item._id, details: { teacherId: req.params.teacherId } });
  return sendSuccess(res, item);
});

export const enrollStudents = asyncHandler(async (req, res) => {
  const studentIds = req.body.students || [];
  if (!studentIds.length) throw badRequest('At least one student is required');
  const classDoc = await Class.findById(req.params.id);
  if (!classDoc) throw notFound('Class not found');
  const found = await Student.countDocuments({ _id: { $in: studentIds } });
  if (found !== new Set(studentIds.map(String)).size) throw badRequest('One or more students are invalid');
  const update = { currentClass: classDoc._id, isActive: true, enrollmentStatus: 'active' };
  if (req.body.assignedTeacher) update.assignedTeacher = req.body.assignedTeacher;
  await Student.updateMany({ _id: { $in: studentIds } }, { $set: update });
  await recordAudit({
    req,
    action: 'CLASS_STUDENTS_ENROLLED',
    resourceType: 'Class',
    resourceId: classDoc._id,
    details: { studentIds },
  });
  return sendSuccess(res, { enrolled: studentIds.length });
});

export const classStudents = asyncHandler(async (req, res) => {
  await requireAccessibleClass(req, req.params.id);
  const { page, limit, skip } = getPagination(req.query);
  const filter = { currentClass: req.params.id };
  if (req.query.isActive !== undefined) filter.isActive = req.query.isActive === 'true';
  const [students, total] = await Promise.all([
    Student.find(filter)
      .populate('assignedTeacher', 'name')
      .sort({ admissionNumber: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Student.countDocuments(filter),
  ]);
  return sendSuccess(res, students, 200, paginationMeta(total, page, limit));
});

export const classAttendance = asyncHandler(async (req, res) => {
  await requireAccessibleClass(req, req.params.id);
  const dateFilter = buildDateFilter(req.query);
  const filter = { classSnapshot: req.params.id };
  if (dateFilter) filter.date = dateFilter;
  const records = await Attendance.find(filter).sort({ date: -1 }).limit(2000).lean();
  return sendSuccess(res, records);
});

export const classProgress = asyncHandler(async (req, res) => {
  const classDoc = await requireAccessibleClass(req, req.params.id);
  const dateFilter = buildDateFilter(req.query);
  const studentIds = await Student.find({ currentClass: classDoc._id }).select('_id').lean();
  const reportFilter = { student: { $in: studentIds.map((item) => item._id) } };
  if (dateFilter) reportFilter.date = dateFilter;
  const [reports, attendance] = await Promise.all([
    StudentDailyReport.find(reportFilter).lean(),
    Attendance.find({ ...reportFilter }).lean(),
  ]);
  const avgRating = reports.length
    ? reports.reduce((sum, item) => sum + (item.performanceRating || 0), 0) / reports.length
    : 0;
  const present = attendance.filter((item) => ['present', 'late', 'half_day'].includes(item.status)).length;
  return sendSuccess(res, {
    class: classDoc,
    studentCount: studentIds.length,
    reportCount: reports.length,
    averagePerformance: Number(avgRating.toFixed(2)),
    attendanceRecords: attendance.length,
    attendancePercentage: attendance.length ? Number(((present / attendance.length) * 100).toFixed(2)) : 0,
  });
});
