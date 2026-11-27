import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { Teacher } from '../models/Teacher.js';
import { Parent } from '../models/Parent.js';
import { Class } from '../models/Class.js';
import { Student } from '../models/Student.js';
import { StudentGuardian } from '../models/StudentGuardian.js';

// Development-only demo credentials. They are never logged and are not used
// in production unless SEED_DEMO_DATA=true and SEED_DEMO_PASSWORD is strong.
const DEV_DEMO_PASSWORDS = {
  teacher: 'Teacher@12345',
  examiner: 'Examiner@12345',
  parent: 'Parent@12345',
};

function validateSeedConfig({ adminPassword, demoData, demoPassword }) {
  const problems = [];
  if (!adminPassword || env.isPlaceholder(adminPassword) || !env.isStrongPassword(adminPassword)) {
    problems.push('SEED_ADMIN_PASSWORD must be an explicit strong password (12+ characters with upper, lower, number and symbol)');
  }
  if (env.isProduction && demoData && (!demoPassword || env.isPlaceholder(demoPassword) || !env.isStrongPassword(demoPassword))) {
    problems.push('SEED_DEMO_PASSWORD must be an explicit strong password when SEED_DEMO_DATA is enabled in production');
  }
  if (problems.length) {
    // Never include candidate passwords in the message.
    throw new Error(`Seed configuration error: ${problems.join('; ')}`);
  }
}

export async function runSeed(options = {}) {
  const adminPassword = options.adminPassword ?? env.seed.adminPassword;
  const demoData = options.demoData ?? env.seed.demoData;
  const demoPassword = options.demoPassword ?? env.seed.demoPassword;
  validateSeedConfig({ adminPassword, demoData, demoPassword });

  const ownsConnection = mongoose.connection.readyState === 0;
  if (ownsConnection) await connectDB();
  // eslint-disable-next-line no-console
  console.log('Seeding database…');

  try {
    let admin = await User.findOne({ email: env.seed.adminEmail });
    if (!admin) {
      admin = await User.create({
        name: env.seed.adminName,
        email: env.seed.adminEmail,
        password: adminPassword,
        role: 'admin',
      });
    }

    if (!demoData) {
      // eslint-disable-next-line no-console
      console.log('Seed complete:', {
        admin: env.seed.adminEmail,
        demoData: false,
        note: 'Only the administrator account is ensured. No demo accounts were created.',
      });
      return { admin, demoData: false };
    }

    // Seeded demo users in production are treated like provisioned accounts.
    const demoMustChangePassword = env.isProduction;
    const effectiveDemoPassword = env.isProduction ? demoPassword : undefined;

    async function ensureTeacher(email, name, employeeId, isExaminer, fallbackPassword) {
      let user = await User.findOne({ email });
      if (!user) {
        user = await User.create({
          name,
          email,
          password: effectiveDemoPassword || fallbackPassword,
          role: 'teacher',
          mustChangePassword: demoMustChangePassword,
        });
      }
      let teacher = await Teacher.findOne({ user: user._id });
      if (!teacher) {
        teacher = await Teacher.create({ user: user._id, name, employeeId, isExaminer, email });
        user.profileRef = teacher._id;
        user.profileModel = 'Teacher';
        await user.save({ validateBeforeSave: false });
      }
      return teacher;
    }

    const dailyTeacher = await ensureTeacher(
      'teacher@madrasa.local',
      'Ayesha Khan',
      'T-001',
      false,
      DEV_DEMO_PASSWORDS.teacher,
    );
    const examiner = await ensureTeacher(
      'examiner@madrasa.local',
      'Bilal Ahmed',
      'T-002',
      true,
      DEV_DEMO_PASSWORDS.examiner,
    );

    let classDoc = await Class.findOne({ name: 'Hifz', academicYear: '2025/26' });
    if (!classDoc) {
      classDoc = await Class.create({
        name: 'Hifz',
        description: 'Full Quran memorisation programme',
        category: 'Hifz',
        academicYear: '2025/26',
        teachers: [dailyTeacher._id, examiner._id],
        createdBy: admin._id,
      });
    } else {
      // Keep demo class assignments idempotent without duplicating entries.
      classDoc = await Class.findByIdAndUpdate(
        classDoc._id,
        { $addToSet: { teachers: { $each: [dailyTeacher._id, examiner._id] } } },
        { new: true },
      );
    }

    const studentData = [
      { admissionNumber: 'ADM-1001', firstName: 'Hassan', lastName: 'Ali', fatherName: 'Ali Raza' },
      { admissionNumber: 'ADM-1002', firstName: 'Fatima', lastName: 'Zahra', fatherName: 'Zahid Hussain' },
    ];
    const students = [];
    for (const data of studentData) {
      let student = await Student.findOne({ admissionNumber: data.admissionNumber });
      if (!student) {
        student = await Student.create({
          ...data,
          admissionDate: new Date(),
          assignedTeacher: dailyTeacher._id,
          currentClass: classDoc._id,
          educationalLevel: 'Hifz',
          createdBy: admin._id,
        });
      }
      if (!student.assignedTeacher || !student.currentClass) {
        student = await Student.findByIdAndUpdate(
          student._id,
          {
            $set: {
              assignedTeacher: student.assignedTeacher || dailyTeacher._id,
              currentClass: student.currentClass || classDoc._id,
            },
          },
          { new: true },
        );
      }
      students.push(student);
    }

    let parentUser = await User.findOne({ email: 'parent@madrasa.local' });
    if (!parentUser) {
      parentUser = await User.create({
        name: 'Ali Raza',
        email: 'parent@madrasa.local',
        password: effectiveDemoPassword || DEV_DEMO_PASSWORDS.parent,
        role: 'parent',
        mustChangePassword: demoMustChangePassword,
      });
    }
    let parent = await Parent.findOne({ user: parentUser._id });
    if (!parent) {
      parent = await Parent.create({
        user: parentUser._id,
        name: 'Ali Raza',
        email: 'parent@madrasa.local',
        relation: 'Father',
        createdBy: admin._id,
      });
      parentUser.profileRef = parent._id;
      parentUser.profileModel = 'Parent';
      await parentUser.save({ validateBeforeSave: false });
    }
    const existingLink = await StudentGuardian.findOne({ parent: parent._id, student: students[0]._id });
    if (!existingLink) {
      await StudentGuardian.create({
        parent: parent._id,
        student: students[0]._id,
        relation: 'Father',
        isPrimary: true,
        createdBy: admin._id,
      });
    } else if (!existingLink.isActive) {
      existingLink.isActive = true;
      await existingLink.save();
    }

    // Do not print passwords, JWT secrets, or connection strings.
    // eslint-disable-next-line no-console
    console.log('Seed complete:', {
      admin: env.seed.adminEmail,
      demoData: true,
      accounts: ['teacher@madrasa.local', 'examiner@madrasa.local', 'parent@madrasa.local'],
      students: students.map((item) => item.admissionNumber),
      note: 'Passwords are set from configuration/defaults and are intentionally not logged.',
    });
    return { admin, demoData: true, dailyTeacher, examiner, parent, students };
  } finally {
    if (ownsConnection) await disconnectDB();
  }
}

const scriptPath = fileURLToPath(import.meta.url);
const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const isMain = Boolean(invokedPath) && path.resolve(scriptPath) === invokedPath;

if (isMain) {
  runSeed().catch((error) => {
    // eslint-disable-next-line no-console
    console.error('Seed failed:', error.message);
    process.exit(1);
  });
}
