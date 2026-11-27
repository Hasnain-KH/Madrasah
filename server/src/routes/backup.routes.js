import { Router } from 'express';
import * as controller from '../controllers/backup.controller.js';
import { protect, isAdmin } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { sensitiveLimiter } from '../middleware/rateLimiter.js';
import {
  backupReasonSchema,
  restoreSchema,
  idParamSchema,
} from '../utils/validators.js';

const router = Router();

router.use(protect, isAdmin);
router.get('/config', controller.backupConfig);
router.get('/', controller.listBackups);
router.post('/', sensitiveLimiter, validate(backupReasonSchema), controller.triggerBackup);
router.post('/:id/verify', sensitiveLimiter, validate(idParamSchema, 'params'), controller.verifyBackup);
router.post('/:id/restore', sensitiveLimiter, validate(idParamSchema, 'params'), validate(restoreSchema), controller.restoreBackup);

export default router;
