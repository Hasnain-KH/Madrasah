import { Router } from 'express';
import * as controller from '../controllers/audit.controller.js';
import { protect, isAdmin } from '../middleware/auth.js';

const router = Router();

router.use(protect, isAdmin);
router.get('/', controller.listAuditLogs);
router.get('/summary', controller.auditSummary);
router.get('/actors', controller.auditActors);
router.get('/export/pdf', controller.exportAuditPdf);
router.get('/export/excel', controller.exportAuditExcel);

export default router;
