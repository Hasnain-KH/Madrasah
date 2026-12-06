import { User } from '../models/User.js';
import { Teacher } from '../models/Teacher.js';
import { Student } from '../models/Student.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { conflict, notFound } from '../utils/apiError.js';
import { getPagination, paginationMeta, sendSuccess } from '../utils/http.js';
import { withResolvedPhoto, withResolvedPhotos } from '../utils/photo.js';
import { recordAudit } from '../services/audit.service.js';
import { notifyUsers } from '../services/notification.service.js';
import { requireAccessibleTeacher, studentScope, teacherProfileForUser } from '../utils/scope.js';

export const createTeacher = asyncHandler(async (req, res) => {
  const { name, email, password, ...profile } = req.body;
  if (await User.exists({ email })) throw conflict('A user with this email already exists');
  if (await Teacher.exists({ employeeId: profile.employeeId })) {
    throw conflict('A teacher with this employee ID already exists');
  }

  let user;
  let teacher;
  try {
    user = await User.create({
      name,
      email,
      password,
      role: 'teacher',
      isActive: profile.isActive,
      mustChangePassword: true,
    });
    teacher = await Teacher.create({
      ...profile,
      name,
      email,
      user: user._id,
      createdBy: req.user._id,
    });
    user.profileRef = teacher._id;
    user.profileModel = 'Teacher';
    await user.save({ validateBeforeSave: false });
    await notifyUsers({
      recipients: [user._id],
      role: 'teacher',
      type: 'system',
      title: 'Your teacher account is ready',
      message: 'An administrator has created your madrasa teacher account.',
      link: '/teacher',
    });
    await recordAudit({ req, action: 'TEACHER_CREATED', resourceType: 'Teacher', resourceId: teacher._id });
    return sendSuccess(res, withResolvedPhoto(teacher), 201);
  } catch (error) {
    // Compensating cleanup keeps provisioning from leaving half-created records.
    if (teacher) await Teacher.deleteOne({ _id: teacher._id });
    if (user) await User.deleteOne({ _id: user._id });
    throw error;
  }
});

export const listTeachers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  let filter = {};
  if (req.user.role === 'teacher') {
    const own = await teacherProfileForUser(req.user._id);
    filter = own ? { _id: own._id } : { _id: { $in: [] } };
  }
  if (req.query.isExaminer !== undefined) filter.isExaminer = req.query.isExaminer === 'true';
  if (req.query.search) {
    filter.$or = [
      { name: { $regex: req.query.search, $options: 'i' } },
      { employeeId: { $regex: req.query.search, $options: 'i' } },
    ];
  }
  if (req.query.subject) filter.subjects = { $in: [new RegExp(req.query.subject, 'i')] };

  const [teachers, total] = await Promise.all([
    Teacher.find(filter).sort({ name: 1 }).skip(skip).limit(limit).lean(),
    Teacher.countDocuments(filter),
  ]);
  return sendSuccess(res, withResolvedPhotos(teachers), 200, paginationMeta(total, page, limit));
});

export const getTeacher = asyncHandler(async (req, res) => {
  const teacher = await requireAccessibleTeacher(req, req.params.id);
  return sendSuccess(res, withResolvedPhoto(teacher));
});

export const updateTeacher = asyncHandler(async (req, res) => {
  const teacher = await Teacher.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  }).lean();
  if (!teacher) throw notFound('Teacher not found');
  if (req.body.name || req.body.email || req.body.isActive !== undefined) {
    await User.findByIdAndUpdate(teacher.user, {
      ...(req.body.name ? { name: req.body.name } : {}),
      ...(req.body.email ? { email: req.body.email } : {}),
      ...(req.body.isActive !== undefined ? { isActive: req.body.isActive } : {}),
    });
  }
  await recordAudit({ req, action: 'TEACHER_UPDATED', resourceType: 'Teacher', resourceId: teacher._id });
  return sendSuccess(res, withResolvedPhoto(teacher));
});

export const deactivateTeacher = asyncHandler(async (req, res) => {
  const teacher = await Teacher.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true }).lean();
  if (!teacher) throw notFound('Teacher not found');
  await User.findByIdAndUpdate(teacher.user, { isActive: false });
  await recordAudit({ req, action: 'TEACHER_DEACTIVATED', resourceType: 'Teacher', resourceId: teacher._id });
  return sendSuccess(res, withResolvedPhoto(teacher));
});

export const teacherStudents = asyncHandler(async (req, res) => {
  const teacher = await requireAccessibleTeacher(req, req.params.id || req.params.teacherId);
  const scope = req.user.role === 'admin' ? { assignedTeacher: teacher._id } : await studentScope(req);
  const students = await Student.find(scope)
    .populate('currentClass', 'name category')
    .sort({ firstName: 1 })
    .lean();
  return sendSuccess(res, withResolvedPhotos(students));
});
