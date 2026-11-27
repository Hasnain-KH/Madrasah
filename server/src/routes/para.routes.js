import { Router } from 'express';
import * as controller from '../controllers/para.controller.js';
import { protect, isAdmin, isStaff, isTeacher } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  paraCompletionSchema,
  scheduleTestSchema,
  testResultSchema,
  idParamSchema,
} from '../utils/validators.js';

const router = Router();

router.use(protect);

// Completions
router.post('/completions', isStaff, validate(paraCompletionSchema), controller.createCompletion);
router.get('/completions', controller.listCompletions);
router.get('/completions/student/:id', validate(idParamSchema, 'params'), controller.studentCompletions);
router.get('/completions/:id', validate(idParamSchema, 'params'), controller.getCompletion);
router.post(
  '/completions/:id/schedule-test',
  isAdmin,
  validate(scheduleTestSchema),
  controller.scheduleTest,
);

// Tests
router.get('/tests', controller.listTests);
router.get('/tests/student/:id', validate(idParamSchema, 'params'), controller.studentTests);
router.get('/tests/:id', validate(idParamSchema, 'params'), controller.getTest);
router.post('/tests/:id/result', isTeacher, validate(testResultSchema), controller.submitResult);

export default router;
