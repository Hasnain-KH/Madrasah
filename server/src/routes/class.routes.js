import { Router } from 'express';
import * as controller from '../controllers/class.controller.js';
import { protect, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  classSchema,
  patchFields,
  addTeachersSchema,
  enrollStudentsSchema,
  idParamSchema,
} from '../utils/validators.js';

const router = Router();

router.use(protect, authorize('admin', 'teacher'));
router.get('/', controller.listClasses);
router.post('/', authorize('admin'), validate(classSchema), controller.createClass);
router.get('/:id/students', validate(idParamSchema, 'params'), controller.classStudents);
router.get('/:id/attendance', validate(idParamSchema, 'params'), controller.classAttendance);
router.get('/:id/progress', validate(idParamSchema, 'params'), controller.classProgress);
router.get('/:id', validate(idParamSchema, 'params'), controller.getClass);
router.patch('/:id', authorize('admin'), validate(patchFields(classSchema)), controller.updateClass);
router.delete('/:id', authorize('admin'), validate(idParamSchema, 'params'), controller.deactivateClass);
router.post('/:id/teachers', authorize('admin'), validate(addTeachersSchema), controller.addTeachers);
router.delete('/:id/teachers/:teacherId', authorize('admin'), controller.removeTeacher);
router.post('/:id/students', authorize('admin'), validate(enrollStudentsSchema), controller.enrollStudents);

export default router;
