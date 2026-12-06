import { Router } from 'express';
import * as controller from '../controllers/media.controller.js';
import { isAdmin, protect } from '../middleware/auth.js';
import { uploadProfilePhoto } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { mediaTargetSchema } from '../utils/validators.js';

const router = Router();

router.use(protect, isAdmin);
router.post('/profile-photo', uploadProfilePhoto, validate(mediaTargetSchema), controller.uploadProfilePhoto);
router.delete('/profile-photo', validate(mediaTargetSchema), controller.deleteProfilePhoto);

export default router;
