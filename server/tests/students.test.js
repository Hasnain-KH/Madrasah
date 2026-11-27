import {
  app,
  createUser,
  authAs,
  createTeacher,
  createParentUser,
  createClass,
  createStudent,
  linkGuardian,
  get,
  post,
  patch,
} from './helpers.js';

describe('Student management and access control', () => {
  it('creates a student with validation and rejects duplicate admission numbers', async () => {
    const admin = await createUser({ name: 'Admin', email: 's-admin@test.local', role: 'admin' });
    const token = await authAs(admin);
    const classDoc = await createClass();

    const created = await post('/api/students', token).send({
      admissionNumber: 'ADM-2001',
      firstName: 'Ahmed',
      lastName: 'Khan',
      fatherName: 'Khan Sahib',
      currentClass: String(classDoc._id),
    });
    expect(created.status).toBe(201);
    expect(created.body.data.fullName).toBe('Ahmed Khan');

    const duplicate = await post('/api/students', token).send({
      admissionNumber: 'ADM-2001',
      firstName: 'Other',
      lastName: 'Student',
      fatherName: 'Father',
    });
    expect(duplicate.status).toBe(409);

    const invalid = await post('/api/students', token).send({ firstName: 'No', lastName: 'Name' });
    expect(invalid.status).toBe(400);
  });

  it('searches by name and admission number', async () => {
    const admin = await createUser({ name: 'Admin', email: 's-admin2@test.local', role: 'admin' });
    const token = await authAs(admin);
    await createStudent({ firstName: 'Searchable', lastName: 'One', admissionNumber: 'ADM-777' });
    await createStudent({ firstName: 'Other', lastName: 'Two', admissionNumber: 'ADM-888' });

    const byName = await get('/api/students?search=Searchable', token);
    expect(byName.status).toBe(200);
    expect(byName.body.data).toHaveLength(1);

    const byAdmission = await get('/api/students?search=ADM-888', token);
    expect(byAdmission.body.data).toHaveLength(1);
    expect(byAdmission.body.data[0].firstName).toBe('Other');
  });

  it('limits teachers to their assigned students', async () => {
    const admin = await createUser({ name: 'Admin', email: 's-admin3@test.local', role: 'admin' });
    const adminToken = await authAs(admin);
    const { teacher, user: teacherUser } = await createTeacher({ name: 'Teacher A', email: 'ta@test.local', employeeId: 'TA-1' });
    const { teacher: otherTeacher } = await createTeacher({ name: 'Teacher B', email: 'tb@test.local', employeeId: 'TB-1' });

    const mine = await createStudent({ firstName: 'Mine', assignedTeacher: teacher._id });
    const theirs = await createStudent({ firstName: 'Theirs', assignedTeacher: otherTeacher._id });

    const token = await authAs(teacherUser);
    const list = await get('/api/students', token);
    expect(list.status).toBe(200);
    expect(list.body.data.map((item) => String(item._id))).toContain(String(mine._id));
    expect(list.body.data.map((item) => String(item._id))).not.toContain(String(theirs._id));

    const detail = await get(`/api/students/${theirs._id}`, token);
    expect(detail.status).toBe(403);

    const adminDetail = await get(`/api/students/${theirs._id}`, adminToken);
    expect(adminDetail.status).toBe(200);
  });

  it('limits parents to explicitly linked students', async () => {
    const { teacher } = await createTeacher({ name: 'Teacher C', email: 'tc@test.local', employeeId: 'TC-1' });
    const { parent, user: parentUser } = await createParentUser({ name: 'Parent', email: 'p@test.local' });
    const child = await createStudent({ firstName: 'Child', assignedTeacher: teacher._id });
    const stranger = await createStudent({ firstName: 'Stranger', assignedTeacher: teacher._id });
    await linkGuardian(parent, child);

    const token = await authAs(parentUser);
    expect((await get('/api/parents/me/children', token)).body.data).toHaveLength(1);
    expect((await get(`/api/students/${child._id}`, token)).status).toBe(200);
    expect((await get(`/api/students/${stranger._id}`, token)).status).toBe(403);
  });

  it('preserves history across class transfers', async () => {
    const admin = await createUser({ name: 'Admin', email: 's-admin4@test.local', role: 'admin' });
    const token = await authAs(admin);
    const oldClass = await createClass({ name: 'OldClass', category: 'Nazra' });
    const newClass = await createClass({ name: 'NewClass', category: 'Hifz' });
    const student = await createStudent({ currentClass: oldClass._id });

    const transfer = await patch(`/api/students/${student._id}/transfer`, token).send({
      classId: String(newClass._id),
    });
    expect(transfer.status).toBe(200);
    expect(String(transfer.body.data.currentClass)).toBe(String(newClass._id));

    const history = await get(`/api/students/${student._id}/history`, token);
    expect(history.status).toBe(200);
    expect(String(history.body.data.student.currentClass)).toBe(String(newClass._id));
  });
});
