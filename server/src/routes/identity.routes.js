import { Router } from 'express';
import * as controller from '../controllers/identity.controller.js';
import { protect, isAdmin, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { sensitiveLimiter } from '../middleware/rateLimiter.js';
import {
  certificateSchema,
  revokeCertificateSchema,
  idParamSchema,
  classIdParamSchema,
} from '../utils/validators.js';

const router = Router();

router.use(protect);
router.get('/id-cards/class/:classId', authorize('admin', 'teacher'), validate(classIdParamSchema, 'params'), controller.bulkIdCards);
router.get('/id-cards/:id/pdf', validate(idParamSchema, 'params'), controller.exportIdCardPdf);
router.get('/id-cards/:id', validate(idParamSchema, 'params'), controller.getStudentIdCard);
router.get('/certificates', controller.listCertificates);
router.post('/certificates', isAdmin, sensitiveLimiter, validate(certificateSchema), controller.issueCertificate);
router.get('/certificates/:id/pdf', validate(idParamSchema, 'params'), controller.exportCertificatePdf);
router.get('/certificates/:id', validate(idParamSchema, 'params'), controller.getCertificate);
router.post('/certificates/:id/reprint', isAdmin, validate(idParamSchema, 'params'), controller.reprintCertificate);
router.patch('/certificates/:id/revoke', isAdmin, validate(idParamSchema, 'params'), validate(revokeCertificateSchema), controller.revokeCertificate);

export default router;
