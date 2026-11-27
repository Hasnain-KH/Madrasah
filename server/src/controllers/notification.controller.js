import { Notification, ParentNotification } from '../models/Notification.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { badRequest, notFound } from '../utils/apiError.js';
import { getPagination, paginationMeta, sendSuccess } from '../utils/http.js';

async function modelsForRole(role) {
  return role === 'parent'
    ? [ParentNotification]
    : role === 'admin'
      ? [Notification]
      : [Notification];
}

export const listNotifications = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const models = await modelsForRole(req.user.role);
  const filter = { recipient: req.user._id };
  if (req.query.isRead !== undefined) filter.isRead = req.query.isRead === 'true';
  if (req.query.type) filter.type = req.query.type;

  const docs = [];
  for (const Model of models) {
    docs.push(...(await Model.find(filter).sort({ createdAt: -1 }).lean()));
  }
  docs.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const total = docs.length;
  return sendSuccess(res, docs.slice(skip, skip + limit), 200, paginationMeta(total, page, limit));
});

export const unreadCount = asyncHandler(async (req, res) => {
  const models = await modelsForRole(req.user.role);
  const counts = await Promise.all(
    models.map((Model) => Model.countDocuments({ recipient: req.user._id, isRead: false })),
  );
  return sendSuccess(res, { count: counts.reduce((sum, item) => sum + item, 0) });
});

export const markRead = asyncHandler(async (req, res) => {
  const models = await modelsForRole(req.user.role);
  let updated = null;
  for (const Model of models) {
    const doc = await Model.findOneAndUpdate(
      { _id: req.params.id, recipient: req.user._id },
      { $set: { isRead: true, readAt: new Date() } },
      { new: true },
    ).lean();
    if (doc) updated = doc;
  }
  if (!updated) throw notFound('Notification not found');
  return sendSuccess(res, updated);
});

export const markAllRead = asyncHandler(async (req, res) => {
  const models = await modelsForRole(req.user.role);
  let modified = 0;
  for (const Model of models) {
    const result = await Model.updateMany(
      { recipient: req.user._id, isRead: false },
      { $set: { isRead: true, readAt: new Date() } },
    );
    modified += result.modifiedCount;
  }
  return sendSuccess(res, { modified });
});
