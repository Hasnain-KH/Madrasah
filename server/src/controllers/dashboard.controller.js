import { Student } from '../models/Student.js';
import { Teacher } from '../models/Teacher.js';
import { Attendance } from '../models/Attendance.js';
import { StudentDailyReport } from '../models/StudentDailyReport.js';
import { Permission } from '../models/Permission.js';
import { ParaTest } from '../models/ParaTest.js';
import { Notification, ParentNotification } from '../models/Notification.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess, buildDateFilter } from '../utils/http.js';
import { studentScope, teacherProfileForUser, parentProfileForUser } from '../utils/scope.js';
import { StudentGuardian } from '../models/StudentGuardian.js';
import { day } from './attendance.controller.js';

function monthKeys(count = 6) {
  const keys = [];
  const now = new Date();
  for (let index = count - 1; index >= 0; index -= 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - index, 1));
    keys.push({
      key: `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`,
      from: date,
      to: new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0, 23, 59, 59, 999)),
      label: date.toLocaleString('en', { month: 'short', timeZone: 'UTC' }),
    });
  }
  return keys;
}

export const dashboard = asyncHandler(async (req, res) => {
  const scope = await studentScope(req);
  const studentIds = (await Student.find(scope).select('_id').lean()).map((item) => item._id);
  const today = day();
  const months = monthKeys(6);

  const [
    totalStudents,
    activeStudents,
    totalTeachers,
    presentToday,
    absentToday,
    pendingPermissions,
    recentReports,
    permissionStatus,
    paraResults,
  ] = await Promise.all([
    Student.countDocuments(scope),
    Student.countDocuments({ ...scope, isActive: true, enrollmentStatus: 'active' }),
    req.user.role === 'admin' ? Teacher.countDocuments({ isActive: true }) : Promise.resolve(0),
    Attendance.countDocuments({ student: { $in: studentIds }, date: today, status: { $in: ['present', 'late', 'half_day'] } }),
    Attendance.countDocuments({ student: { $in: studentIds }, date: today, status: 'absent' }),
    Permission.countDocuments({ student: { $in: studentIds }, status: 'pending' }),
    StudentDailyReport.find({ student: { $in: studentIds } })
      .populate('student', 'firstName lastName admissionNumber')
      .sort({ createdAt: -1 })
      .limit(6)
      .lean(),
    Permission.aggregate([
      { $match: { student: { $in: studentIds } } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    ParaTest.countDocuments({ student: { $in: studentIds }, status: 'completed' }),
  ]);

  const [attendanceTrend, performanceTrend] = await Promise.all([
    Promise.all(
      months.map(async (month) => {
        const counts = await Attendance.aggregate([
          { $match: { student: { $in: studentIds }, date: { $gte: month.from, $lte: month.to } } },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ]);
        return { label: month.label, ...Object.fromEntries(counts.map((item) => [item._id, item.count])) };
      }),
    ),
    Promise.all(
      months.map(async (month) => {
        const [result] = await StudentDailyReport.aggregate([
          { $match: { student: { $in: studentIds }, date: { $gte: month.from, $lte: month.to } } },
          { $group: { _id: null, average: { $avg: '$performanceRating' }, count: { $sum: 1 } } },
        ]);
        return { label: month.label, average: result ? Number(result.average.toFixed(2)) : 0, count: result?.count || 0 };
      }),
    ),
  ]);

  let context = {};
  if (req.user.role === 'teacher') {
    const teacher = await teacherProfileForUser(req.user._id);
    context = {
      teacher: teacher ? { _id: teacher._id, name: teacher.name, isExaminer: teacher.isExaminer } : null,
      pendingExaminations: teacher
        ? await ParaTest.countDocuments({ examiner: teacher._id, status: 'scheduled' })
        : 0,
    };
  } else if (req.user.role === 'parent') {
    const parent = await parentProfileForUser(req.user._id);
    context = {
      parent: parent ? { _id: parent._id, name: parent.name } : null,
      children: parent
        ? await StudentGuardian.countDocuments({ parent: parent._id, isActive: true })
        : 0,
    };
  }

  const notificationModel = req.user.role === 'parent' ? ParentNotification : Notification;
  const unreadNotifications = await notificationModel.countDocuments({ recipient: req.user._id, isRead: false });

  return sendSuccess(res, {
    stats: {
      totalStudents,
      activeStudents,
      totalTeachers,
      presentToday,
      absentToday,
      pendingPermissions,
      recentReports: recentReports.length,
      completedParaTests: paraResults,
      unreadNotifications,
    },
    recentReports,
    permissionStatus: Object.fromEntries(permissionStatus.map((item) => [item._id, item.count])),
    attendanceTrend,
    performanceTrend,
    context,
  });
});

export const analytics = asyncHandler(async (req, res) => {
  const scope = await studentScope(req);
  const studentIds = (await Student.find(scope).select('_id').lean()).map((item) => item._id);
  const dateFilter = buildDateFilter(req.query);

  const attendanceFilter = { student: { $in: studentIds } };
  if (dateFilter) attendanceFilter.date = dateFilter;
  const reportFilter = { student: { $in: studentIds } };
  if (dateFilter) reportFilter.date = dateFilter;

  const [attendanceByStatus, reportsBySubject, monthly] = await Promise.all([
    Attendance.aggregate([
      { $match: attendanceFilter },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    StudentDailyReport.aggregate([
      { $match: reportFilter },
      { $group: { _id: '$subject', count: { $sum: 1 }, average: { $avg: '$performanceRating' } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ]),
    StudentDailyReport.aggregate([
      { $match: reportFilter },
      {
        $group: {
          _id: { year: { $year: '$date' }, month: { $month: '$date' } },
          count: { $sum: 1 },
          average: { $avg: '$performanceRating' },
          mistakes: { $sum: '$mistakes' },
        },
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } },
    ]),
  ]);

  return sendSuccess(res, {
    attendanceByStatus: Object.fromEntries(attendanceByStatus.map((item) => [item._id, item.count])),
    reportsBySubject: reportsBySubject.map((item) => ({
      subject: item._id,
      count: item.count,
      average: Number((item.average || 0).toFixed(2)),
    })),
    monthly: monthly.map((item) => ({
      period: `${item._id.year}-${String(item._id.month).padStart(2, '0')}`,
      count: item.count,
      average: Number((item.average || 0).toFixed(2)),
      mistakes: item.mistakes,
    })),
  });
});
