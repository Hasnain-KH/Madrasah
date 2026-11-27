import { Student } from '../models/Student.js';
import { Attendance } from '../models/Attendance.js';
import { StudentDailyReport } from '../models/StudentDailyReport.js';
import { Permission } from '../models/Permission.js';
import { ParaCompletion } from '../models/ParaCompletion.js';
import { ParaTest } from '../models/ParaTest.js';
import { buildDateFilter } from '../utils/http.js';

// Aggregates every permanent record for a student over an optional period.
export async function buildStudentReport(studentId, query = {}) {
  const student = await Student.findById(studentId)
    .populate('assignedTeacher', 'name employeeId')
    .populate('currentClass', 'name category academicYear')
    .lean();
  if (!student) return null;

  const dateFilter = buildDateFilter(query);
  const makeFilter = (field) => {
    const filter = { student: studentId };
    if (dateFilter) filter[field] = dateFilter;
    return filter;
  };

  const [attendance, lessons, permissions, paras, tests] = await Promise.all([
    Attendance.find(makeFilter('date')).sort({ date: 1 }).lean(),
    StudentDailyReport.find(makeFilter('date')).sort({ date: 1 }).lean(),
    Permission.find(makeFilter('dateTime')).sort({ dateTime: 1 }).lean(),
    ParaCompletion.find(makeFilter('completionDate')).sort({ paraNumber: 1 }).lean(),
    ParaTest.find(makeFilter('examDate')).sort({ paraNumber: 1, attemptNumber: 1 }).lean(),
  ]);

  const attendanceCounts = attendance.reduce(
    (acc, item) => ({ ...acc, [item.status]: (acc[item.status] || 0) + 1 }),
    {},
  );
  const considered = attendance.filter((item) => item.status !== 'leave').length;
  const presentish = attendance.filter((item) => ['present', 'late', 'half_day'].includes(item.status)).length;

  const monthlyMap = new Map();
  for (const report of lessons) {
    const key = `${report.date.getUTCFullYear()}-${String(report.date.getUTCMonth() + 1).padStart(2, '0')}`;
    if (!monthlyMap.has(key)) {
      monthlyMap.set(key, { month: key, reports: 0, ratingSum: 0, mistakes: 0, memorization: 0, revision: 0 });
    }
    const entry = monthlyMap.get(key);
    entry.reports += 1;
    entry.ratingSum += report.performanceRating || 0;
    entry.mistakes += report.mistakes || 0;
    if (report.memorizationProgress) entry.memorization += 1;
    if (report.revision) entry.revision += 1;
  }
  const monthly = [...monthlyMap.values()].map((entry) => ({
    month: entry.month,
    reports: entry.reports,
    averageRating: entry.reports ? Number((entry.ratingSum / entry.reports).toFixed(2)) : 0,
    mistakes: entry.mistakes,
    memorizationEntries: entry.memorization,
    revisionEntries: entry.revision,
  }));

  const yearlyMap = new Map();
  for (const entry of monthly) {
    const year = entry.month.slice(0, 4);
    if (!yearlyMap.has(year)) yearlyMap.set(year, { year, reports: 0, ratingSum: 0, mistakes: 0 });
    const acc = yearlyMap.get(year);
    acc.reports += entry.reports;
    acc.ratingSum += entry.averageRating * entry.reports;
    acc.mistakes += entry.mistakes;
  }
  const yearly = [...yearlyMap.values()].map((entry) => ({
    year: entry.year,
    reports: entry.reports,
    averageRating: entry.reports ? Number((entry.ratingSum / entry.reports).toFixed(2)) : 0,
    mistakes: entry.mistakes,
  }));

  const totalMarks = tests.reduce((sum, item) => sum + (item.totalMarks || 0), 0);
  const obtainedMarks = tests.reduce((sum, item) => sum + (item.obtainedMarks || 0), 0);

  return {
    generatedAt: new Date(),
    period: dateFilter || 'all-time',
    student: {
      id: student._id,
      admissionNumber: student.admissionNumber,
      name: `${student.firstName} ${student.lastName}`,
      fatherName: student.fatherName,
      dateOfBirth: student.dateOfBirth,
      contactNumber: student.contactNumber,
      guardianName: student.guardianName,
      guardianPhone: student.guardianPhone,
      address: student.address,
      admissionDate: student.admissionDate,
      enrollmentStatus: student.enrollmentStatus,
      educationalLevel: student.educationalLevel,
      assignedTeacher: student.assignedTeacher?.name || '—',
      currentClass: student.currentClass?.name || '—',
    },
    attendance: {
      records: attendance,
      counts: attendanceCounts,
      total: attendance.length,
      percentage: considered ? Number(((presentish / considered) * 100).toFixed(2)) : 0,
    },
    lessons,
    memorization: lessons.map((item) => ({
      date: item.date,
      subject: item.subject,
      surahName: item.surahName,
      progress: item.memorizationProgress,
      newLesson: item.newLesson,
    })).filter((item) => item.progress || item.newLesson),
    revision: lessons
      .filter((item) => item.revision)
      .map((item) => ({ date: item.date, revision: item.revision, subject: item.subject })),
    mistakes: lessons
      .filter((item) => (item.mistakes || 0) > 0 || item.remarks)
      .map((item) => ({ date: item.date, mistakes: item.mistakes, remarks: item.remarks, subject: item.subject })),
    remarks: lessons
      .filter((item) => item.remarks)
      .map((item) => ({ date: item.date, subject: item.subject, remarks: item.remarks, teacher: item.teacher })),
    permissions,
    paras,
    tests,
    paraSummary: {
      completed: paras.length,
      testsTaken: tests.length,
      passed: tests.filter((item) => item.result === 'pass').length,
      failed: tests.filter((item) => item.result === 'fail').length,
      totalMarks,
      obtainedMarks,
      percentage: totalMarks ? Number(((obtainedMarks / totalMarks) * 100).toFixed(2)) : 0,
    },
    monthly,
    yearly,
  };
}
