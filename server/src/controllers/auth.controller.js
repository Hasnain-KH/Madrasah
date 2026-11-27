import { User } from '../models/User.js';
import { signToken } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { unauthorized, badRequest, conflict } from '../utils/apiError.js';
import { sendSuccess } from '../utils/http.js';
import { recordAudit } from '../services/audit.service.js';

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+password');
  if (!user || !(await user.comparePassword(password))) {
    throw unauthorized('Invalid email or password');
  }
  if (!user.isActive) throw unauthorized('This account has been deactivated');

  user.lastLogin = new Date();
  await user.save({ validateBeforeSave: false });

  const token = signToken(user);
  const safeUser = await User.findById(user._id).select('-password').lean();
  await recordAudit({ req: { ...req, user: safeUser }, action: 'LOGIN', resourceType: 'User', resourceId: user._id });

  return sendSuccess(res, { token, user: safeUser });
});

export const me = asyncHandler(async (req, res) => sendSuccess(res, req.user));

// Server-side logout: increment the token version so every JWT issued before
// this point is rejected, including copies held in other tabs/devices.
export const logout = asyncHandler(async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
  await recordAudit({ req, action: 'LOGOUT', resourceType: 'User', resourceId: req.user._id });
  return sendSuccess(res, { message: 'Signed out successfully' });
});

export const changePassword = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('+password');
  if (!(await user.comparePassword(req.body.currentPassword))) {
    throw badRequest('Current password is incorrect');
  }
  if (req.body.currentPassword === req.body.newPassword) {
    throw conflict('New password must be different from the current password');
  }
  user.password = req.body.newPassword;
  user.passwordChangedAt = new Date();
  user.mustChangePassword = false;
  user.tokenVersion = Number(user.tokenVersion || 0) + 1;
  await user.save();
  const safeUser = await User.findById(user._id).select('-password').lean();
  const token = signToken(user);
  await recordAudit({ req, action: 'CHANGE_PASSWORD', resourceType: 'User', resourceId: user._id });
  return sendSuccess(res, { message: 'Password updated successfully', token, user: safeUser });
});
