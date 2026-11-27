import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { asyncHandler } from '../utils/asyncHandler.js';
import { notFound } from '../utils/apiError.js';
import { sendSuccess } from '../utils/http.js';
import { getAccessibleStudent } from '../utils/scope.js';
import { buildStudentReport } from '../services/report.service.js';
import { recordAudit } from '../services/audit.service.js';

async function loadReport(req) {
  const student = await getAccessibleStudent(req, req.params.id);
  const report = await buildStudentReport(student._id, req.query);
  if (!report) throw notFound('Student not found');
  return report;
}

export const fullReport = asyncHandler(async (req, res) => {
  const report = await loadReport(req);
  await recordAudit({ req, action: 'REPORT_GENERATED', resourceType: 'Student', resourceId: report.student.id });
  return sendSuccess(res, report);
});

export function exportPdf(req, res, next) {
  loadReport(req)
    .then(async (report) => {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="student-report-${report.student.admissionNumber}.pdf"`,
      );
      const doc = new PDFDocument({ size: 'A4', margin: 40 });
      doc.pipe(res);

      doc.fontSize(18).text('Madrasa Management System');
      doc.fontSize(14).text('Student Progress Report');
      doc.moveDown(0.5);
      doc.fontSize(10).text(`Generated: ${new Date(report.generatedAt).toISOString().slice(0, 10)}`);
      doc.moveDown();

      const s = report.student;
      doc.fontSize(12).text('Student Information');
      doc.fontSize(10);
      [
        `Name: ${s.name}`,
        `Father: ${s.fatherName}`,
        `Admission No: ${s.admissionNumber}`,
        `Class: ${s.currentClass}   Level: ${s.educationalLevel}`,
        `Teacher: ${s.assignedTeacher}`,
        `Status: ${s.enrollmentStatus}`,
      ].forEach((line) => doc.text(line));
      doc.moveDown();

      doc.fontSize(12).text(`Attendance Summary — ${report.attendance.total} records (${report.attendance.percentage}%)`);
      doc.fontSize(10);
      doc.text(Object.entries(report.attendance.counts).map(([key, value]) => `${key}: ${value}`).join('   ') || 'No records');
      doc.moveDown();

      doc.fontSize(12).text('Para Examinations');
      doc.fontSize(10);
      doc.text(`Completed: ${report.paraSummary.completed}   Passed: ${report.paraSummary.passed}   Failed: ${report.paraSummary.failed}   Average: ${report.paraSummary.percentage}%`);
      report.tests.forEach((test) => {
        doc.text(`Para ${test.paraNumber} • Attempt ${test.attemptNumber} • ${test.result?.toUpperCase()} • ${test.obtainedMarks}/${test.totalMarks} • ${test.remarks || ''}`);
      });
      doc.moveDown();

      doc.fontSize(12).text('Daily Lessons & Remarks');
      doc.fontSize(9);
      report.lessons.slice(0, 200).forEach((item) => {
        doc.text(
          `${new Date(item.date).toISOString().slice(0, 10)} | ${item.subject} | ${item.surahName || '-'} | Rating ${item.performanceRating} | Mistakes ${item.mistakes} | ${item.remarks || ''}`,
        );
      });
      if (!report.lessons.length) doc.text('No lesson records for the selected period.');
      doc.moveDown();

      doc.fontSize(12).text('Monthly Summary');
      doc.fontSize(9);
      report.monthly.forEach((item) => {
        doc.text(`${item.month}: reports ${item.reports}, avg ${item.averageRating}, mistakes ${item.mistakes}`);
      });
      doc.end();

      await recordAudit({ req, action: 'REPORT_EXPORTED_PDF', resourceType: 'Student', resourceId: report.student.id });
    })
    .catch(next);
}

export function exportExcel(req, res, next) {
  loadReport(req)
    .then(async (report) => {
      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'Madrasa Management System';
      workbook.created = new Date();

      const info = workbook.addWorksheet('Student');
      info.addRows([
        ['Madrasa Management System — Student Report'],
        ['Name', report.student.name],
        ['Admission No', report.student.admissionNumber],
        ['Father', report.student.fatherName],
        ['Class', report.student.currentClass],
        ['Teacher', report.student.assignedTeacher],
        ['Generated', new Date(report.generatedAt).toISOString()],
      ]);

      const attendanceSheet = workbook.addWorksheet('Attendance');
      attendanceSheet.columns = [
        { header: 'Date', key: 'date', width: 14 },
        { header: 'Status', key: 'status', width: 14 },
        { header: 'Class', key: 'className', width: 20 },
        { header: 'Remarks', key: 'remarks', width: 40 },
      ];
      report.attendance.records.forEach((item) =>
        attendanceSheet.addRow({
          date: new Date(item.date).toISOString().slice(0, 10),
          status: item.status,
          className: item.className,
          remarks: item.remarks,
        }),
      );

      const lessons = workbook.addWorksheet('Daily Lessons');
      lessons.columns = [
        { header: 'Date', key: 'date', width: 14 },
        { header: 'Subject', key: 'subject', width: 20 },
        { header: 'Surah', key: 'surah', width: 18 },
        { header: 'New Lesson', key: 'newLesson', width: 30 },
        { header: 'Memorization', key: 'memorization', width: 30 },
        { header: 'Revision', key: 'revision', width: 30 },
        { header: 'Mistakes', key: 'mistakes', width: 10 },
        { header: 'Rating', key: 'rating', width: 10 },
        { header: 'Remarks', key: 'remarks', width: 40 },
      ];
      report.lessons.forEach((item) =>
        lessons.addRow({
          date: new Date(item.date).toISOString().slice(0, 10),
          subject: item.subject,
          surah: item.surahName,
          newLesson: item.newLesson,
          memorization: item.memorizationProgress,
          revision: item.revision,
          mistakes: item.mistakes,
          rating: item.performanceRating,
          remarks: item.remarks,
        }),
      );

      const exams = workbook.addWorksheet('Para Tests');
      exams.columns = [
        { header: 'Para', key: 'para', width: 8 },
        { header: 'Attempt', key: 'attempt', width: 10 },
        { header: 'Date', key: 'date', width: 14 },
        { header: 'Total', key: 'total', width: 10 },
        { header: 'Obtained', key: 'obtained', width: 12 },
        { header: 'Result', key: 'result', width: 10 },
        { header: 'Remarks', key: 'remarks', width: 40 },
      ];
      report.tests.forEach((item) =>
        exams.addRow({
          para: item.paraNumber,
          attempt: item.attemptNumber,
          date: new Date(item.examDate).toISOString().slice(0, 10),
          total: item.totalMarks,
          obtained: item.obtainedMarks,
          result: item.result,
          remarks: item.remarks,
        }),
      );

      const permissions = workbook.addWorksheet('Permissions');
      permissions.columns = [
        { header: 'Date', key: 'date', width: 20 },
        { header: 'Reason', key: 'reason', width: 40 },
        { header: 'Status', key: 'status', width: 12 },
        { header: 'Remarks', key: 'remarks', width: 40 },
      ];
      report.permissions.forEach((item) =>
        permissions.addRow({
          date: new Date(item.dateTime).toISOString().slice(0, 10),
          reason: item.reason,
          status: item.status,
          remarks: item.adminRemarks,
        }),
      );

      const summary = workbook.addWorksheet('Summary');
      summary.addRows([
        ['Metric', 'Value'],
        ['Attendance %', report.attendance.percentage],
        ['Total lessons', report.lessons.length],
        ['Paras completed', report.paraSummary.completed],
        ['Tests taken', report.paraSummary.testsTaken],
        ['Tests passed', report.paraSummary.passed],
        ['Para average %', report.paraSummary.percentage],
      ]);
      report.monthly.forEach((item) => summary.addRow([`Monthly ${item.month}`, `avg ${item.averageRating}, mistakes ${item.mistakes}`]));

      const buffer = await workbook.xlsx.writeBuffer();
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="student-report-${report.student.admissionNumber}.xlsx"`,
      );
      res.send(Buffer.from(buffer));
      await recordAudit({ req, action: 'REPORT_EXPORTED_EXCEL', resourceType: 'Student', resourceId: report.student.id });
    })
    .catch(next);
}
