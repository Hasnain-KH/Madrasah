import { User } from '../models/User.js';
import { Parent } from '../models/Parent.js';
import { StudentGuardian } from '../models/StudentGuardian.js';
import { Notification, ParentNotification } from '../models/Notification.js';

/**
 * Creates in-app notifications for a set of user ids.
 * Email/SMS delivery is intentionally not implemented. Only in-app records are
 * created here; if an external provider is added later, it must be configured
 * and verified separately before delivery is claimed.
 */
export async function notifyUsers({ recipients = [], role, type, title, message, student, relatedId, relatedModel, link }) {
  const uniqueRecipients = [...new Set(recipients.filter(Boolean).map(String))];
  if (!uniqueRecipients.length) return [];

  const Model = role === 'parent' ? ParentNotification : Notification;
  const docs = uniqueRecipients.map((recipient) => ({
    recipient,
    recipientRole: role,
    type,
    title,
    message,
    student,
    relatedId,
    relatedModel,
    link,
  }));

  try {
    return await Model.insertMany(docs, { ordered: false });
  } catch (error) {
    if (process.env.NODE_ENV !== 'test') {
      // eslint-disable-next-line no-console
      console.error('[notification] failed to persist notifications', error.message);
    }
    return [];
  }
}

export async function notifyAdmins(payload) {
  const admins = await User.find({ role: 'admin', isActive: true }).select('_id').lean();
  return notifyUsers({ ...payload, role: 'admin', recipients: admins.map((item) => item._id) });
}

export async function notifyParentsOfStudent(studentId, payload) {
  const links = await StudentGuardian.find({ student: studentId, isActive: true })
    .select('parent')
    .lean();
  if (!links.length) return [];
  const parents = await Parent.find({ _id: { $in: links.map((item) => item.parent) }, isActive: true })
    .select('user')
    .lean();
  return notifyUsers({
    ...payload,
    role: 'parent',
    recipients: parents.map((item) => item.user).filter(Boolean),
  });
}

export async function markNotificationsRead({ recipient, Model = Notification, ids }) {
  const filter = { recipient };
  if (ids?.length) filter._id = { $in: ids };
  else filter.isRead = false;
  await Model.updateMany(filter, { $set: { isRead: true, readAt: new Date() } });
}
