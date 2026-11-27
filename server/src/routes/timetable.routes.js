import { Router } from 'express';
import * as controller from '../controllers/timetable.controller.js';
import { protect, isAdmin } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  timetableEntrySchema,
  timetableEntryUpdateSchema,
  idParamSchema,
} from '../utils/validators.js';

const router = Router();

router.use(protect);
router.get('/', controller.listTimetable);
router.get('/upcoming', controller.upcomingTimetable);
router.get('/export/pdf', controller.exportTimetablePdf);
router.post('/', isAdmin, validate(timetableEntrySchema), controller.createTimetable);
router.patch('/:id', isAdmin, validate(idParamSchema, 'params'), validate(timetableEntryUpdateSchema), controller.updateTimetable);
router.delete('/:id', isAdmin, validate(idParamSchema, 'params'), controller.deleteTimetable);

export default router;
