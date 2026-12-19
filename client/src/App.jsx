import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Students from './pages/Students.jsx';
import StudentProfile from './pages/StudentProfile.jsx';
import Teachers from './pages/Teachers.jsx';
import Parents from './pages/Parents.jsx';
import Classes from './pages/Classes.jsx';
import Attendance from './pages/Attendance.jsx';
import DailyReports from './pages/DailyReports.jsx';
import Permissions from './pages/Permissions.jsx';
import { lazy, Suspense } from 'react';
import Reports from './pages/Reports.jsx';
import Notifications from './pages/Notifications.jsx';
import Users from './pages/Users.jsx';
import ChangePassword from './pages/ChangePassword.jsx';
import Timetable from './pages/Timetable.jsx';
import Approvals from './pages/Approvals.jsx';
import Promotion from './pages/Promotion.jsx';
import Calendar from './pages/Calendar.jsx';
import Performance from './pages/Performance.jsx';
import Communication from './pages/Communication.jsx';
import IdentityCards from './pages/IdentityCards.jsx';
import Certificates from './pages/Certificates.jsx';
import BulkImport from './pages/BulkImport.jsx';
import AuditLogs from './pages/AuditLogs.jsx';
import Backups from './pages/Backups.jsx';
import OnlineClasses from './pages/OnlineClasses.jsx';
import AbsenceFollowUp from './pages/AbsenceFollowUp.jsx';
import { Spinner } from './components/Ui.jsx';

const Center = lazy(() => import('./pages/ParaExams.jsx'));
function ParaExams() {
  return <Suspense fallback={<Spinner />}><Center /></Suspense>;
}

function HomeRedirect() {
  const { role, user, isAuthenticated, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (user?.mustChangePassword) return <Navigate to="/change-password" replace />;
  return <Navigate to={`/${role}`} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<ProtectedRoute roles={['admin', 'teacher', 'parent']} allowDuringPasswordChange />}>
        <Route path="/change-password" element={<ChangePassword />} />
      </Route>
      <Route element={<ProtectedRoute roles={['admin']} />}>
        <Route element={<Layout />}>
          <Route path="/admin" element={<Dashboard />} />
          <Route path="/admin/students" element={<Students />} />
          <Route path="/admin/students/:id" element={<StudentProfile />} />
          <Route path="/admin/teachers" element={<Teachers />} />
          <Route path="/admin/parents" element={<Parents />} />
          <Route path="/admin/classes" element={<Classes />} />
          <Route path="/admin/attendance" element={<Attendance />} />
          <Route path="/admin/reports" element={<DailyReports />} />
          <Route path="/admin/permissions" element={<Permissions />} />
          <Route path="/admin/para" element={<ParaExams />} />
          <Route path="/admin/analytics" element={<Reports />} />
          <Route path="/admin/notifications" element={<Notifications />} />
          <Route path="/admin/users" element={<Users />} />
          <Route path="/admin/timetable" element={<Timetable />} />
          <Route path="/admin/approvals" element={<Approvals />} />
          <Route path="/admin/promotion" element={<Promotion />} />
          <Route path="/admin/calendar" element={<Calendar />} />
          <Route path="/admin/performance" element={<Performance />} />
          <Route path="/admin/communication" element={<Communication />} />
          <Route path="/admin/id-cards" element={<IdentityCards />} />
          <Route path="/admin/certificates" element={<Certificates />} />
          <Route path="/admin/imports" element={<BulkImport />} />
          <Route path="/admin/audit" element={<AuditLogs />} />
          <Route path="/admin/backups" element={<Backups />} />
          <Route path="/admin/online-classes" element={<OnlineClasses />} />
          <Route path="/admin/absence-followup" element={<AbsenceFollowUp />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute roles={['teacher']} />}>
        <Route element={<Layout />}>
          <Route path="/teacher" element={<Dashboard />} />
          <Route path="/teacher/students" element={<Students />} />
          <Route path="/teacher/students/:id" element={<StudentProfile />} />
          <Route path="/teacher/attendance" element={<Attendance />} />
          <Route path="/teacher/reports" element={<DailyReports />} />
          <Route path="/teacher/permissions" element={<Permissions />} />
          <Route path="/teacher/para" element={<ParaExams />} />
          <Route path="/teacher/notifications" element={<Notifications />} />
          <Route path="/teacher/timetable" element={<Timetable />} />
          <Route path="/teacher/approvals" element={<Approvals />} />
          <Route path="/teacher/calendar" element={<Calendar />} />
          <Route path="/teacher/performance" element={<Performance />} />
          <Route path="/teacher/communication" element={<Communication />} />
          <Route path="/teacher/id-cards" element={<IdentityCards />} />
          <Route path="/teacher/certificates" element={<Certificates />} />
          <Route path="/teacher/online-classes" element={<OnlineClasses />} />
          <Route path="/teacher/absence-followup" element={<AbsenceFollowUp />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute roles={['parent']} />}>
        <Route element={<Layout />}>
          <Route path="/parent" element={<Dashboard />} />
          <Route path="/parent/children" element={<Students />} />
          <Route path="/parent/children/:id" element={<StudentProfile />} />
          <Route path="/parent/attendance" element={<Attendance />} />
          <Route path="/parent/permissions" element={<Permissions />} />
          <Route path="/parent/para" element={<ParaExams />} />
          <Route path="/parent/notifications" element={<Notifications />} />
          <Route path="/parent/timetable" element={<Timetable />} />
          <Route path="/parent/calendar" element={<Calendar />} />
          <Route path="/parent/approvals" element={<Approvals />} />
          <Route path="/parent/communication" element={<Communication />} />
          <Route path="/parent/certificates" element={<Certificates />} />
          <Route path="/parent/online-classes" element={<OnlineClasses />} />
        </Route>
      </Route>

      <Route path="/" element={<HomeRedirect />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
