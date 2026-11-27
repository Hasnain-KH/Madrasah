import { Router } from 'express';
import * as controller from '../controllers/attendanceInsights.controller.js';
import { protect, isAdmin, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  attendancePolicyUpdateSchema,
  idParamSchema,
} from '../utils/validators.js';

const router = Router();

router.use(protect);
router.get('/policy', controller.getPolicy);
router.patch('/policy', isAdmin, validate(attendancePolicyUpdateSchema), controller.updatePolicy);
router.get('/absent-today', controller.absentToday);
router.get('/repeated', controller.repeatedAbsences);
router.get('/summary', controller.attendanceSummary);
router.get('/export/pdf', controller.exportAbsencesPdf);
router.get('/export/excel', controller.exportAbsencesExcel);
router.post('/notify', authorize('admin', 'teacher'), controller.notifyAbsences);
router.get('/access/:id', validate(idParamSchema, 'params'), controller.verifyAbsenceAccess);

export default router;
