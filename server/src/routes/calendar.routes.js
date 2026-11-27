import { Router } from 'express';
import * as controller from '../controllers/calendar.controller.js';
import { protect, isAdmin } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  calendarEventSchema,
  calendarEventUpdateSchema,
  cancelSessionSchema,
  idParamSchema,
} from '../utils/validators.js';

const router = Router();

router.use(protect);
router.get('/', controller.listCalendarEvents);
router.get('/upcoming', controller.upcomingCalendarEvents);
router.get('/export/pdf', controller.exportCalendarPdf);
router.post('/', isAdmin, validate(calendarEventSchema), controller.createCalendarEvent);
router.get('/:id', controller.getCalendarEvent);
router.patch('/:id', isAdmin, validate(idParamSchema, 'params'), validate(calendarEventUpdateSchema), controller.updateCalendarEvent);
router.post('/:id/cancel', isAdmin, validate(idParamSchema, 'params'), validate(cancelSessionSchema), controller.cancelCalendarEvent);

export default router;
