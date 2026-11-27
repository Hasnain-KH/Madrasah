import { Class } from '../models/Class.js';
import { Student } from '../models/Student.js';
import { Teacher } from '../models/Teacher.js';
import { TimetableEntry } from '../models/TimetableEntry.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/apiError.js';
import { getPagination, paginationMeta, sendSuccess } from '../utils/http.js';
import { toMinutes, findTimetableConflicts } from '../services/timetable.service.js';
import { accessibleStudentIdsForUser, requireTeacherAssignedToClass } from '../services/advancedAccess.js';
import { notifyUsers } from '../services/notification.service.js';
import { recordAudit } from '../services/audit.service.js';
import { pdfHeading, pdfTable, streamPdf } from '../services/document.service.js';

const isId = (value) => /^[0-9a-fA-F]{24}$/.test(String(value || ''));

async function timetableFilter(req) {
  const base = { isActive: true };
  const and = [];

  if (req.user.role === 'teacher') {
    const teacher = await Teacher.findOne({ user: req.user._id, isActive: true }).select('_id').lean();
    if (!teacher) return { filter: { _id: { $in: [] } } };
    base.teacher = teacher._id;
  } else if (req.user.role === 'parent') {
    const studentIds = await accessibleStudentIdsForUser(req);
    const classes = await Student.find({ _id: { $in: studentIds } }).select('currentClass').lean();
    const classIds = classes.map((item) => item.currentClass).filter(Boolean);
    base.class = { $in: classIds };
  }

  if (req.query.classId && isId(req.query.classId)) and.push({ class: req.query.classId });
  if (req.query.teacherId && isId(req.query.teacherId)) and.push({ teacher: req.query.teacherId });
  if (req.query.dayOfWeek !== undefined) {
    const day = Number(req.query.dayOfWeek);
    if (Number.isInteger(day) && day >= 0 && day <= 6) and.push({ dayOfWeek: day });
  }
  if (req.query.academicYear) and.push({ academicYear: String(req.query.academicYear).slice(0, 20) });

  return { filter: and.length ? { $and: [base, ...and] } : base };
}

async function assertValidClassTeacher(classId, teacherId) {
  const classDoc = await Class.findOne({ _id: classId, isActive: true }).lean();
  if (!classDoc) throw notFound('Class not found');
  const teacher = await Teacher.findOne({ _id: teacherId, isActive: true }).select('user name').lean();
  if (!teacher) throw notFound('Teacher not found');
  await requireTeacherAssignedToClass(teacherId, classId);
  return { classDoc, teacher };
}

async function warnTeacher(teacher, title, message, relatedId) {
  if (!teacher?.user) return;
  await notifyUsers({
    recipients: [teacher.user],
    role: 'teacher',
    type: 'calendar_event',
    title,
    message,
    relatedId,
    relatedModel: 'TimetableEntry',
    link: '/teacher/timetable',
  });
}

export const listTimetable = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const { filter } = await timetableFilter(req);
  const [entries, total] = await Promise.all([
    TimetableEntry.find(filter)
      .populate('class', 'name category academicYear')
      .populate('teacher', 'name employeeId')
      .sort({ dayOfWeek: 1, startTime: 1, period: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    TimetableEntry.countDocuments(filter),
  ]);
  return sendSuccess(res, entries, 200, paginationMeta(total, page, limit));
});

export const upcomingTimetable = asyncHandler(async (req, res) => {
  const { filter } = await timetableFilter(req);
  const entries = await TimetableEntry.find(filter)
    .populate('class', 'name category')
    .populate('teacher', 'name')
    .sort({ dayOfWeek: 1, startTime: 1 })
    .limit(20)
    .lean();
  const today = new Date().getUTCDay();
  const ordered = entries
    .map((entry) => ({ ...entry, daysAway: (entry.dayOfWeek - today + 7) % 7 }))
    .sort((a, b) => a.daysAway - b.daysAway || a.startTime.localeCompare(b.startTime));
  return sendSuccess(res, ordered);
});

export const createTimetable = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const { class: classId, teacher: teacherId } = req.body;
  const { teacher } = await assertValidClassTeacher(classId, teacherId);
  const conflicts = await findTimetableConflicts({ ...req.body });
  if (conflicts.length) {
    throw conflict('Timetable conflicts detected', conflicts);
  }

  const entry = await TimetableEntry.create({ ...req.body, createdBy: req.user._id });
  await warnTeacher(teacher, 'Timetable updated', `A new period was scheduled: ${req.body.subject}.`, entry._id);
  await recordAudit({
    req,
    action: 'TIMETABLE_CREATED',
    resourceType: 'TimetableEntry',
    resourceId: entry._id,
    details: { class: classId, teacher: teacherId, dayOfWeek: req.body.dayOfWeek, period: req.body.period },
  });
  return sendSuccess(res, entry, 201);
});

export const updateTimetable = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const entry = await TimetableEntry.findById(req.params.id);
  if (!entry || !entry.isActive) throw notFound('Timetable entry not found');
  const candidate = {
    class: req.body.class || entry.class,
    teacher: req.body.teacher || entry.teacher,
    subject: req.body.subject || entry.subject,
    dayOfWeek: req.body.dayOfWeek ?? entry.dayOfWeek,
    period: req.body.period ?? entry.period,
    startTime: req.body.startTime || entry.startTime,
    endTime: req.body.endTime || entry.endTime,
    academicYear: req.body.academicYear === undefined ? entry.academicYear : req.body.academicYear,
  };
  if (toMinutes(candidate.startTime) >= toMinutes(candidate.endTime)) {
    throw badRequest('End time must be after start time');
  }
  const { teacher } = await assertValidClassTeacher(candidate.class, candidate.teacher);
  const conflicts = await findTimetableConflicts({ ...candidate, excludeId: entry._id });
  if (conflicts.length) throw conflict('Timetable conflicts detected', conflicts);

  Object.assign(entry, req.body);
  await entry.save();
  await warnTeacher(teacher, 'Timetable rescheduled', `Your ${candidate.subject} period changed.`, entry._id);
  await recordAudit({
    req,
    action: 'TIMETABLE_UPDATED',
    resourceType: 'TimetableEntry',
    resourceId: entry._id,
    details: req.body,
  });
  return sendSuccess(res, entry);
});

export const deleteTimetable = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const entry = await TimetableEntry.findById(req.params.id);
  if (!entry || !entry.isActive) throw notFound('Timetable entry not found');
  entry.isActive = false;
  await entry.save();
  await recordAudit({
    req,
    action: 'TIMETABLE_REMOVED',
    resourceType: 'TimetableEntry',
    resourceId: entry._id,
    details: { class: entry.class, teacher: entry.teacher },
  });
  return sendSuccess(res, { _id: entry._id, isActive: false });
});

export const exportTimetablePdf = asyncHandler(async (req, res) => {
  const { filter } = await timetableFilter(req);
  const entries = await TimetableEntry.find(filter)
    .populate('class', 'name')
    .populate('teacher', 'name')
    .sort({ dayOfWeek: 1, startTime: 1 })
    .limit(500)
    .lean();
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  streamPdf(res, 'timetable.pdf', (doc) => {
    pdfHeading(doc, 'Weekly Timetable', `Generated ${new Date().toISOString().slice(0, 10)}`);
    pdfTable(doc, {
      headers: ['Day', 'Period', 'Time', 'Class', 'Teacher', 'Subject'],
      widths: [80, 50, 95, 100, 100, 125],
      rows: entries.map((entry) => [
        dayNames[entry.dayOfWeek],
        entry.period,
        `${entry.startTime}–${entry.endTime}`,
        entry.class?.name || '—',
        entry.teacher?.name || '—',
        entry.subject,
      ]),
    });
  });
  await recordAudit({ req, action: 'TIMETABLE_EXPORTED', resourceType: 'TimetableEntry' });
});
