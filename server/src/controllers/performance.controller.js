import { AcademicYear } from '../models/AcademicYear.js';
import { ApprovalRequest } from '../models/ApprovalRequest.js';
import { Attendance } from '../models/Attendance.js';
import { Class } from '../models/Class.js';
import { ParaTest } from '../models/ParaTest.js';
import { Student } from '../models/Student.js';
import { StudentDailyReport } from '../models/StudentDailyReport.js';
import { Teacher } from '../models/Teacher.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { badRequest, forbidden, notFound } from '../utils/apiError.js';
import { buildDateFilter, sendSuccess } from '../utils/http.js';
import { requireAccessibleTeacher } from '../utils/scope.js';
import { recordAudit } from '../services/audit.service.js';
import { pdfHeading, pdfTable, streamPdf } from '../services/document.service.js';
import { streamExcel } from '../services/document.service.js';

const methodology = [
  'Assigned classes come from active class assignments only.',
  'Attendance submission counts are actual Attendance records for those classes in the selected period.',
  'Sabaq indicators are counts and averages from submitted daily reports; they are not a teacher-quality score.',
  'Examination activity counts Para Tests where the teacher is the recorded examiner.',
  'Pending responsibilities are real approval/correction records, not estimates.',
];

async function dateFilterOf(req) {
  const filter = { ...(buildDateFilter(req.query) || {}) };
  if (!req.query.academicYear) return filter;

  // buildDateFilter prioritizes from/to and month/year over academicYear, so
  // intersect the two ranges here instead of silently dropping either one.
  const label = String(req.query.academicYear).slice(0, 20);
  const year = await AcademicYear.findOne({ label }).select('startDate endDate').lean();
  let range = null;
  if (year) {
    range = { $gte: new Date(year.startDate), $lte: new Date(year.endDate) };
  } else {
    const y = Number.parseInt(label, 10);
    if (Number.isFinite(y)) {
      range = {
        $gte: new Date(Date.UTC(y, 6, 1)),
        $lte: new Date(Date.UTC(y + 1, 5, 30, 23, 59, 59, 999)),
      };
    }
  }
  if (!range) return filter;
  if (range.$gte) filter.$gte = filter.$gte && filter.$gte > range.$gte ? filter.$gte : range.$gte;
  if (range.$lte) filter.$lte = filter.$lte && filter.$lte < range.$lte ? filter.$lte : range.$lte;
  return filter;
}

async function teachersFor(req) {
  if (req.user.role === 'teacher') {
    if (req.query.teacher && req.query.teacher !== String((await Teacher.findOne({ user: req.user._id }).lean())?._id || '')) {
      throw forbidden('Teachers can only view their own performance');
    }
    return requireAccessibleTeacher(req, (await Teacher.findOne({ user: req.user._id }).select('_id').lean())?._id);
  }
  if (req.user.role !== 'admin') throw forbidden();
  if (req.query.teacher) return requireAccessibleTeacher(req, req.query.teacher);
  return null;
}

async function buildPerformance(req) {
  const single = await teachersFor(req);
  const teacherFilter = single ? [single._id] : (await Teacher.find({ isActive: true }).select('_id').lean()).map((item) => item._id);
  const dateFilter = await dateFilterOf(req);
  const classFilter = req.query.classId ? String(req.query.classId) : null;

  const classDocs = await Class.find({
    teachers: { $in: teacherFilter },
    isActive: true,
    ...(classFilter ? { _id: classFilter } : {}),
  })
    .select('name category academicYear teachers')
    .lean();
  const classIds = classDocs.map((item) => item._id);
  const studentRows = await Student.find({ currentClass: { $in: classIds } }).select('currentClass').lean();
  const studentIds = studentRows.map((item) => item._id);

  const [attendanceRecords, reports, tests, approvals, corrections] = await Promise.all([
    Attendance.find({
      classSnapshot: { $in: classIds },
      ...(Object.keys(dateFilter).length ? { date: dateFilter } : {}),
    }).lean(),
    StudentDailyReport.find({
      teacher: { $in: teacherFilter },
      ...(classFilter ? { classSnapshot: classFilter } : {}),
      ...(Object.keys(dateFilter).length ? { date: dateFilter } : {}),
    }).lean(),
    ParaTest.find({
      examiner: { $in: teacherFilter },
      ...(Object.keys(dateFilter).length ? { examDate: dateFilter } : {}),
    }).lean(),
    ApprovalRequest.find({
      teacher: { $in: teacherFilter },
      ...(Object.keys(dateFilter).length ? { createdAt: dateFilter } : {}),
    }).select('status type priority').lean(),
    StudentDailyReport.find({ teacher: { $in: teacherFilter }, status: 'correction_requested' }).select('student date subject').lean(),
  ]);

  const reportSum = reports.reduce((sum, item) => sum + (item.performanceRating || 0), 0);
  const attendanceDates = new Set(attendanceRecords.map((item) => new Date(item.date).toISOString().slice(0, 10)));
  const byClass = classDocs.map((classDoc) => {
    const classReportRows = reports.filter((item) => String(item.classSnapshot) === String(classDoc._id));
    const classAttendance = attendanceRecords.filter((item) => String(item.classSnapshot) === String(classDoc._id));
    const ratingSum = classReportRows.reduce((sum, item) => sum + (item.performanceRating || 0), 0);
    return {
      classId: classDoc._id,
      className: classDoc.name,
      students: studentRows.filter((item) => String(item.currentClass) === String(classDoc._id)).length,
      attendanceRecords: classAttendance.length,
      attendanceDates: new Set(classAttendance.map((item) => new Date(item.date).toISOString().slice(0, 10))).size,
      reports: classReportRows.length,
      averageRating: classReportRows.length ? Number((ratingSum / classReportRows.length).toFixed(2)) : 0,
      memorizationEntries: classReportRows.filter((item) => item.memorizationProgress).length,
    };
  });

  const rows = await Teacher.find({ _id: { $in: teacherFilter }, isActive: true })
    .select('name employeeId specialization')
    .lean();
  const teachers = rows.map((teacher) => {
    const teacherReports = reports.filter((item) => String(item.teacher) === String(teacher._id));
    const teacherTests = tests.filter((item) => String(item.examiner) === String(teacher._id));
    const ratingSum = teacherReports.reduce((sum, item) => sum + (item.performanceRating || 0), 0);
    const teacherClasses = classDocs.filter((item) => (item.teachers || []).some((id) => String(id) === String(teacher._id)));
    const teacherApprovals = approvals.filter((item) => String(item.teacher) === String(teacher._id));
    return {
      teacher: { _id: teacher._id, name: teacher.name, employeeId: teacher.employeeId },
      assignedClasses: teacherClasses.map((item) => ({ _id: item._id, name: item.name })),
      attendance: {
        records: attendanceRecords.filter((item) => teacherClasses.some((classDoc) => String(classDoc._id) === String(item.classSnapshot))).length,
        submissionDates: attendanceDates.size,
      },
      sabaq: {
        reports: teacherReports.length,
        averageRating: teacherReports.length ? Number((ratingSum / teacherReports.length).toFixed(2)) : 0,
        memorizationEntries: teacherReports.filter((item) => item.memorizationProgress).length,
        revisionEntries: teacherReports.filter((item) => item.revision).length,
      },
      examinations: {
        scheduled: teacherTests.filter((item) => item.status === 'scheduled').length,
        completed: teacherTests.filter((item) => item.status === 'completed').length,
        cancelled: teacherTests.filter((item) => item.status === 'cancelled').length,
      },
      responsibilities: {
        pendingApprovals: teacherApprovals.filter((item) => item.status === 'pending').length,
        completedApprovals: teacherApprovals.filter((item) => ['approved', 'rejected', 'completed'].includes(item.status)).length,
        pendingCorrections: corrections.filter((item) => String(item.teacher) === String(teacher._id)).length,
      },
    };
  });

  return {
    period: Object.keys(dateFilter).length ? dateFilter : 'all-time',
    methodology,
    scope: {
      teacher: single ? { _id: single._id, name: single.name } : null,
      class: classFilter,
      academicYear: req.query.academicYear || null,
      assignedClasses: classDocs.length,
      studentsInScope: studentIds.length,
    },
    totals: {
      attendanceRecords: attendanceRecords.length,
      attendanceSubmissionDates: attendanceDates.size,
      sabaqReports: reports.length,
      examinationsCompleted: tests.filter((item) => item.status === 'completed').length,
      pendingResponsibilities: approvals.filter((item) => item.status === 'pending').length + corrections.length,
    },
    teachers,
    byClass,
  };
}

export const performanceReport = asyncHandler(async (req, res) => {
  const report = await buildPerformance(req);
  await recordAudit({ req, action: 'PERFORMANCE_VIEWED', resourceType: 'Teacher', details: { teacher: req.query.teacher || null } });
  return sendSuccess(res, report);
});

export const exportPerformancePdf = asyncHandler(async (req, res) => {
  const report = await buildPerformance(req);
  streamPdf(res, 'teacher-performance.pdf', (doc) => {
    pdfHeading(doc, 'Teacher Performance Report', 'Indicators are derived from recorded system activity only.');
    pdfTable(doc, {
      headers: ['Teacher', 'Classes', 'Attendance records', 'Reports', 'Avg rating', 'Exams completed', 'Pending'],
      widths: [120, 55, 90, 60, 65, 85, 65],
      rows: report.teachers.map((item) => [
        item.teacher.name,
        item.assignedClasses.length,
        item.attendance.records,
        item.sabaq.reports,
        item.sabaq.averageRating,
        item.examinations.completed,
        item.responsibilities.pendingApprovals + item.responsibilities.pendingCorrections,
      ]),
    });
    doc.moveDown();
    doc.fontSize(9).text(report.methodology.join(' '), { width: 500 });
  });
  await recordAudit({ req, action: 'PERFORMANCE_EXPORTED', resourceType: 'Teacher' });
});

export const exportPerformanceExcel = asyncHandler(async (req, res) => {
  const report = await buildPerformance(req);
  await streamExcel(res, 'teacher-performance.xlsx', async (workbook) => {
    const sheet = workbook.addWorksheet('Teachers');
    sheet.columns = [
      { header: 'Teacher', key: 'teacher', width: 26 },
      { header: 'Classes', key: 'classes', width: 14 },
      { header: 'Attendance records', key: 'attendance', width: 20 },
      { header: 'Submission dates', key: 'dates', width: 18 },
      { header: 'Sabaq reports', key: 'reports', width: 16 },
      { header: 'Average rating', key: 'rating', width: 16 },
      { header: 'Exams completed', key: 'exams', width: 18 },
      { header: 'Pending responsibilities', key: 'pending', width: 24 },
    ];
    report.teachers.forEach((item) => sheet.addRow({
      teacher: item.teacher.name,
      classes: item.assignedClasses.length,
      attendance: item.attendance.records,
      dates: item.attendance.submissionDates,
      reports: item.sabaq.reports,
      rating: item.sabaq.averageRating,
      exams: item.examinations.completed,
      pending: item.responsibilities.pendingApprovals + item.responsibilities.pendingCorrections,
    }));
    const notes = workbook.addWorksheet('Methodology');
    report.methodology.forEach((line, index) => notes.addRow([index + 1, line]));
  });
  await recordAudit({ req, action: 'PERFORMANCE_EXPORTED_EXCEL', resourceType: 'Teacher' });
});
