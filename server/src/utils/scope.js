import mongoose from 'mongoose';
import { Teacher } from '../models/Teacher.js';
import { Class } from '../models/Class.js';
import { Parent } from '../models/Parent.js';
import { StudentGuardian } from '../models/StudentGuardian.js';
import { Student } from '../models/Student.js';
import { badRequest, forbidden, notFound } from './apiError.js';

// Returns the Mongo filter restricting students to what the current user may access.
export async function studentScope(req) {
  const user = req.user;
  if (user.role === 'admin') return {};

  if (user.role === 'teacher') {
    const teacher = await Teacher.findOne({ user: user._id, isActive: true }).select('_id').lean();
    if (!teacher) return { _id: { $in: [] } };
    const classes = await Class.find({ teachers: teacher._id, isActive: true }).select('_id').lean();
    return {
      $or: [
        { assignedTeacher: teacher._id },
        { currentClass: { $in: classes.map((item) => item._id) } },
      ],
    };
  }

  if (user.role === 'parent') {
    const parent = await Parent.findOne({ user: user._id, isActive: true }).select('_id').lean();
    if (!parent) return { _id: { $in: [] } };
    const links = await StudentGuardian.find({ parent: parent._id, isActive: true }).select('student').lean();
    return { _id: { $in: links.map((item) => item.student) } };
  }

  return { _id: { $in: [] } };
}

export async function teacherProfileForUser(userId) {
  return Teacher.findOne({ user: userId }).lean();
}

export async function parentProfileForUser(userId) {
  return Parent.findOne({ user: userId }).lean();
}

// Loads a student and enforces row-level access. Used on every /:id style route.
export async function getAccessibleStudent(req, studentId, options = {}) {
  const scope = await studentScope(req);
  // $and prevents the scope's _id filter (e.g. parent's linked students) from
  // overwriting the requested student id — a critical row-level security guard.
  const query = { $and: [{ _id: studentId }, scope] };
  let queryBuilder = Student.findOne(query);
  if (options.select) queryBuilder = queryBuilder.select(options.select);
  if (options.populate) {
    for (const item of options.populate) queryBuilder = queryBuilder.populate(item);
  }
  const student = await queryBuilder.lean();
  if (!student) {
    // Distinguish "does not exist" from "exists but not yours" without leaking existence to parents/teachers.
    const exists = await Student.exists({ _id: studentId });
    if (!exists) throw notFound('Student not found');
    throw forbidden('You do not have access to this student');
  }
  return student;
}

export async function accessibleStudentIds(req) {
  const scope = await studentScope(req);
  const students = await Student.find(scope).select('_id').lean();
  return students.map((item) => item._id);
}

// List endpoints must never allow ?student= to replace the caller's scope.
// An out-of-scope id returns an empty result set rather than leaking existence.
export async function scopedStudentFilter(req, requestedStudent) {
  const ids = (await accessibleStudentIds(req)).map(String);
  if (requestedStudent === undefined || requestedStudent === null || requestedStudent === '') {
    return { student: { $in: ids } };
  }
  if (
    Array.isArray(requestedStudent) ||
    typeof requestedStudent !== 'string' ||
    !mongoose.isValidObjectId(requestedStudent) ||
    !ids.includes(String(requestedStudent))
  ) {
    return { student: { $in: [] } };
  }
  return { student: requestedStudent };
}

export async function accessibleClassIds(req) {
  if (req.user?.role === 'admin') {
    const classes = await Class.find({}).select('_id').lean();
    return classes.map((item) => item._id);
  }
  if (req.user?.role === 'teacher') {
    const teacher = await teacherProfileForUser(req.user._id);
    if (!teacher) return [];
    const classes = await Class.find({ teachers: teacher._id }).select('_id').lean();
    return classes.map((item) => item._id);
  }
  return [];
}

export async function requireAccessibleClass(req, classId) {
  if (!mongoose.isValidObjectId(classId)) throw badRequest('Invalid class identifier');
  const ids = (await accessibleClassIds(req)).map(String);
  if (!ids.includes(String(classId))) throw forbidden('You do not have access to this class');
  const classDoc = await Class.findById(classId).lean();
  if (!classDoc) throw notFound('Class not found');
  return classDoc;
}

// Teachers may only inspect their own teacher profile/student roster.
export async function requireAccessibleTeacher(req, teacherId) {
  if (!mongoose.isValidObjectId(teacherId)) throw badRequest('Invalid teacher identifier');
  if (req.user?.role === 'admin') {
    const teacher = await Teacher.findById(teacherId).lean();
    if (!teacher) throw notFound('Teacher not found');
    return teacher;
  }
  if (req.user?.role !== 'teacher') throw forbidden();
  const own = await teacherProfileForUser(req.user._id);
  if (!own || String(own._id) !== String(teacherId)) throw forbidden('You do not have access to this teacher');
  return own;
}
