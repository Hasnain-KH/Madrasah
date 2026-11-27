import { Router } from 'express';
import * as controller from '../controllers/promotion.controller.js';
import { protect, isAdmin } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { sensitiveLimiter } from '../middleware/rateLimiter.js';
import {
  academicYearSchema,
  academicYearUpdateSchema,
  promotionPreviewSchema,
  promotionCommitSchema,
  idParamSchema,
} from '../utils/validators.js';

const router = Router();

router.use(protect);
router.get('/academic-years', controller.listAcademicYears);
router.post('/academic-years', isAdmin, validate(academicYearSchema), controller.createAcademicYear);
router.patch('/academic-years/:id', isAdmin, validate(idParamSchema, 'params'), validate(academicYearUpdateSchema), controller.updateAcademicYear);
router.post('/preview', isAdmin, validate(promotionPreviewSchema), controller.previewPromotion);
router.post('/commit', isAdmin, sensitiveLimiter, validate(promotionCommitSchema), controller.commitPromotion);
router.get('/', controller.listPromotions);

export default router;
