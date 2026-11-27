import { Router } from 'express';
import * as controller from '../controllers/communication.controller.js';
import { protect, isAdmin } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  conversationStartSchema,
  conversationStatusSchema,
  messageSchema,
  reportMessageSchema,
  resolveReportSchema,
  conversationMessageParamsSchema,
  messageReportParamsSchema,
  idParamSchema,
} from '../utils/validators.js';

const router = Router();

router.use(protect);
router.get('/', controller.listConversations);
router.post('/', validate(conversationStartSchema), controller.startConversation);
router.get('/summary', controller.communicationSummary);
router.get('/reports', isAdmin, controller.listReportedMessages);
router.patch('/reports/:messageId/:reportId', isAdmin, validate(messageReportParamsSchema, 'params'), validate(resolveReportSchema), controller.resolveMessageReport);
router.get('/:id/messages', validate(idParamSchema, 'params'), controller.listMessages);
router.post('/:id/messages', validate(idParamSchema, 'params'), validate(messageSchema), controller.sendMessage);
router.post('/:id/messages/:messageId/report', validate(conversationMessageParamsSchema, 'params'), validate(reportMessageSchema), controller.reportMessage);
router.patch('/:id/status', isAdmin, validate(idParamSchema, 'params'), validate(conversationStatusSchema), controller.setConversationStatus);

export default router;
