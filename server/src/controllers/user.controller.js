import { User } from '../models/User.js';
import { Teacher } from '../models/Teacher.js';
import { Parent } from '../models/Parent.js';
import { AuditLog } from '../models/AuditLog.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { badRequest, conflict, notFound } from '../utils/apiError.js';
import { getPagination, paginationMeta, sendSuccess } from '../utils/http.js';
import { recordAudit } from '../services/audit.service.js';

// Keep linked profiles in step with User activation changes made from the
// generic account-management screen.
async function syncProfileActive(user, isActive) {
  if (!user?.profileRef || !user.profileModel) return;
  const Model = user.profileModel === 'Teacher' ? Teacher : Parent;
  if (Model) await Model.updateOne({ _id: user.profileRef }, { isActive });
}

export const listUsers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = {};
  if (req.query.role) filter.role = req.query.role;
  if (req.query.search) {
    filter.$or = [
      { name: { $regex: req.query.search, $options: 'i' } },
      { email: { $regex: req.query.search, $options: 'i' } },
    ];
  }
  if (req.query.isActive !== undefined) filter.isActive = req.query.isActive === 'true';

  const [users, total] = await Promise.all([
    User.find(filter).select('-password').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    User.countDocuments(filter),
  ]);
  return sendSuccess(res, users, 200, paginationMeta(total, page, limit));
});

export const createUser = asyncHandler(async (req, res) => {
  const exists = await User.exists({ email: req.body.email });
  if (exists) throw conflict('A user with this email already exists');
  const user = await User.create({
    ...req.body,
    // Every admin-provisioned password is temporary until its owner changes it.
    mustChangePassword: true,
  });
  await recordAudit({ req, action: 'USER_CREATED', resourceType: 'User', resourceId: user._id });
  return sendSuccess(
    res,
    await User.findById(user._id).select('-password').lean(),
    201,
  );
});

export const getUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).select('-password').lean();
  if (!user) throw notFound('User not found');
  return sendSuccess(res, user);
});

export const updateUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).select('+password');
  if (!user) throw notFound('User not found');
  if (String(user._id) === String(req.user._id)) {
    if (req.body.isActive === false) throw badRequest('You cannot deactivate your own account');
    if (req.body.role && req.body.role !== 'admin') throw badRequest('You cannot remove your own administrator role');
  }
  // Save through the model so password changes are hashed and passwordChangedAt
  // invalidates tokens issued before the change.
  const previousActive = user.isActive;
  Object.assign(user, req.body);
  await user.save();
  if (req.body.isActive !== undefined && previousActive !== user.isActive) {
    await syncProfileActive(user, user.isActive);
  }
  const safeUser = await User.findById(user._id).select('-password').lean();
  await recordAudit({ req, action: 'USER_UPDATED', resourceType: 'User', resourceId: user._id });
  return sendSuccess(res, safeUser);
});

export const deactivateUser = asyncHandler(async (req, res) => {
  if (String(req.params.id) === String(req.user._id)) {
    throw badRequest('You cannot deactivate your own account');
  }
  const user = await User.findByIdAndUpdate(
    req.params.id,
    { isActive: false },
    { new: true },
  ).select('-password').lean();
  if (!user) throw notFound('User not found');
  await syncProfileActive(user, false);
  await recordAudit({ req, action: 'USER_DEACTIVATED', resourceType: 'User', resourceId: user._id });
  return sendSuccess(res, user);
});

// Admin-managed recovery: no email/SMS is simulated. The admin supplies a
// temporary password, and the user is forced to change it at first login.
export const resetPassword = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).select('+password');
  if (!user) throw notFound('User not found');
  user.password = req.body.password;
  user.mustChangePassword = true;
  user.tokenVersion = Number(user.tokenVersion || 0) + 1;
  await user.save();
  await recordAudit({
    req,
    action: 'USER_PASSWORD_RESET',
    resourceType: 'User',
    resourceId: user._id,
    details: { mustChangePassword: true },
  });
  return sendSuccess(res, {
    message: 'Temporary password set. The user must change it at first login.',
    mustChangePassword: true,
  });
});

export const userAudit = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).select('_id').lean();
  if (!user) throw notFound('User not found');
  const logs = await AuditLog.find({
    $or: [{ actor: user._id }, { resourceType: 'User', resourceId: user._id }],
  })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  return sendSuccess(res, logs);
});
