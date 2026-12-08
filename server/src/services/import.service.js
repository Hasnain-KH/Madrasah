import { Readable } from 'node:stream';
import ExcelJS from 'exceljs';
import { Class } from '../models/Class.js';
import { Parent } from '../models/Parent.js';
import { Student } from '../models/Student.js';
import { Teacher } from '../models/Teacher.js';
import { User } from '../models/User.js';
import { studentSchema, teacherSchema } from '../utils/validators.js';
import { badRequest, conflict } from '../utils/apiError.js';

const MAX_FILE_BYTES = 1_500_000;
const MAX_ROWS = 1000;

const templates = {
  students: [
    ['admissionNumber', 'firstName', 'lastName', 'fatherName', 'dateOfBirth', 'gender', 'contactNumber', 'guardianName', 'guardianPhone', 'address', 'className', 'educationalLevel'],
    ['ADM-1001', 'Ahmed', 'Khan', 'Mohammad Khan', '2015-04-12', 'male', '03001234567', 'Mother', '03007654321', 'City', 'Hifz 1', 'Hifz'],
  ],
  teachers: [
    ['employeeId', 'name', 'email', 'phone', 'specialization', 'qualifications', 'joiningDate', 'address'],
    ['T-101', 'Teacher Name', 'teacher@example.org', '03001234567', 'Quran', 'BA', '2024-01-01', 'City'],
  ],
  parents: [
    ['name', 'email', 'phone', 'relation', 'address', 'occupation'],
    ['Parent Name', 'parent@example.org', '03001234567', 'Father', 'City', 'Engineer'],
  ],
};

function normalizeHeader(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s_\-/]+/g, '');
}

function cellText(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object' && 'text' in value) return String(value.text).trim();
  if (typeof value === 'object' && 'hyperlink' in value) return String(value.hyperlink).trim();
  return String(value).trim();
}

function keyOf(value) {
  return String(value ?? '').trim().toLowerCase();
}

function issue(rowNumber, field, message) {
  return { row: rowNumber, field, message };
}

function stripUnsafeFields(payload, fields) {
  for (const field of fields) delete payload[field];
  return payload;
}

function validateStudents(rows) {
  const errors = [];
  const clean = [];
  const seen = new Set();

  for (const { rowNumber, values } of rows) {
    const payload = stripUnsafeFields({ ...values }, [
      'userId', 'assignedTeacher', 'currentClass', 'enrollmentStatus', 'photoUrl', 'isActive',
    ]);
    const className = payload.className;
    delete payload.className;
    const parsed = studentSchema.safeParse(payload);
    if (!parsed.success) {
      parsed.error.issues.forEach((item) => errors.push(issue(rowNumber, item.path.join('.') || 'row', item.message)));
      continue;
    }
    const key = keyOf(parsed.data.admissionNumber);
    if (seen.has(key)) {
      errors.push(issue(rowNumber, 'admissionNumber', 'Duplicate admission number in this file'));
      continue;
    }
    seen.add(key);
    clean.push({ rowNumber, data: { ...parsed.data, enrollmentStatus: 'active', className } });
  }
  return { clean, errors };
}

function validateTeachers(rows) {
  const errors = [];
  const clean = [];
  const seen = new Set();

  for (const { rowNumber, values } of rows) {
    const payload = stripUnsafeFields({ ...values }, ['userId', 'isExaminer', 'isActive', 'role', 'password']);
    const parsed = teacherSchema.safeParse(payload);
    if (!parsed.success) {
      parsed.error.issues.forEach((item) => errors.push(issue(rowNumber, item.path.join('.') || 'row', item.message)));
      continue;
    }
    const key = keyOf(parsed.data.employeeId);
    if (seen.has(key)) {
      errors.push(issue(rowNumber, 'employeeId', 'Duplicate employee id in this file'));
      continue;
    }
    seen.add(key);
    clean.push({ rowNumber, data: { ...parsed.data, isExaminer: false, isActive: true, userId: undefined } });
  }
  return { clean, errors };
}

function validateParents(rows) {
  const errors = [];
  const clean = [];
  const seen = new Set();
  const fieldLimits = {
    name: 120,
    email: 254,
    phone: 20,
    relation: 60,
    address: 300,
    occupation: 120,
  };

  for (const { rowNumber, values } of rows) {
    const payload = stripUnsafeFields({ ...values }, ['userId', 'role', 'password', 'isActive']);
    const email = cellText(payload.email).toLowerCase();
    const name = cellText(payload.name);
    const optionalFields = {
      phone: cellText(payload.phone),
      relation: cellText(payload.relation),
      address: cellText(payload.address),
      occupation: cellText(payload.occupation),
    };
    const rowErrors = [];
    const emailIsValid = email.length <= fieldLimits.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

    if (!name) rowErrors.push(issue(rowNumber, 'name', 'Name is required'));
    else if (name.length > fieldLimits.name) {
      rowErrors.push(issue(rowNumber, 'name', `Name must be ${fieldLimits.name} characters or fewer`));
    }
    if (!emailIsValid) rowErrors.push(issue(rowNumber, 'email', 'Valid email up to 254 characters is required'));
    else if (seen.has(email)) rowErrors.push(issue(rowNumber, 'email', 'Duplicate email in this file'));
    for (const [field, value] of Object.entries(optionalFields)) {
      if (value.length > fieldLimits[field]) {
        rowErrors.push(issue(rowNumber, field, `${field} must be ${fieldLimits[field]} characters or fewer`));
      }
    }
    if (rowErrors.length) {
      errors.push(...rowErrors);
      continue;
    }

    seen.add(email);
    clean.push({
      rowNumber,
      data: {
        name,
        email,
        phone: optionalFields.phone || undefined,
        relation: optionalFields.relation || undefined,
        address: optionalFields.address || undefined,
        occupation: optionalFields.occupation || undefined,
      },
    });
  }
  return { clean, errors };
}

async function readWorkbook(fileName, contentBase64) {
  const extension = String(fileName).toLowerCase().split('.').pop();
  if (!['xlsx', 'csv'].includes(extension)) {
    throw badRequest('Only .xlsx and .csv files are supported');
  }
  let buffer;
  try {
    buffer = Buffer.from(contentBase64, 'base64');
  } catch {
    throw badRequest('File content is not valid base64');
  }
  if (!buffer.length || buffer.length > MAX_FILE_BYTES) {
    throw badRequest(`File must be between 1 byte and ${MAX_FILE_BYTES} bytes`);
  }
  if (extension === 'xlsx' && buffer.subarray(0, 2).toString() !== 'PK') {
    throw badRequest('The .xlsx file is not a valid workbook');
  }

  const workbook = new ExcelJS.Workbook();
  try {
    if (extension === 'csv') await workbook.csv.read(Readable.from(buffer));
    else await workbook.xlsx.load(buffer);
  } catch {
    throw badRequest('The file could not be parsed');
  }
  const sheet = workbook.worksheets[0];
  if (!sheet) throw badRequest('The file has no worksheets');

  const headerRow = sheet.getRow(1);
  const headers = [];
  headerRow.eachCell({ includeEmpty: false }, (cell, column) => {
    headers[column - 1] = normalizeHeader(cell.value);
  });
  if (!headers.filter(Boolean).length) throw badRequest('The first row must contain column headings');

  const rows = [];
  // Headers are normalized to lowercase with separators removed, so both the
  // documented template headings and common synonyms must map back to schema
  // keys here. Without these aliases, zod strips the normalized values.
  const alias = {
    admissionno: 'admissionNumber',
    admissionnumber: 'admissionNumber',
    firstname: 'firstName',
    lastname: 'lastName',
    fathername: 'fatherName',
    father: 'fatherName',
    dateofbirth: 'dateOfBirth',
    dob: 'dateOfBirth',
    contactnumber: 'contactNumber',
    contactno: 'contactNumber',
    guardianname: 'guardianName',
    guardian: 'guardianName',
    guardianphone: 'guardianPhone',
    guardiancontact: 'guardianPhone',
    educationallevel: 'educationalLevel',
    classname: 'className',
    employeeno: 'employeeId',
    employeeid: 'employeeId',
    joiningdate: 'joiningDate',
    mobile: 'phone',
    contact: 'phone',
  };

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const values = {};
    let hasValue = false;
    headers.forEach((header, index) => {
      if (!header) return;
      const value = cellText(row.getCell(index + 1).value);
      if (value) hasValue = true;
      const mapped = alias[header] || header;
      values[mapped] = value;
    });
    if (hasValue) {
      if (rows.length >= MAX_ROWS) throw badRequest(`A file may contain at most ${MAX_ROWS} records`);
      rows.push({ rowNumber, values });
    }
  });
  if (!rows.length) throw badRequest('The file contains no data rows');
  return rows;
}

async function checkDatabaseDuplicates(type, clean) {
  const errors = [];
  for (const item of clean) {
    if (type === 'students') {
      if (await Student.exists({ admissionNumber: item.data.admissionNumber })) {
        errors.push(issue(item.rowNumber, 'admissionNumber', 'Admission number already exists'));
      }
      if (item.data.className) {
        const classDoc = await Class.findOne({ name: item.data.className }).select('_id').lean();
        if (!classDoc) errors.push(issue(item.rowNumber, 'className', 'Class not found'));
        else item.data.currentClass = classDoc._id;
      }
    } else if (type === 'teachers') {
      if (await Teacher.exists({ employeeId: item.data.employeeId })) {
        errors.push(issue(item.rowNumber, 'employeeId', 'Teacher employee id already exists'));
      }
      if (item.data.email) {
        const user = await User.findOne({ email: String(item.data.email).toLowerCase(), role: 'teacher' })
          .select('_id')
          .lean();
        item.data.userId = user?._id;
      }
    } else {
      const user = await User.findOne({ email: item.data.email, role: 'parent' }).select('_id').lean();
      if (!user) {
        errors.push(issue(item.rowNumber, 'email', 'An active parent account with this email must be provisioned by an administrator first'));
      } else if (await Parent.exists({ user: user._id })) {
        errors.push(issue(item.rowNumber, 'email', 'A parent profile already exists for this account'));
      } else {
        item.data.userId = user._id;
      }
    }
  }
  return errors;
}

export async function previewImport({ type, fileName, contentBase64 }) {
  const rows = await readWorkbook(fileName, contentBase64);
  const validated =
    type === 'students'
      ? validateStudents(rows)
      : type === 'teachers'
        ? validateTeachers(rows)
        : validateParents(rows);

  const dbErrors = await checkDatabaseDuplicates(type, validated.clean);
  const errorRows = [...validated.errors, ...dbErrors].sort((a, b) => a.row - b.row);
  const blocked = new Set(errorRows.map((item) => item.row));
  const ready = validated.clean.filter((item) => !blocked.has(item.row));

  return {
    rows: ready.map(({ rowNumber, data }) => ({ row: rowNumber, data })),
    errors: errorRows,
    summary: {
      totalRows: rows.length,
      ready: ready.length,
      invalid: errorRows.length,
    },
  };
}

export async function commitImport(batch, actorId) {
  if (batch.status !== 'pending') throw conflict('This import batch has already been processed');
  if (new Date(batch.expiresAt).getTime() < Date.now()) {
    batch.status = 'expired';
    await batch.save();
    throw conflict('This import preview has expired. Upload the file again.');
  }

  const results = [];
  for (const item of batch.rows) {
    const { row, data } = item;
    try {
      if (batch.type === 'students') {
        if (await Student.exists({ admissionNumber: data.admissionNumber })) {
          throw conflict('Admission number already exists');
        }
        const student = await Student.create({
          ...data,
          // Admission date is the import date, never the date of birth.
          admissionDate: new Date(),
          createdBy: actorId,
        });
        results.push({ row, status: 'created', id: student._id });
      } else if (batch.type === 'teachers') {
        if (await Teacher.exists({ employeeId: data.employeeId })) {
          throw conflict('Employee id already exists');
        }
        const teacher = await Teacher.create({ ...data, createdBy: actorId });
        if (data.userId) {
          await User.findByIdAndUpdate(data.userId, {
            profileRef: teacher._id,
            profileModel: 'Teacher',
          });
        }
        results.push({ row, status: 'created', id: teacher._id, linkedAccount: Boolean(data.userId) });
      } else {
        const user = await User.findOne({ email: data.email, role: 'parent' }).select('_id').lean();
        if (!user || (await Parent.exists({ user: user._id }))) {
          throw conflict('Parent account is unavailable or already linked');
        }
        const parent = await Parent.create({ ...data, user: user._id, createdBy: actorId });
        await User.findByIdAndUpdate(user._id, { profileRef: parent._id, profileModel: 'Parent' });
        results.push({ row, status: 'created', id: parent._id, linkedAccount: true });
      }
    } catch (error) {
      results.push({ row, status: 'failed', message: error.message || 'Import failed' });
    }
  }

  const created = results.filter((item) => item.status === 'created').length;
  batch.status = 'committed';
  batch.committedAt = new Date();
  batch.summary = {
    ...batch.summary,
    created,
    failed: results.length - created,
  };
  await batch.save();
  return { results, summary: batch.summary };
}

export async function buildTemplateWorkbook(type) {
  if (!templates[type]) throw badRequest('Unknown import template');
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Madrasa Management System';
  const sheet = workbook.addWorksheet(type.charAt(0).toUpperCase() + type.slice(1));
  templates[type].forEach((row) => sheet.addRow(row));
  sheet.getRow(1).font = { bold: true };
  return workbook;
}
