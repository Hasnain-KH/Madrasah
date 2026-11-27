import { Router } from 'express';
import * as controller from '../controllers/attendance.controller.js';
import { protect, isStaff } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { attendanceSchema, bulkAttendanceSchema, idParamSchema } from '../utils/validators.js';

const router = Router();

router.use(protect);
router.post('/', isStaff, validate(attendanceSchema), controller.createAttendance);
router.post('/bulk', isStaff, validate(bulkAttendanceSchema), controller.bulkAttendance);
router.get('/today', controller.todayAttendance);
router.get('/summary', controller.attendanceSummary);
router.get('/student/:id', validate(idParamSchema, 'params'), controller.studentAttendance);
router.get('/', controller.listAttendance);
router.patch('/:id', isStaff, validate(idParamSchema, 'params'), controller.updateAttendance);

export default router;
