import { Router } from 'express';
import * as controller from '../controllers/student.controller.js';
import { protect, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  studentSchema,
  patchFields,
  transferSchema,
  idParamSchema,
} from '../utils/validators.js';

const router = Router();

router.use(protect);
router.get('/', controller.listStudents);
router.post('/', authorize('admin'), validate(studentSchema), controller.createStudent);
router.get('/:id/history', validate(idParamSchema, 'params'), controller.studentHistory);
router.get('/:id', validate(idParamSchema, 'params'), controller.getStudent);
router.patch('/:id/transfer', authorize('admin'), validate(transferSchema), controller.transferStudent);
router.patch('/:id', authorize('admin'), validate(patchFields(studentSchema)), controller.updateStudent);
router.delete('/:id', authorize('admin'), validate(idParamSchema, 'params'), controller.deactivateStudent);

export default router;
