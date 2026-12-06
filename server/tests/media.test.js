import { jest } from '@jest/globals';
import request from 'supertest';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../src/config/env.js';
import { Student } from '../src/models/Student.js';
import { Teacher } from '../src/models/Teacher.js';
import { MAX_PROFILE_PHOTO_BYTES } from '../src/services/cloudinary.service.js';
import {
  app,
  authAs,
  createStudent,
  createTeacher,
  createUser,
  get,
  post,
} from './helpers.js';

const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const pngBuffer = () => Buffer.from(PNG_BASE64, 'base64');

function attachPng(req, { buffer = pngBuffer(), contentType = 'image/png' } = {}) {
  return req.attach('file', buffer, { filename: 'photo.png', contentType });
}

describe('Private profile photo media API', () => {
  let uploadMock;
  let destroyMock;
  let signedUrlMock;

  beforeEach(() => {
    env.cloudinary.cloudName = 'test-cloud';
    env.cloudinary.apiKey = 'test-api-key';
    env.cloudinary.apiSecret = 'test-api-secret-not-real';

    uploadMock = jest.fn(async (_buffer, options) => ({
      public_id: options.public_id,
      format: 'png',
    }));
    destroyMock = jest.fn().mockResolvedValue({ result: 'ok' });
    signedUrlMock = jest.fn().mockReturnValue('https://signed.example/private-photo');

    cloudinary.uploader.upload = uploadMock;
    cloudinary.uploader.destroy = destroyMock;
    cloudinary.utils.private_download_url = signedUrlMock;
  });

  afterEach(() => {
    env.cloudinary.cloudName = '';
    env.cloudinary.apiKey = '';
    env.cloudinary.apiSecret = '';
  });

  it('requires an admin and rejects missing, unsupported and fake images', async () => {
    const student = await createStudent();
    const target = { resourceType: 'student', resourceId: String(student._id) };

    const teacherUser = await createUser({ name: 'Teacher', email: 'media-teacher@test.local', role: 'teacher' });
    const teacherToken = await authAs(teacherUser);
    const forbidden = await attachPng(post('/api/media/profile-photo', teacherToken).field('resourceType', target.resourceType).field('resourceId', target.resourceId));
    expect(forbidden.status).toBe(403);

    const admin = await createUser({ name: 'Media Admin', email: 'media-admin@test.local', role: 'admin' });
    const token = await authAs(admin);

    const missing = await post('/api/media/profile-photo', token).field('resourceType', target.resourceType).field('resourceId', target.resourceId);
    expect(missing.status).toBe(400);

    const wrongMime = await attachPng(post('/api/media/profile-photo', token), {
      buffer: Buffer.from('plain text'),
      contentType: 'text/plain',
    }).field('resourceType', target.resourceType).field('resourceId', target.resourceId);
    expect(wrongMime.status).toBe(400);

    const fakeImage = await attachPng(post('/api/media/profile-photo', token), {
      buffer: Buffer.from('this is not really a png file'),
    }).field('resourceType', target.resourceType).field('resourceId', target.resourceId);
    expect(fakeImage.status).toBe(400);

    const tooLarge = await attachPng(post('/api/media/profile-photo', token), {
      buffer: Buffer.alloc(MAX_PROFILE_PHOTO_BYTES + 1, 0xff),
    }).field('resourceType', target.resourceType).field('resourceId', target.resourceId);
    expect(tooLarge.status).toBe(400);

    expect(uploadMock).not.toHaveBeenCalled();
  });

  it('stores only a server-generated public ID and returns a short-lived signed URL', async () => {
    const admin = await createUser({ name: 'Media Admin 2', email: 'media-admin2@test.local', role: 'admin' });
    const token = await authAs(admin);
    const student = await createStudent({ photoUrl: 'https://legacy.example/old.png' });

    const response = await attachPng(post('/api/media/profile-photo', token)
      .field('resourceType', 'student')
      .field('resourceId', String(student._id))
      .field('photoUrl', 'https://attacker.example/remote.png'));

    expect(response.status).toBe(200);
    expect(response.body.data.photoUrl).toBe('https://signed.example/private-photo');
    expect(uploadMock).toHaveBeenCalledTimes(1);

    const [uploadedBuffer, options] = uploadMock.mock.calls[0];
    expect(Buffer.isBuffer(uploadedBuffer)).toBe(true);
    expect(options.type).toBe('authenticated');
    expect(options.resource_type).toBe('image');
    expect(options.allowed_formats).toEqual(['png']);
    expect(options.public_id).toMatch(/^madrasa\/(production|development)\/student\/[0-9a-f]{24}\/[0-9a-f-]{36}$/i);
    expect(signedUrlMock).toHaveBeenCalledWith(
      options.public_id,
      'png',
      expect.objectContaining({ type: 'authenticated', expires_at: expect.any(Number) }),
    );

    const saved = await Student.findById(student._id).lean();
    expect(saved.photoProvider).toBe('cloudinary');
    expect(saved.photoPublicId).toBe(options.public_id);
    expect(saved.photoFormat).toBe('png');
    expect(saved.photoUrl).toBe('');

    expect(JSON.stringify(response.body)).not.toContain(env.cloudinary.apiSecret);
  });

  it('returns 503 without Cloudinary config while health stays available', async () => {
    env.cloudinary.cloudName = '';
    env.cloudinary.apiKey = '';
    env.cloudinary.apiSecret = '';

    const admin = await createUser({ name: 'Media Admin 3', email: 'media-admin3@test.local', role: 'admin' });
    const token = await authAs(admin);
    const student = await createStudent();

    const response = await attachPng(post('/api/media/profile-photo', token)
      .field('resourceType', 'student')
      .field('resourceId', String(student._id)));

    expect(response.status).toBe(503);
    expect((await get('/api/health', token)).status).toBe(200);
    expect(uploadMock).not.toHaveBeenCalled();
  });

  it('does not change the record when Cloudinary upload fails', async () => {
    uploadMock.mockRejectedValueOnce(new Error('provider unavailable'));

    const admin = await createUser({ name: 'Media Admin 4', email: 'media-admin4@test.local', role: 'admin' });
    const token = await authAs(admin);
    const student = await createStudent({ photoUrl: 'https://legacy.example/keep.png' });

    const response = await attachPng(post('/api/media/profile-photo', token)
      .field('resourceType', 'student')
      .field('resourceId', String(student._id)));

    expect(response.status).toBe(503);
    const saved = await Student.findById(student._id).lean();
    expect(saved.photoProvider).toBeUndefined();
    expect(saved.photoPublicId).toBeUndefined();
    expect(saved.photoUrl).toBe('https://legacy.example/keep.png');
  });

  it('deletes a teacher photo from Cloudinary and clears the record', async () => {
    const admin = await createUser({ name: 'Media Admin 5', email: 'media-admin5@test.local', role: 'admin' });
    const token = await authAs(admin);
    const { teacher } = await createTeacher({ name: 'Photo Teacher', email: 'photo-teacher@test.local', employeeId: 'MEDIA-T1' });

    const uploaded = await attachPng(post('/api/media/profile-photo', token)
      .field('resourceType', 'teacher')
      .field('resourceId', String(teacher._id)));
    expect(uploaded.status).toBe(200);

    const saved = await Teacher.findById(teacher._id).lean();
    const response = await request(app())
      .delete('/api/media/profile-photo')
      .set('Authorization', `Bearer ${token}`)
      .send({ resourceType: 'teacher', resourceId: String(teacher._id) });

    expect(response.status).toBe(200);
    expect(destroyMock).toHaveBeenCalledWith(
      saved.photoPublicId,
      expect.objectContaining({ type: 'authenticated', resource_type: 'image' }),
    );

    const after = await Teacher.findById(teacher._id).lean();
    expect(after.photoProvider).toBeUndefined();
    expect(after.photoPublicId).toBeUndefined();
    expect(after.photoFormat).toBeUndefined();
    expect(after.photoUrl).toBe('');
  });

  it('rejects manipulated public IDs before calling Cloudinary', async () => {
    const admin = await createUser({ name: 'Media Admin 6', email: 'media-admin6@test.local', role: 'admin' });
    const token = await authAs(admin);
    const student = await createStudent({
      photoProvider: 'cloudinary',
      photoPublicId: '../../other-account/secret',
      photoFormat: 'png',
      photoUrl: '',
    });

    const response = await request(app())
      .delete('/api/media/profile-photo')
      .set('Authorization', `Bearer ${token}`)
      .send({ resourceType: 'student', resourceId: String(student._id) });

    expect(response.status).toBe(400);
    expect(destroyMock).not.toHaveBeenCalled();
    const saved = await Student.findById(student._id).lean();
    expect(saved.photoPublicId).toBe('../../other-account/secret');
  });
});
