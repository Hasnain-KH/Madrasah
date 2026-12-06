import multer from 'multer';
import { badRequest } from '../utils/apiError.js';
import { MAX_PROFILE_PHOTO_BYTES, PROFILE_PHOTO_MIME_TYPES } from '../services/cloudinary.service.js';

// Files stay in memory only. No original filename or client-supplied path is
// ever used to create the remote public ID.
const parser = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PROFILE_PHOTO_BYTES,
    files: 1,
    fields: 6,
    parts: 8,
  },
  fileFilter(_req, file, callback) {
    if (!PROFILE_PHOTO_MIME_TYPES.includes(file.mimetype)) {
      return callback(badRequest('Unsupported image format. Use JPEG, PNG or WebP.'));
    }
    return callback(null, true);
  },
});

export function uploadProfilePhoto(req, res, next) {
  return parser.single('file')(req, res, (error) => {
    if (!error) return next();
    if (error?.isOperational) return next(error);
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      return next(badRequest('Image is too large. Maximum size is 2 MB.'));
    }
    return next(badRequest('Invalid image upload.'));
  });
}
