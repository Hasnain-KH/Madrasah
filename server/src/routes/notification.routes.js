import { Router } from 'express';
import * as controller from '../controllers/notification.controller.js';
import { protect } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParamSchema } from '../utils/validators.js';

const router = Router();

router.use(protect);
router.get('/unread-count', controller.unreadCount);
router.patch('/read-all', controller.markAllRead);
router.get('/', controller.listNotifications);
router.patch('/:id', validate(idParamSchema, 'params'), controller.markRead);

export default router;
