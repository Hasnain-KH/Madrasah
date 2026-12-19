import { Attendance } from '../models/Attendance.js';
import { AttendancePolicy } from '../models/AttendancePolicy.js';
import { Class } from '../models/Class.js';
import { Student } from '../models/Student.js';
import { ParentNotification } from '../models/Notification.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { forbidden } from '../utils/apiError.js';
import { getPagination, paginationMeta, sendSuccess } from '../utils/http.js';
import { accessibleClassIds, getAccessibleStudent, studentScope } from '../utils/scope.js';
import { day } from './attendance.controller.js';
import { notifyParentsOfStudent, notifyAdmins } from '../services/notification.service.js';
import { recordAudit } from '../services/audit.service.js';
import { pdfHeading, pdfTable, streamPdf } from '../services/document.service.js';
import { streamExcel } from '../services/document.service.js';

const isId = (value) => /^[0-9a-fA-F]{24}$/.test(String(value || ''));

function utcDay(value) {
  const source = value ? new Date(value) : new Date();
  if (Number.isNaN(source.getTime())) return day();
  return new Date(Date.UTC(source.getUTCFullYear(), source.getUTCMonth(), source.getUTCDate()));
}

async function policyFor(req) {
  const filter = { scopeKey: 'global' };
  const existing = await AttendancePolicy.findOne(filter).lean();
  if (existing) return existing;
  // Summary, policy and repeated-absence requests may arrive together.
  // Use the unique key and only set defaults and timestamps on insertion.
  const now = new Date();
  return AttendancePolicy.findOneAndUpdate(
    filter,
    { $setOnInsert: { updatedBy: req.user._id, createdAt: now, updatedAt: now } },
    { upsert: true, setDefaultsOnInsert: true, timestamps: false, returnDocument: 'after' },
  ).lean();
}

async function scopedStudents(req, classId) {
  const scope = await studentScope(req);
  const query = classId && isId(classId)
    ? { $and: [scope, { currentClass: classId }] }
    : scope;
  return Student.find(query).select('firstName lastName admissionNumber currentClass assignedTeacher').lean();
}

function requestedClass(req) {
  const value = req.query.classId || req.body?.classId;
  return isId(value) ? String(value) : null;
}

function daysBack(date, count) {
  return new Date(date.getTime() - (count - 1) * 24 * 60 * 60 * 1000);
}

export const getPolicy = asyncHandler(async (req, res) => {
  // Teachers need the threshold to interpret follow-up results, but only admins
  // may change it. The policy contains no student data.
  if (!['admin', 'teacher'].includes(req.user.role)) throw forbidden();
  return sendSuccess(res, await policyFor(req));
});

export const updatePolicy = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  await policyFor(req);
  const policy = await AttendancePolicy.findOneAndUpdate(
    { scopeKey: 'global' },
    { $set: { ...req.body, updatedBy: req.user._id } },
    { returnDocument: 'after', runValidators: true },
  ).lean();
  await recordAudit({
    req,
    action: 'ATTENDANCE_POLICY_UPDATED',
    resourceType: 'AttendancePolicy',
    details: req.body,
  });
  return sendSuccess(res, policy);
});

export const absentToday = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const targetDay = utcDay(req.query.date);
  const students = await scopedStudents(req, requestedClass(req));
  const ids = students.map((item) => item._id);
  const byId = new Map(students.map((item) => [String(item._id), item]));
  const policy = await policyFor(req);

  const [records, recentAbsences] = await Promise.all([
    Attendance.find({ student: { $in: ids }, date: targetDay, status: 'absent' })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Attendance.aggregate([
      {
        $match: {
          student: { $in: ids },
          status: 'absent',
          date: { $gte: daysBack(targetDay, policy.windowDays), $lte: targetDay },
        },
      },
      { $group: { _id: '$student', count: { $sum: 1 } } },
    ]),
  ]);
  const counts = new Map(recentAbsences.map((item) => [String(item._id), item.count]));
  const total = await Attendance.countDocuments({ student: { $in: ids }, date: targetDay, status: 'absent' });
  const data = records.map((record) => {
    const student = byId.get(String(record.student)) || {};
    return {
      _id: record._id,
      date: record.date,
      student: { _id: student._id, name: `${student.firstName || ''} ${student.lastName || ''}`.trim(), admissionNumber: student.admissionNumber },
      className: record.className,
      remarks: record.remarks,
      repeatedAbsences: counts.get(String(record.student)) || 0,
      needsFollowUp: (counts.get(String(record.student)) || 0) >= policy.absenceThreshold,
    };
  });
  return sendSuccess(res, data, 200, paginationMeta(total, page, limit));
});

export const repeatedAbsences = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const students = await scopedStudents(req, requestedClass(req));
  const ids = students.map((item) => item._id);
  const byId = new Map(students.map((item) => [String(item._id), item]));
  const policy = await policyFor(req);
  const targetDay = utcDay(req.query.date);
  const groups = await Attendance.aggregate([
    {
      $match: {
        student: { $in: ids },
        status: 'absent',
        date: { $gte: daysBack(targetDay, policy.windowDays), $lte: targetDay },
      },
    },
    { $group: { _id: '$student', count: { $sum: 1 }, lastDate: { $max: '$date' } } },
    { $match: { count: { $gte: policy.absenceThreshold } } },
    { $sort: { count: -1 } },
    { $skip: skip },
    { $limit: limit },
  ]);
  const allCount = await Attendance.aggregate([
    {
      $match: {
        student: { $in: ids },
        status: 'absent',
        date: { $gte: daysBack(targetDay, policy.windowDays), $lte: targetDay },
      },
    },
    { $group: { _id: '$student', count: { $sum: 1 } } },
    { $match: { count: { $gte: policy.absenceThreshold } } },
    { $count: 'total' },
  ]);
  const data = groups.map((group) => {
    const student = byId.get(String(group._id)) || {};
    return {
      student: { _id: student._id, name: `${student.firstName || ''} ${student.lastName || ''}`.trim(), admissionNumber: student.admissionNumber },
      count: group.count,
      lastDate: group.lastDate,
      threshold: policy.absenceThreshold,
    };
  });
  return sendSuccess(res, data, 200, paginationMeta(allCount[0]?.total || 0, page, limit));
});

export const attendanceSummary = asyncHandler(async (req, res) => {
  const students = await scopedStudents(req, requestedClass(req));
  const ids = students.map((item) => item._id);
  const policy = await policyFor(req);
  const targetDay = utcDay(req.query.date);
  const from = daysBack(targetDay, policy.windowDays);
  const records = await Attendance.find({ student: { $in: ids }, date: { $gte: from, $lte: targetDay } }).lean();

  const calculate = (items) => {
    const considered = items.filter((item) => item.status !== 'leave').length;
    const presentish = items.filter((item) => ['present', 'late', 'half_day'].includes(item.status)).length;
    return {
      total: items.length,
      absent: items.filter((item) => item.status === 'absent').length,
      percentage: considered ? Number(((presentish / considered) * 100).toFixed(2)) : 0,
    };
  };

  const byClass = new Map();
  for (const student of students) {
    const key = String(student.currentClass || 'unassigned');
    if (!byClass.has(key)) byClass.set(key, { classId: student.currentClass, studentIds: [], records: [] });
    byClass.get(key).studentIds.push(student._id);
  }
  const studentClass = new Map(students.map((item) => [String(item._id), String(item.currentClass || 'unassigned')]));
  for (const record of records) {
    const key = studentClass.get(String(record.student));
    if (key && byClass.has(key)) byClass.get(key).records.push(record);
  }
  const classDocs = await Class.find({ _id: { $in: [...byClass.values()].map((item) => item.classId).filter(Boolean) } })
    .select('name teachers')
    .populate('teachers', 'name')
    .lean();
  const classNames = new Map(classDocs.map((item) => [String(item._id), item]));

  const classes = [...byClass.entries()].map(([key, value]) => ({
    classId: value.classId,
    className: key === 'unassigned' ? 'Unassigned' : classNames.get(key)?.name || '—',
    teachers: classNames.get(key)?.teachers || [],
    students: value.studentIds.length,
    ...calculate(value.records),
  }));

  const submission = await attendanceSubmissionStatus(req, targetDay, ids, requestedClass(req));
  const absenceCounts = new Map();
  for (const record of records) {
    if (record.status !== 'absent') continue;
    const key = String(record.student);
    absenceCounts.set(key, (absenceCounts.get(key) || 0) + 1);
  }
  const followUpStudents = [...absenceCounts.values()].filter((count) => count >= policy.absenceThreshold).length;

  return sendSuccess(res, {
    period: { from, to: targetDay, windowDays: policy.windowDays },
    threshold: policy.absenceThreshold,
    overall: calculate(records),
    followUp: { students: followUpStudents, threshold: policy.absenceThreshold },
    classes,
    submission,
  });
});

async function attendanceSubmissionStatus(req, targetDay, studentIds, classId) {
  if (!(await policyFor(req)).trackSubmission) return [];
  const accessible = (await accessibleClassIds(req)).map(String);
  const allowed = classId ? accessible.filter((id) => id === classId) : accessible;
  const classes = await Class.find({ _id: { $in: allowed } })
    .select('name teachers')
    .populate('teachers', 'name')
    .lean();
  const students = await Student.find({ _id: { $in: studentIds } }).select('currentClass').lean();
  const counts = await Attendance.aggregate([
    { $match: { date: targetDay, student: { $in: studentIds } } },
    { $group: { _id: '$classSnapshot', submitted: { $sum: 1 } } },
  ]);
  const countMap = new Map(counts.map((item) => [String(item._id), item.submitted]));
  return classes.map((classDoc) => {
    const expected = students.filter((item) => String(item.currentClass) === String(classDoc._id)).length;
    const submitted = countMap.get(String(classDoc._id)) || 0;
    return {
      classId: classDoc._id,
      className: classDoc.name,
      teachers: classDoc.teachers || [],
      expected,
      submitted,
      isMissing: expected > 0 && submitted === 0,
    };
  });
}

export const notifyAbsences = asyncHandler(async (req, res) => {
  if (!['admin', 'teacher'].includes(req.user.role)) throw forbidden();
  const targetDay = utcDay(req.query.date || req.body.date);
  const students = await scopedStudents(req, requestedClass(req));
  const ids = students.map((item) => item._id);
  const records = await Attendance.find({ student: { $in: ids }, date: targetDay, status: 'absent' }).lean();
  const policy = await policyFor(req);
  if (policy.notifyParents) {
    for (const record of records) {
      const already = await ParentNotification.exists({ type: 'absence_warning', relatedId: record._id });
      if (already) continue;
      await notifyParentsOfStudent(record.student, {
        type: 'absence_warning',
        title: 'Absence follow-up',
        message: `Your child was marked absent on ${targetDay.toISOString().slice(0, 10)}. Please contact the class teacher if this is unexpected.`,
        student: record.student,
        relatedId: record._id,
        relatedModel: 'Attendance',
        link: '/parent/attendance',
      });
    }
  }
  if (policy.notifyAdmins && records.length) {
    await notifyAdmins({
      type: 'attendance_missing',
      title: 'Daily absence list ready',
      message: `${records.length} absent student(s) recorded for ${targetDay.toISOString().slice(0, 10)}.`,
      relatedModel: 'Attendance',
      link: '/admin/attendance',
    });
  }
  await recordAudit({
    req,
    action: 'ABSENCE_FOLLOW_UP_SENT',
    resourceType: 'Attendance',
    details: { date: targetDay, count: records.length },
  });
  return sendSuccess(res, { notified: records.length, date: targetDay });
});

export const exportAbsencesPdf = asyncHandler(async (req, res) => {
  const students = await scopedStudents(req, requestedClass(req));
  const ids = students.map((item) => item._id);
  const targetDay = utcDay(req.query.date);
  const records = await Attendance.find({ student: { $in: ids }, date: targetDay, status: 'absent' })
    .populate('student', 'firstName lastName admissionNumber')
    .sort({ createdAt: -1 })
    .lean();
  streamPdf(res, `absentees-${targetDay.toISOString().slice(0, 10)}.pdf`, (doc) => {
    pdfHeading(doc, 'Daily Absentee List', targetDay.toISOString().slice(0, 10));
    pdfTable(doc, {
      headers: ['Student', 'Admission No', 'Class', 'Remarks'],
      widths: [160, 120, 120, 150],
      rows: records.map((item) => [
        `${item.student?.firstName || ''} ${item.student?.lastName || ''}`.trim(),
        item.student?.admissionNumber || '—',
        item.className || '—',
        item.remarks || '—',
      ]),
    });
  });
  await recordAudit({ req, action: 'ABSENCE_LIST_EXPORTED', resourceType: 'Attendance', details: { date: targetDay } });
});

export const exportAbsencesExcel = asyncHandler(async (req, res) => {
  const students = await scopedStudents(req, requestedClass(req));
  const ids = students.map((item) => item._id);
  const targetDay = utcDay(req.query.date);
  const records = await Attendance.find({ student: { $in: ids }, date: targetDay, status: 'absent' })
    .populate('student', 'firstName lastName admissionNumber')
    .sort({ createdAt: -1 })
    .lean();
  await streamExcel(res, `absentees-${targetDay.toISOString().slice(0, 10)}.xlsx`, async (workbook) => {
    const sheet = workbook.addWorksheet('Absentees');
    sheet.columns = [
      { header: 'Date', key: 'date', width: 14 },
      { header: 'Student', key: 'student', width: 28 },
      { header: 'Admission No', key: 'admission', width: 20 },
      { header: 'Class', key: 'className', width: 22 },
      { header: 'Remarks', key: 'remarks', width: 40 },
    ];
    records.forEach((item) => sheet.addRow({
      date: targetDay.toISOString().slice(0, 10),
      student: `${item.student?.firstName || ''} ${item.student?.lastName || ''}`.trim(),
      admission: item.student?.admissionNumber,
      className: item.className,
      remarks: item.remarks,
    }));
  });
  await recordAudit({ req, action: 'ABSENCE_LIST_EXPORTED_EXCEL', resourceType: 'Attendance', details: { date: targetDay } });
});

// Kept for tests and internal use: verifies row-level access before a follow-up.
export const verifyAbsenceAccess = asyncHandler(async (req, res) => {
  await getAccessibleStudent(req, req.params.id);
  return sendSuccess(res, { allowed: true });
});

export const hasId = isId;
