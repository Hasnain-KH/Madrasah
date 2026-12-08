import request from 'supertest';
import { User } from '../src/models/User.js';
import { Teacher } from '../src/models/Teacher.js';
import { Parent } from '../src/models/Parent.js';
import { Class } from '../src/models/Class.js';
import { Student } from '../src/models/Student.js';
import { StudentGuardian } from '../src/models/StudentGuardian.js';

export const app = () => global.__app__;

export async function createUser({ name, email, password = 'TestPass@12345', role = 'admin' }) {
  return User.create({ name, email, password, role });
}

export async function login(email, password = 'TestPass@12345') {
  const response = await request(app()).post('/api/auth/login').send({ email, password });
  if (response.status !== 200) {
    throw new Error(`Login failed for ${email}: ${JSON.stringify(response.body)}`);
  }
  return response.body.data.token;
}

export async function authAs(user, password = 'TestPass@12345') {
  return login(user.email, password);
}

export async function createTeacher({ name, email, employeeId, user, isExaminer = false, isActive = true }) {
  const teacherUser = user || (await createUser({ name, email, role: 'teacher' }));
  const teacher = await Teacher.create({
    user: teacherUser._id,
    name,
    email: email || teacherUser.email,
    employeeId,
    isExaminer,
    isActive,
  });
  teacherUser.profileRef = teacher._id;
  teacherUser.profileModel = 'Teacher';
  await teacherUser.save({ validateBeforeSave: false });
  return { teacher, user: teacherUser };
}

export async function createParentUser({ name, email }) {
  const user = await createUser({ name, email, role: 'parent' });
  const parent = await Parent.create({ user: user._id, name, email });
  user.profileRef = parent._id;
  user.profileModel = 'Parent';
  await user.save({ validateBeforeSave: false });
  return { parent, user };
}

export async function createClass({ name = 'Hifz', category = 'Hifz', academicYear = '2025/26', teachers = [] } = {}) {
  return Class.create({
    name,
    category,
    academicYear,
    teachers,
    createdBy: (await createUser({ name: 'Seeder', email: `seed-${Date.now()}-${Math.random()}@test.local` }))._id,
  });
}

export async function createStudent(overrides = {}) {
  return Student.create({
    admissionNumber: `ADM-${Math.floor(Math.random() * 1_000_000)}`,
    firstName: 'Test',
    lastName: 'Student',
    fatherName: 'Father Name',
    admissionDate: new Date(),
    createdBy: (await createUser({ name: 'Seeder', email: `seed2-${Date.now()}-${Math.random()}@test.local` }))._id,
    ...overrides,
  });
}

export async function linkGuardian(parent, student, relation = 'Father') {
  return StudentGuardian.create({ parent: parent._id, student: student._id, relation, isPrimary: true });
}

export function post(path, token) {
  return request(app()).post(path).set('Authorization', `Bearer ${token}`);
}

export function get(path, token) {
  return request(app()).get(path).set('Authorization', `Bearer ${token}`);
}

export function patch(path, token) {
  return request(app()).patch(path).set('Authorization', `Bearer ${token}`);
}

export function del(path, token) {
  return request(app()).delete(path).set('Authorization', `Bearer ${token}`);
}
