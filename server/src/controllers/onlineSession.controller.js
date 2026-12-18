import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { Class } from '../models/Class.js';
import { OnlineSession } from '../models/OnlineSession.js';
import { OnlineSessionAttendance } from '../models/OnlineSessionAttendance.js';
import { Student } from '../models/Student.js';
import { Teacher } from '../models/Teacher.js';
import { env } from '../config/env.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { badRequest, conflict, forbidden, notFound, unavailable } from '../utils/apiError.js';
import { getPagination, paginationMeta, sendSuccess } from '../utils/http.js';
import {
  jitsiStatus,
  createJitsiToken,
  buildJaasRoomName,
  generateRoomName,
} from '../services/online.service.js';
import {
  accessibleStudentIdsForUser,
  getAccessibleOnlineSession,
  requireTeacherAssignedToClass,
  teacherForUser,
} from '../services/advancedAccess.js';
import { notifyParentsOfStudent, notifyUsers } from '../services/notification.service.js';
import { recordAudit } from '../services/audit.service.js';
import { pdfHeading, pdfTable, streamPdf } from '../services/document.service.js';

const isId = (value) => /^[0-9a-fA-F]{24}$/.test(String(value || ''));

function sessionWithoutRoomName(session) {
  if (!session) return session;
  const output = typeof session.toObject === 'function' ? session.toObject() : { ...session };
  delete output.roomName;
  return output;
}

function queryDate(value, endOfDay = false) {
  if (!value) return null;
  const raw = String(value);
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(raw)
    ? `${raw}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`
    : raw;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

async function classRoster(classId) {
  return (
    await Student.find({ currentClass: classId, isActive: true })
      .select('firstName lastName admissionNumber')
      .sort({ admissionNumber: 1 })
      .lean()
  ).map((item) => item._id);
}

async function resolveParticipants(req, classId, requested = []) {
  const roster = (await classRoster(classId)).map(String);
  const desired = requested.length ? requested.map(String) : roster;
  const invalid = desired.filter((id) => !roster.includes(id));
  if (invalid.length) {
    throw badRequest('Participants must be active students of the selected class');
  }
  return [...new Set(desired)];
}

async function managerTeacher(req, session) {
  if (!['admin', 'teacher'].includes(req.user.role)) throw forbidden();
  if (req.user.role === 'admin') {
    const teacher = await Teacher.findById(session.teacher).select('user name').lean();
    return teacher;
  }
  const teacher = await teacherForUser(req.user._id);
  if (String(teacher._id) !== String(session.teacher)) throw forbidden('You do not manage this session');
  return teacher;
}

async function notifySessionParticipants(session, type, title, message) {
  for (const studentId of session.participants || []) {
    await notifyParentsOfStudent(studentId, {
      type,
      title,
      message,
      student: studentId,
      relatedId: session._id,
      relatedModel: 'OnlineSession',
      link: '/parent/online-classes',
    });
  }
}

async function sessionListFilter(req) {
  const filter = {};
  if (req.query.status) filter.status = String(req.query.status).slice(0, 20);
  if (req.query.classId && isId(req.query.classId)) filter.class = req.query.classId;
  const from = queryDate(req.query.from);
  const to = queryDate(req.query.to, true);
  if (from || to) {
    filter.startsAt = {};
    if (from) filter.startsAt.$gte = from;
    if (to) filter.startsAt.$lte = to;
  }

  if (req.user.role === 'teacher') {
    const teacher = await teacherForUser(req.user._id);
    filter.teacher = teacher._id;
  } else if (req.user.role === 'parent') {
    const studentIds = await accessibleStudentIdsForUser(req);
    filter.$or = [
      { participants: { $in: studentIds } },
      { class: { $in: (await Student.find({ _id: { $in: studentIds } }).select('currentClass').lean()).map((item) => item.currentClass).filter(Boolean) } },
    ];
  }
  return filter;
}

export const providerStatus = asyncHandler(async (_req, res) => {
  return sendSuccess(res, jitsiStatus());
});

export const listSessions = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = await sessionListFilter(req);
  const [items, total] = await Promise.all([
    OnlineSession.find(filter)
      .select(req.user.role === 'parent' ? '-roomName -participants -history' : '-roomName')
      .populate('class', 'name category')
      .populate('teacher', 'name employeeId')
      .sort({ startsAt: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    OnlineSession.countDocuments(filter),
  ]);
  return sendSuccess(res, items, 200, paginationMeta(total, page, limit));
});

export const getSession = asyncHandler(async (req, res) => {
  const session = await getAccessibleOnlineSession(req, req.params.id);
  const detail = sessionWithoutRoomName(session);
  if (req.user.role === 'parent') {
    delete detail.participants;
    delete detail.history;
  }
  return sendSuccess(res, detail);
});

export const createSession = asyncHandler(async (req, res) => {
  if (!['admin', 'teacher'].includes(req.user.role)) throw forbidden();
  let teacherId = req.body.teacher;
  if (req.user.role === 'teacher') teacherId = (await teacherForUser(req.user._id))._id;
  if (!teacherId) throw badRequest('An assigned teacher is required for this class');
  await requireTeacherAssignedToClass(teacherId, req.body.class);
  const participants = await resolveParticipants(req, req.body.class, req.body.participants || []);
  const status = jitsiStatus();
  const startsAt = new Date(req.body.startsAt);
  const endsAt = new Date(req.body.endsAt);

  const session = await OnlineSession.create({
    ...req.body,
    teacher: teacherId,
    participants,
    startsAt,
    endsAt,
    durationMinutes: Math.round((endsAt - startsAt) / 60000),
    roomName: generateRoomName(),
    provider: status.configured ? 'jaas' : 'unconfigured',
    recordingEnabled: false,
    history: [{ action: 'created', actor: req.user._id, at: new Date() }],
    createdBy: req.user._id,
  });

  const teacher = await Teacher.findById(teacherId).select('user name').lean();
  if (teacher?.user) {
    await notifyUsers({
      recipients: [teacher.user],
      role: 'teacher',
      type: 'online_session_scheduled',
      title: 'Online class scheduled',
      message: `${req.body.title} — ${startsAt.toISOString()}`,
      relatedId: session._id,
      relatedModel: 'OnlineSession',
      link: '/teacher/online-classes',
    });
  }
  await notifySessionParticipants(session, 'online_session_scheduled', 'Online class scheduled', `${req.body.title} on ${startsAt.toISOString()}`);
  await recordAudit({
    req,
    action: 'ONLINE_SESSION_CREATED',
    resourceType: 'OnlineSession',
    resourceId: session._id,
    details: { class: session.class, teacher: teacherId, startsAt, participants: participants.length },
  });
  return sendSuccess(res, sessionWithoutRoomName(session), 201);
});

export const updateSession = asyncHandler(async (req, res) => {
  const session = await getAccessibleOnlineSession(req, req.params.id);
  await managerTeacher(req, session);
  if (session.status !== 'scheduled') throw conflict('Only scheduled sessions can be edited');
  const targetClass = req.body.class || session.class;
  const teacherId = req.user.role === 'admin' ? (req.body.teacher || session.teacher) : session.teacher;
  await requireTeacherAssignedToClass(teacherId, targetClass);
  if (req.user.role === 'teacher' && req.body.teacher && String(req.body.teacher) !== String(teacherId)) {
    throw forbidden('Only an administrator may reassign a session');
  }
  const startsAt = new Date(req.body.startsAt ?? session.startsAt);
  const endsAt = new Date(req.body.endsAt ?? session.endsAt);
  if (endsAt <= startsAt) throw badRequest('Session end must be after start');
  const durationMinutes = Math.round((endsAt - startsAt) / 60000);
  const participants = req.body.participants
    ? await resolveParticipants(req, targetClass, req.body.participants)
    : session.participants;
  if (!req.body.participants && String(targetClass) !== String(session.class)) {
    throw badRequest('Select participants when changing class');
  }

  Object.assign(session, req.body, { teacher: teacherId, participants, startsAt, endsAt, durationMinutes });
  session.history.push({ action: 'updated', actor: req.user._id, at: new Date(), details: req.body });
  await session.save();
  await recordAudit({
    req,
    action: 'ONLINE_SESSION_UPDATED',
    resourceType: 'OnlineSession',
    resourceId: session._id,
    details: req.body,
  });
  return sendSuccess(res, sessionWithoutRoomName(session));
});

export const rescheduleSession = asyncHandler(async (req, res) => {
  const session = await getAccessibleOnlineSession(req, req.params.id);
  await managerTeacher(req, session);
  if (session.status !== 'scheduled') throw conflict('Only scheduled sessions can be rescheduled');
  session.startsAt = new Date(req.body.startsAt);
  session.endsAt = new Date(req.body.endsAt);
  session.durationMinutes = Math.round((session.endsAt - session.startsAt) / 60000);
  session.history.push({ action: 'rescheduled', actor: req.user._id, at: new Date(), details: { reason: req.body.reason } });
  await session.save();
  await notifySessionParticipants(session, 'online_session_scheduled', 'Online class rescheduled', `${session.title} — ${session.startsAt.toISOString()}`);
  await recordAudit({
    req,
    action: 'ONLINE_SESSION_RESCHEDULED',
    resourceType: 'OnlineSession',
    resourceId: session._id,
    details: { startsAt: session.startsAt, endsAt: session.endsAt, reason: req.body.reason },
  });
  return sendSuccess(res, sessionWithoutRoomName(session));
});

export const cancelSession = asyncHandler(async (req, res) => {
  const session = await getAccessibleOnlineSession(req, req.params.id);
  await managerTeacher(req, session);
  if (!['scheduled', 'live'].includes(session.status)) throw conflict('This session cannot be cancelled');
  session.status = 'cancelled';
  session.cancelledAt = new Date();
  session.cancelledBy = req.user._id;
  session.cancellationReason = req.body.reason;
  session.history.push({ action: 'cancelled', actor: req.user._id, at: new Date(), details: { reason: req.body.reason } });
  await session.save();
  await notifySessionParticipants(session, 'online_session_cancelled', 'Online class cancelled', `${session.title} was cancelled. ${req.body.reason}`);
  await recordAudit({
    req,
    action: 'ONLINE_SESSION_CANCELLED',
    resourceType: 'OnlineSession',
    resourceId: session._id,
    details: { reason: req.body.reason },
  });
  return sendSuccess(res, sessionWithoutRoomName(session));
});

export const startSession = asyncHandler(async (req, res) => {
  const session = await getAccessibleOnlineSession(req, req.params.id);
  await managerTeacher(req, session);
  if (session.status !== 'scheduled') throw conflict('Only scheduled sessions can be started');
  session.status = 'live';
  session.history.push({ action: 'started', actor: req.user._id, at: new Date() });
  await session.save();
  await notifySessionParticipants(session, 'online_session_started', 'Online class is live', `${session.title} has started.`);
  await recordAudit({ req, action: 'ONLINE_SESSION_STARTED', resourceType: 'OnlineSession', resourceId: session._id });
  return sendSuccess(res, sessionWithoutRoomName(session));
});

export const endSession = asyncHandler(async (req, res) => {
  const session = await getAccessibleOnlineSession(req, req.params.id);
  await managerTeacher(req, session);
  if (session.status !== 'live') throw conflict('Only live sessions can be ended');
  session.status = 'completed';
  session.history.push({ action: 'ended', actor: req.user._id, at: new Date() });
  await session.save();
  await recordAudit({ req, action: 'ONLINE_SESSION_ENDED', resourceType: 'OnlineSession', resourceId: session._id });
  return sendSuccess(res, sessionWithoutRoomName(session));
});

export const shareAnnouncement = asyncHandler(async (req, res) => {
  const session = await getAccessibleOnlineSession(req, req.params.id);
  await managerTeacher(req, session);
  if (!['scheduled', 'live'].includes(session.status)) throw conflict('Announcements require an active session');
  session.announcements.push({ message: req.body.message, sharedBy: req.user._id, at: new Date() });
  await session.save();
  await notifySessionParticipants(session, 'online_session_scheduled', 'Class announcement', req.body.message);
  await recordAudit({
    req,
    action: 'ONLINE_ANNOUNCEMENT_SHARED',
    resourceType: 'OnlineSession',
    resourceId: session._id,
  });
  return sendSuccess(res, session.announcements);
});

export const shareMaterial = asyncHandler(async (req, res) => {
  const session = await getAccessibleOnlineSession(req, req.params.id);
  await managerTeacher(req, session);
  if (!['scheduled', 'live'].includes(session.status)) throw conflict('Materials require an active session');
  session.materials.push({
    title: req.body.title,
    description: req.body.description,
    url: req.body.url || undefined,
    sharedBy: req.user._id,
    at: new Date(),
  });
  await session.save();
  await recordAudit({
    req,
    action: 'ONLINE_MATERIAL_SHARED',
    resourceType: 'OnlineSession',
    resourceId: session._id,
    details: { title: req.body.title },
  });
  return sendSuccess(res, session.materials);
});

async function authorizedChild(req, session) {
  const studentId = req.body.student;
  if (!session.participants.map(String).includes(studentId)
      || !(await accessibleStudentIdsForUser(req)).map(String).includes(studentId)) {
    throw forbidden('This child is not authorized for this session');
  }
  return studentId;
}

export const joinSession = asyncHandler(async (req, res) => {
  if (!['teacher', 'parent'].includes(req.user.role)) throw forbidden('Only assigned teachers and parents can join a class');
  const session = await getAccessibleOnlineSession(req, req.params.id);
  if (!['scheduled', 'live'].includes(session.status)) throw conflict('This session is not available for joining');
  // The stored roster is authoritative; it is never widened implicitly.
  if (!session.participants.length) throw conflict('No participants are assigned to this session');

  let studentId = null;
  let moderator = false;
  let displayName = req.user.name;
  if (req.user.role === 'teacher') {
    const teacher = await teacherForUser(req.user._id);
    if (String(teacher._id) !== String(session.teacher)) throw forbidden('You do not manage this session');
    if (!teacher.isActive) throw forbidden('Teacher profile is inactive');
    await requireTeacherAssignedToClass(teacher._id, session.class);
    moderator = true;
  } else {
    studentId = await authorizedChild(req, session);
    const student = await Student.findOne({ _id: studentId, isActive: true, currentClass: session.class }).select('firstName lastName').lean();
    if (!student) throw forbidden('This child is not active in this class');
    displayName = `${student.firstName} ${student.lastName}`;
  }

  const now = Date.now();
  const starts = new Date(session.startsAt).getTime();
  const ends = new Date(session.endsAt).getTime();
  if (now < starts - 15 * 60 * 1000) throw conflict('This session is not open for joining yet');
  if (now >= ends) throw conflict('This session has ended');
  if (!env.jitsi.configured) throw unavailable(jitsiStatus().note);

  const token = createJitsiToken({
    roomName: session.roomName,
    participantId: crypto.randomUUID(),
    name: displayName,
    moderator,
    expiresAt: new Date(ends),
  });
  if (session.provider !== 'jaas') {
    await OnlineSession.updateOne({ _id: session._id }, { provider: 'jaas' });
  }
  await recordAudit({
    req,
    action: 'ONLINE_SESSION_TOKEN_ISSUED',
    resourceType: 'OnlineSession',
    resourceId: session._id,
    details: { student: studentId, role: req.user.role },
  });
  res.set('Cache-Control', 'no-store');
  const decoded = jwt.decode(token);
  return sendSuccess(res, {
    token,
    appId: env.jitsi.appId,
    roomName: buildJaasRoomName(session.roomName),
    domain: jitsiStatus().domain,
    provider: 'jaas',
    sessionId: session._id,
    expiresAt: new Date((decoded?.exp || 0) * 1000),
    recordingEnabled: false,
  });
});

export const leaveSession = asyncHandler(async (req, res) => {
  if (!['teacher', 'parent'].includes(req.user.role)) throw forbidden();
  const session = await getAccessibleOnlineSession(req, req.params.id);
  if (req.user.role === 'teacher') {
    const teacher = await teacherForUser(req.user._id);
    if (String(teacher._id) !== String(session.teacher)) throw forbidden('You do not manage this session');
  } else {
    await authorizedChild(req, session);
  }
  await recordAudit({ req, action: 'ONLINE_SESSION_LEFT', resourceType: 'OnlineSession', resourceId: session._id });
  return sendSuccess(res, { left: true });
});

export const sessionAttendance = asyncHandler(async (req, res) => {
  if (!['admin', 'teacher'].includes(req.user.role)) throw forbidden();
  const session = await getAccessibleOnlineSession(req, req.params.id);
  await managerTeacher(req, session);
  const records = await OnlineSessionAttendance.find({ session: session._id, source: 'manual' })
    .populate('student', 'firstName lastName admissionNumber')
    .lean();
  const byStudent = new Map(records.map((item) => [String(item.student?._id || item.student), item]));
  const students = await Student.find({ _id: { $in: session.participants } })
    .select('firstName lastName admissionNumber')
    .sort({ admissionNumber: 1 })
    .lean();
  const rows = students.map((student) => byStudent.get(String(student._id)) || {
    student,
    status: 'unrecorded',
    joinedAt: null,
    leftAt: null,
  });
  return sendSuccess(res, {
    sessionId: session._id,
    separateFromPhysicalAttendance: true,
    rows,
    summary: {
      joined: rows.filter((item) => ['joined', 'left'].includes(item.status)).length,
      absent: rows.filter((item) => item.status === 'absent').length,
    },
  });
});

export const recordSessionAttendance = asyncHandler(async (req, res) => {
  if (!['admin', 'teacher'].includes(req.user.role)) throw forbidden();
  const session = await getAccessibleOnlineSession(req, req.params.id);
  await managerTeacher(req, session);
  if (!session.participants.map(String).includes(String(req.body.student))) {
    throw badRequest('Student is not a participant of this session');
  }
  const record = await OnlineSessionAttendance.findOneAndUpdate(
    { session: session._id, student: req.body.student },
    {
      $set: {
        status: req.body.status,
        notes: req.body.notes,
        source: 'manual',
        markedBy: req.user._id,
        ...(req.body.status === 'joined' ? { joinedAt: new Date() } : {}),
        ...(req.body.status === 'left' ? { leftAt: new Date() } : {}),
      },
      ...(req.body.status === 'absent' ? { $unset: { joinedAt: 1, leftAt: 1 } } : {}),
      ...(req.body.status === 'joined' ? { $unset: { leftAt: 1 } } : {}),
    },
    { upsert: true, new: true, runValidators: true },
  );
  await recordAudit({
    req,
    action: 'ONLINE_ATTENDANCE_RECORDED',
    resourceType: 'OnlineSession',
    resourceId: session._id,
    details: { student: req.body.student, status: req.body.status },
  });
  return sendSuccess(res, record);
});

export const sessionReport = asyncHandler(async (req, res) => {
  if (!['admin', 'teacher'].includes(req.user.role)) throw forbidden();
  const { page, limit, skip } = getPagination(req.query);
  const filter = await sessionListFilter(req);
  const [sessions, total] = await Promise.all([
    OnlineSession.find(filter)
      .populate('class', 'name')
      .populate('teacher', 'name')
      .sort({ startsAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    OnlineSession.countDocuments(filter),
  ]);
  const rows = [];
  for (const session of sessions) {
    const [joined, left, announcements, materials] = await Promise.all([
      OnlineSessionAttendance.countDocuments({ session: session._id, status: 'joined', source: 'manual' }),
      OnlineSessionAttendance.countDocuments({ session: session._id, status: 'left', source: 'manual' }),
      Promise.resolve(session.announcements?.length || 0),
      Promise.resolve(session.materials?.length || 0),
    ]);
    rows.push({
      _id: session._id,
      title: session.title,
      status: session.status,
      startsAt: session.startsAt,
      className: session.class?.name || '—',
      teacher: session.teacher?.name || '—',
      participants: session.participants.length,
      joined,
      left,
      announcements,
      materials,
    });
  }
  return sendSuccess(res, rows, 200, paginationMeta(total, page, limit));
});

export const exportSessionReportPdf = asyncHandler(async (req, res) => {
  if (!['admin', 'teacher'].includes(req.user.role)) throw forbidden();
  const filter = await sessionListFilter(req);
  const sessions = await OnlineSession.find(filter)
    .populate('class', 'name')
    .populate('teacher', 'name')
    .sort({ startsAt: -1 })
    .limit(300)
    .lean();
  streamPdf(res, 'online-sessions.pdf', (doc) => {
    pdfHeading(doc, 'Online Class Report', 'Online participation is stored separately from physical attendance.');
    pdfTable(doc, {
      headers: ['Date', 'Title', 'Class', 'Teacher', 'Status', 'Participants'],
      widths: [80, 150, 90, 90, 75, 70],
      rows: sessions.map((session) => [
        new Date(session.startsAt).toISOString().slice(0, 10),
        session.title,
        session.class?.name || '—',
        session.teacher?.name || '—',
        session.status,
        session.participants.length,
      ]),
    });
  });
  await recordAudit({ req, action: 'ONLINE_SESSION_REPORT_EXPORTED', resourceType: 'OnlineSession' });
});
