import { Router } from 'express';
import * as controller from '../controllers/import.controller.js';
import { protect, isAdmin } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { sensitiveLimiter } from '../middleware/rateLimiter.js';
import {
  importFileSchema,
  importCommitSchema,
  importTemplateParamsSchema,
  idParamSchema,
} from '../utils/validators.js';

const router = Router();

router.use(protect, isAdmin);
router.get('/', controller.listImports);
router.post('/preview', sensitiveLimiter, validate(importFileSchema), controller.preview);
router.post('/commit', sensitiveLimiter, validate(importCommitSchema), controller.commit);
router.get('/template/:type', validate(importTemplateParamsSchema, 'params'), controller.downloadTemplate);
router.get('/:id/errors', validate(idParamSchema, 'params'), controller.downloadErrorReport);
router.get('/:id', validate(idParamSchema, 'params'), controller.getImport);

export default router;
