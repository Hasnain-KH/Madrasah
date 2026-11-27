import { Class } from '../models/Class.js';
import { Conversation } from '../models/Conversation.js';
import { Message } from '../models/Message.js';
import { Parent } from '../models/Parent.js';
import { Student } from '../models/Student.js';
import { StudentGuardian } from '../models/StudentGuardian.js';
import { Teacher } from '../models/Teacher.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/apiError.js';
import { getPagination, paginationMeta, sendSuccess } from '../utils/http.js';
import { getAccessibleStudent } from '../utils/scope.js';
import {
  getAccessibleConversation,
  parentForUser,
  teacherForUser,
} from '../services/advancedAccess.js';
import { notifyAdmins, notifyUsers } from '../services/notification.service.js';
import { recordAudit } from '../services/audit.service.js';

async function conversationFilter(req) {
  if (req.user.role === 'admin') return {};
  if (req.user.role === 'teacher') {
    const teacher = await teacherForUser(req.user._id);
    return { teacher: teacher._id };
  }
  if (req.user.role === 'parent') {
    const parent = await parentForUser(req.user._id);
    return { parent: parent._id };
  }
  throw forbidden();
}

async function isAssignedStudent(teacherId, student) {
  if (String(student.assignedTeacher || '') === String(teacherId)) return true;
  if (!student.currentClass) return false;
  return Boolean(
    await Class.exists({
      _id: student.currentClass,
      teachers: teacherId,
      isActive: true,
    }),
  );
}

async function notifyConversationPartner(conversation, senderRole, body, studentId) {
  let recipientId;
  let role;
  if (senderRole === 'teacher') {
    const parent = await Parent.findById(conversation.parent).select('user').lean();
    recipientId = parent?.user;
    role = 'parent';
  } else {
    const teacher = await Teacher.findById(conversation.teacher).select('user').lean();
    recipientId = teacher?.user;
    role = 'teacher';
  }
  if (!recipientId) return;
  await notifyUsers({
    recipients: [recipientId],
    role,
    type: 'new_message',
    title: 'New message',
    message: body.slice(0, 180),
    student: studentId,
    relatedId: conversation._id,
    relatedModel: 'Conversation',
    link: role === 'parent' ? '/parent/communication' : '/teacher/communication',
  });
}

export const listConversations = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = await conversationFilter(req);
  if (req.query.status) filter.status = String(req.query.status).slice(0, 20);
  const [items, total] = await Promise.all([
    Conversation.find(filter)
      .populate('student', 'firstName lastName admissionNumber')
      .populate('teacher', 'name employeeId')
      .populate('parent', 'name')
      .sort({ lastMessageAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Conversation.countDocuments(filter),
  ]);
  return sendSuccess(res, items, 200, paginationMeta(total, page, limit));
});

export const startConversation = asyncHandler(async (req, res) => {
  if (!['teacher', 'parent'].includes(req.user.role)) throw forbidden();
  const student = await getAccessibleStudent(req, req.body.student);
  let parent;
  let teacher;

  if (req.user.role === 'parent') {
    parent = await parentForUser(req.user._id);
    if (!req.body.teacher) throw badRequest('Select the teacher for this conversation');
    teacher = await Teacher.findOne({ _id: req.body.teacher, isActive: true }).lean();
    if (!teacher) throw notFound('Teacher not found');
    if (!(await isAssignedStudent(teacher._id, student))) {
      throw forbidden('This teacher is not assigned to your child');
    }
  } else {
    teacher = await teacherForUser(req.user._id);
    if (!(await isAssignedStudent(teacher._id, student))) {
      throw forbidden('This student is not assigned to you');
    }
    const link = await StudentGuardian.findOne({ student: student._id, isActive: true }).sort({ isPrimary: -1 }).lean();
    if (!link) throw conflict('No active parent account is linked to this student');
    parent = await Parent.findById(link.parent).lean();
    if (!parent?.user) throw conflict('The linked parent account is unavailable');
  }

  let conversation = await Conversation.findOne({
    student: student._id,
    parent: parent._id,
    teacher: teacher._id,
  });
  if (conversation && conversation.status !== 'open') throw forbidden('This conversation is restricted');
  if (!conversation) {
    conversation = await Conversation.create({
      student: student._id,
      parent: parent._id,
      teacher: teacher._id,
      createdBy: req.user._id,
    });
  }
  const message = await Message.create({
    conversation: conversation._id,
    sender: req.user._id,
    senderRole: req.user.role,
    body: req.body.body,
  });
  conversation.lastMessageAt = message.createdAt;
  await conversation.save();
  await notifyConversationPartner(conversation, req.user.role, req.body.body, student._id);
  await recordAudit({
    req,
    action: 'CONVERSATION_STARTED',
    resourceType: 'Conversation',
    resourceId: conversation._id,
    details: { student: student._id, teacher: teacher._id },
  });
  return sendSuccess(res, conversation, 201);
});

export const listMessages = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const conversation = await getAccessibleConversation(req, req.params.id);
  if (req.user.role === 'admin') throw forbidden('Administrators review reports, they do not read conversations');

  const filter = { conversation: conversation._id };
  if (req.query.unread === 'true') filter.isRead = false;
  const [items, total] = await Promise.all([
    Message.find(filter).sort({ createdAt: 1 }).skip(skip).limit(limit).lean(),
    Message.countDocuments(filter),
  ]);
  await Message.updateMany(
    { conversation: conversation._id, senderRole: { $ne: req.user.role }, isRead: false },
    { $set: { isRead: true, readAt: new Date() } },
  );
  return sendSuccess(res, items, 200, paginationMeta(total, page, limit));
});

export const sendMessage = asyncHandler(async (req, res) => {
  if (!['teacher', 'parent'].includes(req.user.role)) throw forbidden();
  const conversation = await getAccessibleConversation(req, req.params.id);
  if (conversation.status !== 'open') throw forbidden('This conversation is restricted');
  const message = await Message.create({
    conversation: conversation._id,
    sender: req.user._id,
    senderRole: req.user.role,
    body: req.body.body,
  });
  await Conversation.findByIdAndUpdate(conversation._id, { lastMessageAt: message.createdAt });
  await notifyConversationPartner(conversation, req.user.role, req.body.body, conversation.student);
  await recordAudit({
    req,
    action: 'MESSAGE_SENT',
    resourceType: 'Conversation',
    resourceId: conversation._id,
    details: { messageId: message._id },
  });
  return sendSuccess(res, message, 201);
});

export const reportMessage = asyncHandler(async (req, res) => {
  if (!['teacher', 'parent'].includes(req.user.role)) throw forbidden();
  const conversation = await getAccessibleConversation(req, req.params.id);
  const message = await Message.findOne({ _id: req.params.messageId, conversation: conversation._id });
  if (!message) throw notFound('Message not found');
  const already = message.reports.some((item) => String(item.reportedBy) === String(req.user._id) && item.status === 'open');
  if (already) throw conflict('You have already reported this message');
  message.reports.push({ reportedBy: req.user._id, reason: req.body.reason, at: new Date() });
  await message.save();
  await notifyAdmins({
    type: 'message_reported',
    title: 'Message reported',
    message: req.body.reason,
    student: conversation.student,
    relatedId: message._id,
    relatedModel: 'Message',
    link: '/admin/communication',
  });
  await recordAudit({
    req,
    action: 'MESSAGE_REPORTED',
    resourceType: 'Message',
    resourceId: message._id,
    details: { reason: req.body.reason },
  });
  return sendSuccess(res, message);
});

export const listReportedMessages = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const { page, limit, skip } = getPagination(req.query);
  const status = req.query.status || 'open';
  const messages = await Message.find({ 'reports.status': status })
    .populate('conversation', 'student teacher parent')
    .sort({ createdAt: -1 })
    .lean();
  const items = messages
    .map((message) => ({
      ...message,
      reports: (message.reports || []).filter((item) => item.status === status),
    }))
    .filter((item) => item.reports.length);
  const total = items.length;
  return sendSuccess(res, items.slice(skip, skip + limit), 200, paginationMeta(total, page, limit));
});

export const resolveMessageReport = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const message = await Message.findById(req.params.messageId);
  if (!message) throw notFound('Message not found');
  const report = message.reports.id(req.params.reportId);
  if (!report) throw notFound('Report not found');
  report.status = req.body.status === 'dismissed' ? 'dismissed' : 'reviewed';
  report.reviewedBy = req.user._id;
  report.reviewedAt = new Date();
  await message.save();
  await recordAudit({
    req,
    action: 'MESSAGE_REPORT_RESOLVED',
    resourceType: 'Message',
    resourceId: message._id,
    details: { status: report.status },
  });
  return sendSuccess(res, message);
});

export const setConversationStatus = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const conversation = await Conversation.findById(req.params.id);
  if (!conversation) throw notFound('Conversation not found');
  conversation.status = req.body.status;
  conversation.blockReason = req.body.status === 'open' ? undefined : req.body.reason || 'Administrative restriction';
  conversation.blockedBy = req.body.status === 'open' ? undefined : req.user._id;
  conversation.blockedAt = req.body.status === 'open' ? undefined : new Date();
  await conversation.save();
  await recordAudit({
    req,
    action: 'CONVERSATION_RESTRICTED',
    resourceType: 'Conversation',
    resourceId: conversation._id,
    details: { status: conversation.status, reason: conversation.blockReason },
  });
  return sendSuccess(res, conversation);
});

export const communicationSummary = asyncHandler(async (req, res) => {
  const filter = await conversationFilter(req);
  const [open, blocked, unread] = await Promise.all([
    Conversation.countDocuments({ ...filter, status: 'open' }),
    Conversation.countDocuments({ ...filter, status: { $ne: 'open' } }),
    req.user.role === 'admin'
      ? Message.countDocuments({ 'reports.status': 'open' })
      : Message.countDocuments({
          conversation: { $in: (await Conversation.find(filter).select('_id').lean()).map((item) => item._id) },
          senderRole: { $ne: req.user.role },
          isRead: false,
        }),
  ]);
  return sendSuccess(res, { open, blocked, unread });
});
