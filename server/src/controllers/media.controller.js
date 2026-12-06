import { Student } from '../models/Student.js';
import { Teacher } from '../models/Teacher.js';
import { recordAudit } from '../services/audit.service.js';
import {
  deleteProfilePhoto as destroyCloudinaryPhoto,
  uploadProfilePhoto as storeCloudinaryPhoto,
} from '../services/cloudinary.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { badRequest } from '../utils/apiError.js';
import { sendSuccess } from '../utils/http.js';
import { withResolvedPhoto } from '../utils/photo.js';
import { getAccessibleStudent, requireAccessibleTeacher } from '../utils/scope.js';

async function loadTarget(req, resourceType, resourceId) {
  if (resourceType === 'student') {
    return {
      model: Student,
      resourceType: 'Student',
      record: await getAccessibleStudent(req, resourceId),
    };
  }
  if (resourceType === 'teacher') {
    return {
      model: Teacher,
      resourceType: 'Teacher',
      record: await requireAccessibleTeacher(req, resourceId),
    };
  }
  throw badRequest('Unsupported photo target.');
}

export const uploadProfilePhoto = asyncHandler(async (req, res) => {
  if (!req.file) throw badRequest('An image file is required.');

  const { resourceType, resourceId } = req.body;
  const { model, resourceType: auditType, record } = await loadTarget(req, resourceType, resourceId);

  const uploaded = await storeCloudinaryPhoto({
    buffer: req.file.buffer,
    mimeType: req.file.mimetype,
    resourceType,
    resourceId,
  });

  let updated;
  try {
    updated = await model.findByIdAndUpdate(
      resourceId,
      {
        photoProvider: 'cloudinary',
        photoPublicId: uploaded.publicId,
        photoFormat: uploaded.format,
        // Clearing the legacy value prevents an old external photo from being
        // rendered after a new private photo has been uploaded.
        photoUrl: '',
      },
      { new: true, runValidators: true },
    ).lean();
  } catch (error) {
    // Upload succeeded but the record was not updated: avoid leaving an orphan.
    await destroyCloudinaryPhoto(uploaded.publicId).catch(() => {});
    throw error;
  }

  // Best effort: replacement succeeded, so an old asset must not block it.
  if (record.photoPublicId && record.photoPublicId !== uploaded.publicId) {
    await destroyCloudinaryPhoto(record.photoPublicId).catch(() => {});
  }

  await recordAudit({
    req,
    action: 'PROFILE_PHOTO_UPLOADED',
    resourceType: auditType,
    resourceId,
  });
  return sendSuccess(res, withResolvedPhoto(updated));
});

export const deleteProfilePhoto = asyncHandler(async (req, res) => {
  const { resourceType, resourceId } = req.body;
  const { model, resourceType: auditType, record } = await loadTarget(req, resourceType, resourceId);

  if (record.photoProvider === 'cloudinary' && record.photoPublicId) {
    await destroyCloudinaryPhoto(record.photoPublicId);
  }

  const updated = await model.findByIdAndUpdate(
    resourceId,
    {
      $unset: { photoProvider: '', photoPublicId: '', photoFormat: '' },
      photoUrl: '',
    },
    { new: true },
  ).lean();

  await recordAudit({
    req,
    action: 'PROFILE_PHOTO_DELETED',
    resourceType: auditType,
    resourceId,
  });
  return sendSuccess(res, withResolvedPhoto(updated));
});
