import { createUser, authAs, createTeacher, createStudent, get, post, patch } from './helpers.js';

describe('Dynamic class management', () => {
  it('creates a class, assigns teachers and enrolls students end to end', async () => {
    const admin = await createUser({ name: 'Admin', email: 'c-admin@test.local', role: 'admin' });
    const token = await authAs(admin);

    const created = await post('/api/classes', token).send({
      name: 'Tajweed',
      description: 'Tajweed improvement class',
      category: 'Tajweed',
      academicYear: '2026/27',
    });
    expect(created.status).toBe(201);
    const classId = String(created.body.data._id);

    const { teacher } = await createTeacher({ name: 'Class Teacher', email: 'ct@test.local', employeeId: 'CT-1' });
    const added = await post(`/api/classes/${classId}/teachers`, token).send({ teachers: [String(teacher._id)] });
    expect(added.status).toBe(200);
    expect(added.body.data.teachers).toHaveLength(1);

    const studentA = await createStudent({ firstName: 'Enrolled', admissionNumber: 'ENR-1' });
    const studentB = await createStudent({ firstName: 'AlsoEnrolled', admissionNumber: 'ENR-2' });
    const enrolled = await post(`/api/classes/${classId}/students`, token).send({
      students: [String(studentA._id), String(studentB._id)],
      assignedTeacher: String(teacher._id),
    });
    expect(enrolled.status).toBe(200);
    expect(enrolled.body.data.enrolled).toBe(2);

    const list = await get(`/api/classes/${classId}/students`, token);
    expect(list.body.data).toHaveLength(2);

    const classInfo = await get(`/api/classes/${classId}`, token);
    expect(classInfo.body.data.students).toHaveLength(2);
  });

  it('rejects duplicate class names in the same academic year', async () => {
    const admin = await createUser({ name: 'Admin', email: 'c-admin2@test.local', role: 'admin' });
    const token = await authAs(admin);
    const payload = { name: 'Nazra', category: 'Nazra', academicYear: '2025/26' };
    expect((await post('/api/classes', token).send(payload)).status).toBe(201);
    expect((await post('/api/classes', token).send(payload)).status).toBe(409);
  });

  it('blocks teachers from mutating classes', async () => {
    const { user } = await createTeacher({ name: 'T', email: 'mutate@test.local', employeeId: 'M-1' });
    const token = await authAs(user);
    const response = await post('/api/classes', token).send({ name: 'X', category: 'Y' });
    expect(response.status).toBe(403);
  });
});
