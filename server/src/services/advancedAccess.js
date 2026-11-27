import mongoose from 'mongoose';
import { Class } from '../models/Class.js';
import { Conversation } from '../models/Conversation.js';
import { OnlineSession } from '../models/OnlineSession.js';
import { Student } from '../models/Student.js';
import { StudentGuardian } from '../models/StudentGuardian.js';
import { forbidden, notFound } from '../utils/apiError.js';
import { parentProfileForUser, teacherProfileForUser } from '../utils/scope.js';

export async function teacherForUser(userId) {
  const teacher = await teacherProfileForUser(userId);
  if (!teacher) throw forbidden('Teacher profile not found');
  return teacher;
}

export async function parentForUser(userId) {
  const parent = await parentProfileForUser(userId);
  if (!parent) throw forbidden('Parent profile not found');
  return parent;
}

export async function requireTeacherAssignedToClass(teacherId, classId) {
  if (!mongoose.isValidObjectId(classId) || !mongoose.isValidObjectId(teacherId)) {
    throw forbidden('Invalid class or teacher identifier');
  }
  const assigned = await Class.exists({ _id: classId, teachers: teacherId, isActive: true });
  if (!assigned) throw forbidden('Teacher is not assigned to this class');
  return true;
}

export async function accessibleStudentIdsForUser(req) {
  if (req.user.role === 'admin') {
    return (await Student.find({}).select('_id').lean()).map((item) => item._id);
  }
  if (req.user.role === 'teacher') {
    const teacher = await teacherProfileForUser(req.user._id);
    if (!teacher) return [];
    const classes = await Class.find({ teachers: teacher._id, isActive: true }).select('_id').lean();
    return (
      await Student.find({
        $or: [
          { assignedTeacher: teacher._id },
          { currentClass: { $in: classes.map((item) => item._id) } },
        ],
      })
        .select('_id')
        .lean()
    ).map((item) => item._id);
  }
  if (req.user.role === 'parent') {
    const parent = await parentProfileForUser(req.user._id);
    if (!parent) return [];
    return (
      await StudentGuardian.find({ parent: parent._id, isActive: true }).select('student').lean()
    ).map((item) => item.student);
  }
  return [];
}

export async function getAccessibleConversation(req, conversationId) {
  if (!mongoose.isValidObjectId(conversationId)) throw notFound('Conversation not found');
  let conversation;
  if (req.user.role === 'admin') {
    conversation = await Conversation.findById(conversationId).lean();
  } else if (req.user.role === 'teacher') {
    const teacher = await teacherProfileForUser(req.user._id);
    if (!teacher) throw forbidden('Teacher profile not found');
    conversation = await Conversation.findOne({ _id: conversationId, teacher: teacher._id }).lean();
  } else if (req.user.role === 'parent') {
    const parent = await parentProfileForUser(req.user._id);
    if (!parent) throw forbidden('Parent profile not found');
    conversation = await Conversation.findOne({ _id: conversationId, parent: parent._id }).lean();
  } else {
    throw forbidden();
  }
  if (!conversation) throw notFound('Conversation not found');
  return conversation;
}

export async function getAccessibleOnlineSession(req, sessionId) {
  if (!mongoose.isValidObjectId(sessionId)) throw notFound('Session not found');
  let session;
  if (req.user.role === 'admin') {
    session = await OnlineSession.findById(sessionId).lean();
  } else if (req.user.role === 'teacher') {
    const teacher = await teacherProfileForUser(req.user._id);
    if (!teacher) throw forbidden('Teacher profile not found');
    session = await OnlineSession.findOne({ _id: sessionId, teacher: teacher._id }).lean();
  } else if (req.user.role === 'parent') {
    const studentIds = await accessibleStudentIdsForUser(req);
    const children = await Student.find({ _id: { $in: studentIds } }).select('currentClass').lean();
    session = await OnlineSession.findOne({
      _id: sessionId,
      $or: [
        { participants: { $in: studentIds } },
        { class: { $in: children.map((item) => item.currentClass).filter(Boolean) } },
      ],
    }).lean();
  } else {
    throw forbidden();
  }
  if (!session) throw notFound('Session not found');
  return session;
}

export function canViewCalendarEvent(event, role) {
  // Administrators create and audit every event, even when the audience is a
  // single non-admin role. List already shows them all; detail must agree.
  if (role === 'admin') return true;
  const audience = Array.isArray(event.audience) && event.audience.length ? event.audience : ['admin', 'teacher', 'parent'];
  return audience.includes(role);
}
