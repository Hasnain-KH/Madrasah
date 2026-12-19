import { randomBytes } from 'node:crypto';
import ExcelJS from 'exceljs';
import { User } from '../src/models/User.js';
import { AuditLog } from '../src/models/AuditLog.js';
import {
  patchFields,
  studentSchema,
  teacherSchema,
  parentSchema,
  classSchema,
  updateUserSchema,
  academicYearUpdateSchema,
  attendancePolicyUpdateSchema,
  calendarEventUpdateSchema,
  timetableEntryUpdateSchema,
  onlineSessionUpdateSchema,
  certificateSchema,
  draftSchema,
  restoreSchema,
} from '../src/utils/validators.js';

it('keeps omitted PATCH fields absent and validates evidence and confirmation records', () => {
  for (const schema of [
    ...[studentSchema, teacherSchema, parentSchema, classSchema].map(patchFields),
    updateUserSchema,
    academicYearUpdateSchema,
    attendancePolicyUpdateSchema,
    calendarEventUpdateSchema,
    timetableEntryUpdateSchema,
    onlineSessionUpdateSchema,
    draftSchema,
  ]) {
    expect(schema.parse({})).toStrictEqual({});
  }
  expect(patchFields(teacherSchema).parse({ name: '  Updated  ' })).toStrictEqual({ name: 'Updated' });
  expect(onlineSessionUpdateSchema.parse({ title: 'Review' })).toStrictEqual({ title: 'Review' });
  expect(onlineSessionUpdateSchema.parse({ participants: [] })).toStrictEqual({ participants: [] });
  expect(academicYearUpdateSchema.parse({ isClosed: false })).toStrictEqual({ isClosed: false });
  expect(certificateSchema.shape.evidence.parse({ paraNumber: 28 })).toEqual({ paraNumber: 28 });
  expect(restoreSchema.safeParse({ confirmation: '', reason: 'test only' }).success).toBe(false);
});

it('keeps passwords hashed, skips unchanged hashes, and refuses audit record rewrites', async () => {
  const value = randomBytes(22).toString('hex');
  const user = await User.create({
    name: 'Fixture',
    email: 'migration@example.test',
    role: 'teacher',
    password: value,
  });
  expect(await user.comparePassword(value)).toBe(true);
  const digest = user.password;
  user.name = 'Revised';
  await user.save();
  expect(user.password === digest).toBe(true);
  user.password = randomBytes(23).toString('hex');
  await user.save();
  expect(await user.comparePassword(value)).toBe(false);
  const audit = await AuditLog.create({ actor: user._id, action: 'FIXTURE_CREATED', resourceType: 'User' });
  audit.action = 'EDIT';
  await expect(audit.save()).rejects.toThrow('Audit logs are immutable');
  await expect(AuditLog.updateOne({ _id: audit._id }, { $set: { action: 'EDIT' } })).rejects.toThrow(
    'Audit logs are immutable',
  );
  expect((await AuditLog.findById(audit._id)).action).toBe('FIXTURE_CREATED');
});

it('round-trips the workbook and streaming reader used by the updated ExcelJS subtree', async () => {
  const { Readable } = await import('node:stream');
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Results');
  sheet.addRows([
    ['Student', 'Para'],
    ['Synthetic', 12],
  ]);
  const buffer = await workbook.xlsx.writeBuffer();
  const loaded = new ExcelJS.Workbook();
  await loaded.xlsx.load(buffer);
  expect(loaded.getWorksheet('Results').getCell('B2').value).toBe(12);
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(Readable.from([buffer]));
  const rows = [];
  for await (const tab of reader) for await (const row of tab) rows.push(row.getCell(2).value);
  expect(rows).toEqual(['Para', 12]);
});
