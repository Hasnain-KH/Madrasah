import request from 'supertest';
import { app, createUser, authAs, createTeacher, createStudent, get, post } from './helpers.js';

describe('Security, validation and error handling', () => {
  it('rejects malformed tokens and unknown routes consistently', async () => {
    const badToken = await request(app()).get('/api/auth/me').set('Authorization', 'Bearer not-a-token');
    expect(badToken.status).toBe(401);
    expect(badToken.body.success).toBe(false);

    const admin = await createUser({ name: 'Admin', email: 'sec-admin@test.local', role: 'admin' });
    const token = await authAs(admin);
    const unknown = await get('/api/does-not-exist', token);
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.message).toMatch(/not found/i);
  });

  it('returns field-level validation details', async () => {
    const admin = await createUser({ name: 'Admin', email: 'sec-admin2@test.local', role: 'admin' });
    const token = await authAs(admin);
    const response = await post('/api/classes', token).send({ name: 'OnlyName' });
    expect(response.status).toBe(400);
    expect(response.body.error.details).toEqual(expect.arrayContaining([
      expect.objectContaining({ field: 'category' }),
    ]));
  });

  it('prevents parents from creating academic records', async () => {
    const { User } = await import('../src/models/User.js');
    const { Parent } = await import('../src/models/Parent.js');
    const user = await User.create({ name: 'Parent', email: 'sec-parent@test.local', password: 'TestPass@12345', role: 'parent' });
    await Parent.create({ name: 'Parent', user: user._id, email: 'sec-parent@test.local' });
    const token = await authAs(user);
    expect((await post('/api/reports', token).send({ student: 'x', subject: 'Quran' })).status).toBe(403);
    expect((await post('/api/attendance', token).send({ student: 'x', status: 'present' })).status).toBe(403);
    expect((await post('/api/para/completions', token).send({ student: 'x', paraNumber: 1 })).status).toBe(403);
  });

  it('does not leak other teachers’ students through attendance or reports', async () => {
    const { teacher: t1, user: u1 } = await createTeacher({ name: 'T1', email: 'sec-t1@test.local', employeeId: 'S-T1' });
    const { teacher: t2 } = await createTeacher({ name: 'T2', email: 'sec-t2@test.local', employeeId: 'S-T2' });
    const student = await createStudent({ firstName: 'Private', assignedTeacher: t2._id });
    const token = await authAs(u1);

    const attendance = await get('/api/attendance', token);
    expect(attendance.body.data).toHaveLength(0);
    const reports = await get('/api/reports', token);
    expect(reports.body.data).toHaveLength(0);
    const detail = await get(`/api/students/${student._id}`, token);
    expect(detail.status).toBe(403);
  });
});
