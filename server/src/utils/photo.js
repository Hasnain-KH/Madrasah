import { buildPrivatePhotoUrl } from '../services/cloudinary.service.js';

// Cloudinary-backed records never store a delivery URL: signed URLs expire and
// must be regenerated for the authorised caller. Legacy photoUrl values are
// returned untouched so existing records keep rendering exactly as before.
export function resolvePhotoUrl(record) {
  if (!record) return record;
  const source = typeof record.toObject === 'function' ? record.toObject() : record;

  if (source.photoProvider === 'cloudinary' && source.photoPublicId) {
    return buildPrivatePhotoUrl({ publicId: source.photoPublicId, format: source.photoFormat });
  }
  return source.photoUrl || null;
}

export function withResolvedPhoto(record) {
  if (!record) return record;
  const plain = typeof record.toObject === 'function' ? record.toObject() : { ...record };
  return { ...plain, photoUrl: resolvePhotoUrl(record) };
}

export function withResolvedPhotos(records) {
  if (!Array.isArray(records)) return records;
  return records.map((record) => withResolvedPhoto(record));
}
