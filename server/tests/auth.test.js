import request from 'supertest';
import { app, createUser, authAs, get, post } from './helpers.js';

describe('Authentication', () => {
  it('logs in with valid credentials and returns a JWT', async () => {
    const admin = await createUser({ name: 'Admin One', email: 'admin1@test.local', role: 'admin' });
    const response = await post('/api/auth/login', null).send({ email: admin.email, password: 'TestPass@12345' });

    expect(response.status).toBe(200);
    expect(response.body.data.token).toEqual(expect.any(String));
    expect(response.body.data.user.email).toBe(admin.email);
    expect(response.body.data.user.password).toBeUndefined();
  });

  it('rejects invalid credentials', async () => {
    const response = await request(app())
      .post('/api/auth/login')
      .send({ email: 'nobody@test.local', password: 'Wrong@123' });
    expect(response.status).toBe(401);
  });

  it('keeps existing accounts with older passwords able to sign in', async () => {
    const legacyUser = await createUser({
      name: 'Legacy Account',
      email: 'legacy-account@test.local',
      password: 'Legacy123',
    });

    const response = await post('/api/auth/login', null).send({
      email: legacyUser.email,
      password: 'Legacy123',
    });

    expect(response.status).toBe(200);
  });

  it('rejects requests without a token', async () => {
    const response = await request(app()).get('/api/auth/me');
    expect(response.status).toBe(401);
  });

  it('returns the current user for a valid token', async () => {
    const admin = await createUser({ name: 'Admin Two', email: 'admin2@test.local', role: 'admin' });
    const token = await authAs(admin);
    const response = await get('/api/auth/me', token);
    expect(response.status).toBe(200);
    expect(response.body.data.role).toBe('admin');
  });

  it('hashes passwords and supports password change', async () => {
    const admin = await createUser({ name: 'Admin Three', email: 'admin3@test.local', role: 'admin' });
    const token = await authAs(admin);
    const response = await post('/api/auth/change-password', token).send({
      currentPassword: 'TestPass@12345',
      newPassword: 'NewPassword@12345',
    });
    expect(response.status).toBe(200);
    const relogin = await request(app())
      .post('/api/auth/login')
      .send({ email: admin.email, password: 'NewPassword@12345' });
    expect(relogin.status).toBe(200);
  });

  it('rejects weak passwords during validation', async () => {
    const admin = await createUser({ name: 'Admin Four', email: 'admin4@test.local', role: 'admin' });
    const token = await authAs(admin);
    const response = await post('/api/users', token).send({
      name: 'Weak User',
      email: 'weak@test.local',
      password: '123',
      role: 'teacher',
    });
    expect(response.status).toBe(400);
    expect(response.body.error.details[0].field).toBe('password');
  });

  it('blocks non-admins from administrative routes', async () => {
    const teacher = await createUser({ name: 'Plain Teacher', email: 'plain@test.local', role: 'teacher' });
    const token = await authAs(teacher);
    const response = await get('/api/users', token);
    expect(response.status).toBe(403);
  });
});
