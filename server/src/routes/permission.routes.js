import { Router } from 'express';
import * as controller from '../controllers/permission.controller.js';
import { protect, isStaff, isAdmin } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  permissionSchema,
  permissionDecisionSchema,
  idParamSchema,
} from '../utils/validators.js';

const router = Router();

router.use(protect);
router.post('/', isStaff, validate(permissionSchema), controller.createPermission);
router.get('/student/:id', validate(idParamSchema, 'params'), controller.studentPermissions);
router.get('/', controller.listPermissions);
router.get('/:id', validate(idParamSchema, 'params'), controller.getPermission);
router.patch('/:id/decision', isAdmin, validate(permissionDecisionSchema), controller.decidePermission);

export default router;
