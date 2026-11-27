import { Router } from 'express';
import * as dashboard from '../controllers/dashboard.controller.js';
import * as reports from '../controllers/report.controller.js';
import { protect } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParamSchema } from '../utils/validators.js';

const router = Router();

router.use(protect);
router.get('/dashboard', dashboard.dashboard);
router.get('/analytics', dashboard.analytics);

router.get('/student-reports/:id/full', validate(idParamSchema, 'params'), reports.fullReport);
router.get('/student-reports/:id/pdf', validate(idParamSchema, 'params'), reports.exportPdf);
router.get('/student-reports/:id/excel', validate(idParamSchema, 'params'), reports.exportExcel);

export default router;
