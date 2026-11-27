import { createUser, authAs, createTeacher, createClass, createStudent, get, post, patch } from './helpers.js';

describe('Attendance', () => {
  it('records attendance and prevents duplicates for the same student and date', async () => {
    const admin = await createUser({ name: 'Admin', email: 'a-admin@test.local', role: 'admin' });
    const token = await authAs(admin);
    const student = await createStudent({ admissionNumber: 'ATT-1' });

    const first = await post('/api/attendance', token).send({
      student: String(student._id),
      date: '2026-01-15',
      status: 'present',
    });
    expect(first.status).toBe(201);

    const duplicate = await post('/api/attendance', token).send({
      student: String(student._id),
      date: '2026-01-15',
      status: 'absent',
    });
    expect(duplicate.status).toBe(409);
  });

  it('marks bulk attendance idempotently and computes percentages', async () => {
    const { teacher, user } = await createTeacher({ name: 'AttTeacher', email: 'att-t@test.local', employeeId: 'ATT-T' });
    const token = await authAs(user);
    const classDoc = await createClass({ name: 'BulkClass', teachers: [teacher._id] });
    const s1 = await createStudent({ firstName: 'S1', currentClass: classDoc._id, assignedTeacher: teacher._id });
    const s2 = await createStudent({ firstName: 'S2', currentClass: classDoc._id, assignedTeacher: teacher._id });

    const payload = {
      date: '2026-02-01',
      classId: String(classDoc._id),
      entries: [
        { student: String(s1._id), status: 'present' },
        { student: String(s2._id), status: 'absent' },
      ],
    };
    const first = await post('/api/attendance/bulk', token).send(payload);
    expect(first.status).toBe(201);
    expect(first.body.data.inserted).toBe(2);

    const second = await post('/api/attendance/bulk', token).send(payload);
    expect(second.body.data.inserted).toBe(0);

    const summary = await get('/api/attendance/summary?year=2026&month=2', token);
    expect(summary.status).toBe(200);
    expect(summary.body.data.total).toBe(2);
    expect(summary.body.data.percentage).toBe(50);

    const history = await get(`/api/attendance/student/${s1._id}`, token);
    expect(history.body.data.records).toHaveLength(1);
  });

  it('allows teachers to correct attendance they can access', async () => {
    const { teacher, user } = await createTeacher({ name: 'CorrTeacher', email: 'corr@test.local', employeeId: 'CORR-1' });
    const token = await authAs(user);
    const student = await createStudent({ assignedTeacher: teacher._id });
    const created = await post('/api/attendance', token).send({
      student: String(student._id),
      date: '2026-03-10',
      status: 'late',
    });
    const updated = await patch(`/api/attendance/${created.body.data._id}`, token).send({ status: 'present' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.status).toBe('present');
  });
});
