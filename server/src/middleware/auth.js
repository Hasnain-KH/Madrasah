import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { forbidden, unauthorized } from '../utils/apiError.js';

function passwordChangedAtMs(user) {
  const value = user?.passwordChangedAt;
  if (!value) return 0;
  const timestamp = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
}

export function signToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      // Both values are checked: the timestamp preserves history, the version
      // guarantees invalidation even if two changes happen in the same millisecond.
      pwd: passwordChangedAtMs(user),
      ver: Number(user.tokenVersion || 0),
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpires },
  );
}

// A provisioned account may only complete onboarding calls until its first
// password change. Everything else is blocked server-side, not just in the UI.
function allowedDuringPasswordChange(req) {
  const path = (req.originalUrl || req.url || '').split('?')[0].replace(/\/$/, '');
  const method = req.method.toUpperCase();
  return (
    (method === 'GET' && path.endsWith('/auth/me')) ||
    (method === 'POST' && path.endsWith('/auth/change-password')) ||
    (method === 'POST' && path.endsWith('/auth/logout'))
  );
}

export const protect = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) {
    throw unauthorized('No authentication token provided');
  }

  let decoded;
  try {
    decoded = jwt.verify(token, env.jwtSecret);
  } catch {
    throw unauthorized('Invalid or expired token');
  }

  const user = await User.findById(decoded.sub).select('-password').lean();
  if (!user || !user.isActive) throw unauthorized('Account is inactive or no longer exists');
  if (passwordChangedAtMs(user) !== Number(decoded.pwd || 0)) {
    throw unauthorized('Credentials have changed. Please sign in again.');
  }
  const tokenVersion = Number.isFinite(Number(decoded.ver)) ? Number(decoded.ver) : 0;
  if (Number(user.tokenVersion || 0) !== tokenVersion) {
    throw unauthorized('Credentials have changed. Please sign in again.');
  }
  if (user.mustChangePassword && !allowedDuringPasswordChange(req)) {
    throw forbidden('Password change required before continuing');
  }
  req.user = user;
  next();
});

export const authorize = (...roles) => (req, _res, next) => {
  if (!req.user) return next(unauthorized());
  if (!roles.includes(req.user.role)) return next(forbidden());
  next();
};

export const isAdmin = authorize('admin');
export const isTeacher = authorize('teacher');
export const isParent = authorize('parent');
export const isStaff = authorize('admin', 'teacher');
