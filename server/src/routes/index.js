import { Router } from 'express';
import authRoutes from './auth.routes.js';
import teacherRoutes from './teacher.routes.js';
import studentRoutes from './student.routes.js';
import parentRoutes from './parent.routes.js';
import classRoutes from './class.routes.js';
import attendanceRoutes from './attendance.routes.js';
import dailyReportRoutes from './dailyReport.routes.js';
import permissionRoutes from './permission.routes.js';
import paraRoutes from './para.routes.js';
import notificationRoutes from './notification.routes.js';
import insightsRoutes from './insights.routes.js';
import timetableRoutes from './timetable.routes.js';
import attendanceInsightsRoutes from './attendanceInsights.routes.js';
import approvalRoutes from './approval.routes.js';
import promotionRoutes from './promotion.routes.js';
import calendarRoutes from './calendar.routes.js';
import performanceRoutes from './performance.routes.js';
import communicationRoutes from './communication.routes.js';
import identityRoutes from './identity.routes.js';
import backupRoutes from './backup.routes.js';
import auditRoutes from './audit.routes.js';
import importRoutes from './import.routes.js';
import mediaRoutes from './media.routes.js';
import onlineSessionRoutes from './onlineSession.routes.js';

const router = Router();

router.get('/health', (_req, res) => res.json({ success: true, status: 'ok', uptime: process.uptime() }));

router.use(authRoutes);
router.use('/teachers', teacherRoutes);
router.use('/students', studentRoutes);
router.use('/parents', parentRoutes);
router.use('/classes', classRoutes);
router.use('/attendance', attendanceRoutes);
router.use('/reports', dailyReportRoutes);
router.use('/permissions', permissionRoutes);
router.use('/para', paraRoutes);
router.use('/notifications', notificationRoutes);
router.use(insightsRoutes);

// Advanced modules. Literal paths are declared before parameterised paths in
// each sub-router so ids such as "upcoming" can never be captured as an id.
router.use('/timetable', timetableRoutes);
router.use('/attendance-insights', attendanceInsightsRoutes);
router.use('/approvals', approvalRoutes);
router.use('/promotion', promotionRoutes);
router.use('/calendar', calendarRoutes);
router.use('/performance', performanceRoutes);
router.use('/communication', communicationRoutes);
router.use('/identity', identityRoutes);
router.use('/backups', backupRoutes);
router.use('/audit', auditRoutes);
router.use('/imports', importRoutes);
router.use('/media', mediaRoutes);
router.use('/online-sessions', onlineSessionRoutes);

export default router;
