import { Router } from 'express';
import * as controller from '../controllers/teacher.controller.js';
import { protect, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  createTeacherSchema,
  teacherSchema,
  patchFields,
  idParamSchema,
} from '../utils/validators.js';

const router = Router();

router.use(protect);
router.get('/', authorize('admin', 'teacher'), controller.listTeachers);
router.post('/', authorize('admin'), validate(createTeacherSchema), controller.createTeacher);
router.get('/:id/students', authorize('admin', 'teacher'), validate(idParamSchema, 'params'), controller.teacherStudents);
router.get('/:id', authorize('admin', 'teacher'), validate(idParamSchema, 'params'), controller.getTeacher);
router.patch('/:id', authorize('admin'), validate(patchFields(teacherSchema)), controller.updateTeacher);
router.delete('/:id', authorize('admin'), validate(idParamSchema, 'params'), controller.deactivateTeacher);

export default router;
