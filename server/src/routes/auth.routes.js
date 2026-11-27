import { Router } from 'express';
import { login, me, changePassword, logout } from '../controllers/auth.controller.js';
import * as users from '../controllers/user.controller.js';
import { protect, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { authLimiter } from '../middleware/rateLimiter.js';
import {
  loginSchema,
  createUserSchema,
  updateUserSchema,
  changePasswordSchema,
  resetPasswordSchema,
  idParamSchema,
} from '../utils/validators.js';

const router = Router();

router.post('/auth/login', authLimiter, validate(loginSchema), login);
router.get('/auth/me', protect, me);
router.post('/auth/change-password', protect, validate(changePasswordSchema), changePassword);
router.post('/auth/logout', protect, logout);

router.get('/users', protect, authorize('admin'), users.listUsers);
router.post('/users', protect, authorize('admin'), validate(createUserSchema), users.createUser);
router.get('/users/:id', protect, authorize('admin'), validate(idParamSchema, 'params'), users.getUser);
router.get('/users/:id/audit', protect, authorize('admin'), validate(idParamSchema, 'params'), users.userAudit);
router.patch('/users/:id', protect, authorize('admin'), validate(updateUserSchema), users.updateUser);
router.delete('/users/:id', protect, authorize('admin'), validate(idParamSchema, 'params'), users.deactivateUser);
router.post(
  '/users/:id/reset-password',
  protect,
  authorize('admin'),
  validate(idParamSchema, 'params'),
  validate(resetPasswordSchema),
  users.resetPassword,
);

export default router;
