import { Router } from 'express';
import * as controller from '../controllers/approval.controller.js';
import { protect, isAdmin } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  approvalRequestSchema,
  approvalDecisionSchema,
  idParamSchema,
} from '../utils/validators.js';

const router = Router();

router.use(protect);
router.get('/', isAdmin, controller.listApprovals);
router.get('/summary', isAdmin, controller.approvalSummary);
router.get('/mine', controller.myApprovals);
router.post('/', validate(approvalRequestSchema), controller.createApproval);
router.patch('/corrections/:id/decision', isAdmin, validate(idParamSchema, 'params'), validate(approvalDecisionSchema), controller.decideCorrection);
router.get('/:id', controller.getApproval);
router.patch('/:id/decision', isAdmin, validate(idParamSchema, 'params'), validate(approvalDecisionSchema), controller.decideApproval);

export default router;
