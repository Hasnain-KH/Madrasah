import { Router } from 'express';
import * as controller from '../controllers/parent.controller.js';
import { protect, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  createParentSchema,
  parentSchema,
  patchFields,
  linkStudentSchema,
  idParamSchema,
  parentLinkParamsSchema,
} from '../utils/validators.js';

const router = Router();

router.use(protect);

// Parent self-service routes must precede /:id so the literal segment wins.
router.get('/me/children', authorize('parent'), controller.myChildren);
router.get('/me/report/:id', authorize('parent'), validate(idParamSchema, 'params'), controller.childReport);

router.get('/', authorize('admin'), controller.listParents);
router.post('/', authorize('admin'), validate(createParentSchema), controller.createParent);
router.get('/:id', authorize('admin'), validate(idParamSchema, 'params'), controller.getParent);
router.patch('/:id', authorize('admin'), validate(idParamSchema, 'params'), validate(patchFields(parentSchema)), controller.updateParent);
router.post('/:id/link', authorize('admin'), validate(idParamSchema, 'params'), validate(linkStudentSchema), controller.linkStudent);
router.delete('/:id/link/:studentId', authorize('admin'), validate(parentLinkParamsSchema, 'params'), controller.unlinkStudent);
router.delete('/:id', authorize('admin'), validate(idParamSchema, 'params'), controller.deactivateParent);

export default router;
