import { Attendance } from '../models/Attendance.js';
import { Student } from '../models/Student.js';
import { Class } from '../models/Class.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { badRequest, conflict, notFound } from '../utils/apiError.js';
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
  studentScope,
  teacherProfileForUser,
} from '../utils/scope.js';
import { recordAudit } from '../services/audit.service.js';

export function day(dateInput) {
  const source = parseDate(dateInput) || new Date();
  return new Date(Date.UTC(source.getUTCFullYear(), source.getUTCMonth(), source.getUTCDate()));
}

async function snapshotFor(studentId, requestedClass) {
  const student = await Student.findById(studentId).select('currentClass').lean();
  if (!student) throw notFound('Student not found');
  const classId = requestedClass || student.currentClass;
  const classDoc = classId ? await Class.findById(classId).select('name').lean() : null;
  return { classSnapshot: classId || undefined, className: classDoc?.name };
}

async function teacherForRequest(req, fallback) {
  if (req.user.role === 'teacher') {
    const teacher = await teacherProfileForUser(req.user._id);
    return teacher?._id;
  }
  return fallback;
}

export const createAttendance = asyncHandler(async (req, res) => {
  const { student, status, remarks } = req.body;
  await getAccessibleStudent(req, student);
  const date = day(req.body.date);
  if (await Attendance.exists({ student, date })) {
    throw conflict('Attendance for this student and date already exists');
  }
  const snapshot = await snapshotFor(student, req.body.classId);
  const record = await Attendance.create({
    student,
    date,
    status,
    remarks,
    ...snapshot,
    teacher: await teacherForRequest(req, req.body.teacher),
    markedBy: req.user._id,
  });
  await recordAudit({ req, action: 'ATTENDANCE_RECORDED', resourceType: 'Attendance', resourceId: record._id });
  return sendSuccess(res, record, 201);
});

export const bulkAttendance = asyncHandler(async (req, res) => {
  const date = day(req.body.date);
  const teacher = await teacherForRequest(req, req.body.teacher);
  const operations = [];
  for (const entry of req.body.entries) {
    await getAccessibleStudent(req, entry.student);
    const snapshot = await snapshotFor(entry.student, req.body.classId);
    operations.push({
      updateOne: {
        filter: { student: entry.student, date },
        update: {
          $set: {
            status: entry.status,
            remarks: entry.remarks,
            ...snapshot,
            teacher,
            markedBy: req.user._id,
          },
          $setOnInsert: { student: entry.student, date },
        },
        upsert: true,
      },
    });
  }
  const result = await Attendance.bulkWrite(operations, { ordered: false });
  await recordAudit({ req, action: 'ATTENDANCE_BULK', resourceType: 'Attendance', details: { date, count: operations.length } });
  return sendSuccess(res, {
    processed: operations.length,
    inserted: result.upsertedCount,
    modified: result.modifiedCount,
  }, 201);
});

export const listAttendance = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = await scopedStudentFilter(req, req.query.student);
  if (req.query.classId) filter.classSnapshot = req.query.classId;
  if (req.query.teacher) filter.teacher = req.query.teacher;
  if (req.query.status) filter.status = req.query.status;
  const dateFilter = buildDateFilter(req.query);
  if (dateFilter) filter.date = dateFilter;

  const [records, total] = await Promise.all([
    Attendance.find(filter)
      .populate('student', 'firstName lastName admissionNumber')
      .populate('teacher', 'name')
      .sort({ date: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Attendance.countDocuments(filter),
  ]);
  return sendSuccess(res, records, 200, paginationMeta(total, page, limit));
});

export const studentAttendance = asyncHandler(async (req, res) => {
  const student = await getAccessibleStudent(req, req.params.id);
  const dateFilter = buildDateFilter(req.query);
  const filter = { student: student._id };
  if (dateFilter) filter.date = dateFilter;
  const records = await Attendance.find(filter).sort({ date: -1 }).lean();
  const counts = records.reduce(
    (acc, item) => ({ ...acc, [item.status]: (acc[item.status] || 0) + 1 }),
    {},
  );
  const considered = records.filter((item) => item.status !== 'leave').length;
  const presentish = records.filter((item) => ['present', 'late', 'half_day'].includes(item.status)).length;
  return sendSuccess(res, {
    records,
    counts,
    percentage: considered ? Number(((presentish / considered) * 100).toFixed(2)) : 0,
  });
});

export const todayAttendance = asyncHandler(async (req, res) => {
  const scope = await studentScope(req);
  const students = await Student.find(scope).select('_id').lean();
  const records = await Attendance.find({ date: day(), student: { $in: students.map((item) => item._id) } })
    .populate('student', 'firstName lastName admissionNumber')
    .sort({ status: 1 })
    .lean();
  const counts = records.reduce((acc, item) => ({ ...acc, [item.status]: (acc[item.status] || 0) + 1 }), {});
  return sendSuccess(res, { date: day(), counts, records });
});

export const attendanceSummary = asyncHandler(async (req, res) => {
  const scope = await studentScope(req);
  const students = await Student.find(scope).select('_id').lean();
  const dateFilter = buildDateFilter(req.query);
  const filter = { student: { $in: students.map((item) => item._id) } };
  if (dateFilter) filter.date = dateFilter;
  const records = await Attendance.find(filter).lean();
  const byStatus = records.reduce((acc, item) => ({ ...acc, [item.status]: (acc[item.status] || 0) + 1 }), {});
  const total = records.length;
  const present = (byStatus.present || 0) + (byStatus.late || 0) + (byStatus.half_day || 0);
  return sendSuccess(res, {
    total,
    byStatus,
    percentage: total ? Number(((present / total) * 100).toFixed(2)) : 0,
  });
});

export const updateAttendance = asyncHandler(async (req, res) => {
  const record = await Attendance.findById(req.params.id);
  if (!record) throw notFound('Attendance record not found');
  await getAccessibleStudent(req, record.student);

  const allowed = ['status', 'remarks'];
  const updates = {};
  for (const field of allowed) {
    if (Object.prototype.hasOwnProperty.call(req.body, field)) updates[field] = req.body[field];
  }
  if (!Object.keys(updates).length) throw badRequest('No valid fields provided for update');
  if (updates.status && !['present', 'absent', 'late', 'leave', 'half_day'].includes(updates.status)) {
    throw badRequest('Invalid attendance status');
  }

  Object.assign(record, updates);
  await record.save();
  await recordAudit({ req, action: 'ATTENDANCE_UPDATED', resourceType: 'Attendance', resourceId: record._id });
  return sendSuccess(res, record);
});
