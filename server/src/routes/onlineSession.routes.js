import { Router } from 'express';
import * as controller from '../controllers/onlineSession.controller.js';
import { protect, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { sensitiveLimiter } from '../middleware/rateLimiter.js';
import {
  onlineSessionSchema,
  onlineSessionUpdateSchema,
  onlineSessionRescheduleSchema,
  cancelSessionSchema,
  sessionMessageSchema,
  sessionMaterialSchema,
  sessionJoinSchema,
  sessionAttendanceSchema,
  idParamSchema,
} from '../utils/validators.js';

const router = Router();

router.use(protect);
router.get('/provider', controller.providerStatus);
router.get('/', controller.listSessions);
router.get('/reports', authorize('admin', 'teacher'), controller.sessionReport);
router.get('/reports/export/pdf', authorize('admin', 'teacher'), controller.exportSessionReportPdf);
router.post('/', authorize('admin', 'teacher'), validate(onlineSessionSchema), controller.createSession);
router.get('/:id', validate(idParamSchema, 'params'), controller.getSession);
router.patch('/:id', validate(idParamSchema, 'params'), validate(onlineSessionUpdateSchema), controller.updateSession);
router.post('/:id/reschedule', validate(idParamSchema, 'params'), validate(onlineSessionRescheduleSchema), controller.rescheduleSession);
router.post('/:id/cancel', validate(idParamSchema, 'params'), validate(cancelSessionSchema), controller.cancelSession);
router.post('/:id/start', validate(idParamSchema, 'params'), controller.startSession);
router.post('/:id/end', validate(idParamSchema, 'params'), controller.endSession);
router.post('/:id/announcements', validate(idParamSchema, 'params'), validate(sessionMessageSchema), controller.shareAnnouncement);
router.post('/:id/materials', validate(idParamSchema, 'params'), validate(sessionMaterialSchema), controller.shareMaterial);
router.post('/:id/join', sensitiveLimiter, validate(idParamSchema, 'params'), validate(sessionJoinSchema), controller.joinSession);
router.post('/:id/leave', validate(idParamSchema, 'params'), controller.leaveSession);
router.get('/:id/attendance', authorize('admin', 'teacher'), validate(idParamSchema, 'params'), controller.sessionAttendance);
router.post('/:id/attendance', authorize('admin', 'teacher'), validate(idParamSchema, 'params'), validate(sessionAttendanceSchema), controller.recordSessionAttendance);

export default router;
