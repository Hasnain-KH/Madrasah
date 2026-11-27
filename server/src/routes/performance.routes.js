import { Router } from 'express';
import * as controller from '../controllers/performance.controller.js';
import { protect, authorize } from '../middleware/auth.js';

const router = Router();

router.use(protect, authorize('admin', 'teacher'));
router.get('/', controller.performanceReport);
router.get('/export/pdf', controller.exportPerformancePdf);
router.get('/export/excel', controller.exportPerformanceExcel);

export default router;
