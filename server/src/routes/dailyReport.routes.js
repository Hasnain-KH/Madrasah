import { Router } from 'express';
import * as controller from '../controllers/dailyReport.controller.js';
import { protect, isStaff, isAdmin } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { dailyReportSchema, idParamSchema } from '../utils/validators.js';
import { z } from 'zod';

const router = Router();

router.use(protect);
router.post('/', isStaff, validate(dailyReportSchema), controller.createReport);
router.get('/student/:id', validate(idParamSchema, 'params'), controller.studentReports);
router.get('/', controller.listReports);
router.get('/:id', validate(idParamSchema, 'params'), controller.getReport);
router.patch(
  '/:id/request-correction',
  isStaff,
  validate(z.object({ note: z.string().trim().min(1).max(500) })),
  controller.requestCorrection,
);
router.patch('/:id/review', isAdmin, validate(idParamSchema, 'params'), controller.reviewReport);

export default router;
