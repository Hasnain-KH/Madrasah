# Admin & Teacher Usage Guide

This guide describes the implemented UI workflows (React client) and corresponding API behavior. Exact availability depends on role permissions and data scope.

## Login & first password change
1. Open the web app (local dev: `http://localhost:5173`) at `/login`.
2. Sign in with the email/password assigned by your administrator. Use the eye icon to show/hide the password and optionally check "Remember me on this device" (otherwise the session ends when the browser closes).
3. If the account has a temporary password, you are sent to `/change-password` and must set a new password (12+ characters with upper- and lowercase letters, a number, and a symbol; common passwords are rejected) before any dashboard is accessible. Otherwise you are redirected to `/admin`, `/teacher`, or `/parent`.
4. You can change your password at any time from the key icon in the top bar. Signing out invalidates all active sessions for that account.

Invalid credentials, network failures and deactivated accounts are shown inline on the login form. The page states: "Don't have an account? Please contact your Madrasa administrator."

Language can be toggled (English/Urdu) from the UI; Urdu enables RTL layout.

## Administrator

### Dashboard & Analytics
- **Dashboard**: key metrics (students/teachers/attendance/permissions/reports/tests/notifications as available), recent activity, and chart summaries.
- **Reports/Analytics views**: period-based summaries and charts; supports reviewing trends and generating student reports/exports.

### User & Profile Management
- **Users** (`/admin/users`): create, list/search/filter, edit, activate/deactivate, **reset password**, and view **account history** for admin/teacher/parent accounts. Creating an account forces a password change at first login; resetting a password invalidates existing sessions and sets a new temporary password. You cannot deactivate your own account or remove your own admin role.
- **Teachers** (`/admin/teachers`): create teacher (with linked login), view/list/search, edit, deactivate/activate, reset password; manage examiner capability and professional details. "Manage classes" opens `/admin/classes`, where teachers are assigned to classes.
- **Parents** (`/admin/parents`): create parent (with linked login), view/list/edit, activate/deactivate, reset password, and **link/unlink children** for portal access. Only explicitly linked children are visible to a parent.

Passwords are bcrypt-hashed and delivered out-of-band by you — the system sends no email or SMS and the forms say so. Deactivating/activating an account also updates the linked teacher/parent profile status.

### Classes (Dynamic Class Management)
- **Classes** (`/admin/classes`): create/update/deactivate classes with configurable name, category, academic year, capacity, dates, etc.
- Assign teachers to classes and enroll students into classes.
- View class students, attendance, and progress summaries.

### Students
- **Students** (`/admin/students`): create, list/search/filter (name/admission/class/teacher/status), view profile, update, deactivate.
- **Student Profile** (`/admin/students/:id`): overview, attendance, daily reports, permissions, para/exam history, and full history/report sections.
- **Transfer**: move a student to another class (and optionally adjust assignment). Transfers update current placement while preserving historical records/snapshots.
- **Reports/Exports**: generate full report for a period and download **PDF** or **Excel**.

### Attendance
- **Attendance** (`/admin/attendance`): view records/summaries, mark single or bulk attendance, review today's attendance, and correct records when needed.
- Statuses supported: `present`, `absent`, `late`, `leave`, `half_day`.

### Daily Quran/Sabaq Reports
- **Daily Reports** (`/admin/reports`): review submitted reports, filter by student/teacher/status/subject/date, view details.
- Request/handle corrections as permitted by workflow and mark reports as reviewed.
- In-app notifications are generated for relevant events (e.g. submissions).

### Permissions / Ijazat
- **Permissions** (`/admin/permissions`): view pending/all requests, inspect details, and approve/reject with remarks.
- The client's **New Request** action is teacher-only. If an admin creates a request through the API, `requestedBy` must reference an active teacher.
- Decisions generate in-app notifications to relevant users (including linked parents where applicable).

### Para Completion & Examinations (1–30)
- **Para Exams** (`/admin/para`): record para completions, schedule exams, assign examiners, view scheduled/completed tests and results. Exam scheduling/retests are admin-only; the chosen examiner must be an active authorized teacher.
- Retests can be scheduled; previous attempts/results remain in history.
- Published results are visible to authorized users and generate notifications.

### Notifications
- **Notifications** (`/admin/notifications`): view in-app notifications, unread counts, mark read/all read.

## Teacher

> Teacher access is **scoped**: only assigned/accessible students and related records are visible or mutable.

### Dashboard
- Role-specific dashboard with accessible metrics, recent reports/activities, and shortcuts.

### Students & Classes
- **Students** (`/teacher/students`): view/search accessible students and open profiles/history as permitted.
- There is no `/teacher/classes` client route. Teachers see only their assigned/accessible classes through class-scoped API data on their other pages (backend class routes are admin/teacher only and scope teachers to assigned classes).

### Attendance
- **Attendance** (`/teacher/attendance`): mark single or bulk attendance for accessible students/classes and correct accessible records (allowed fields as enforced by API).

### Daily Quran/Sabaq Reports
- **Daily Reports** (`/teacher/reports`): submit daily sabq/Quran progress reports for accessible students (subject, lesson/progress, mistakes/rating, remarks, targets, status draft/submitted).
- View own/accessible reports and request corrections on reports they submitted (per workflow rules).

### Permissions / Ijazat
- **Permissions** (`/teacher/permissions`): create permission requests for accessible students and view status/history as available.

### Para Completion & Examiner Actions
- **Para Exams** (`/teacher/para`): record para completions for accessible students and view para/test records.
- Only the assigned examiner may submit a test result (marks, rating, pass/fail, remarks/recommendation); the server checks the teacher profile against the test's examiner. Scheduling exams is admin-only. Unauthorized result submission is blocked.

### Notifications
- View and manage in-app notifications relevant to the teacher account.

## Tips & Constraints
- **Validation**: forms enforce required fields and formats aligned with API validation; server returns field-level errors for invalid input.
- **Duplicates/uniqueness**: e.g. student admission numbers, attendance per student/date, para completion per student/para, and class naming rules are enforced.
- **Audit trail**: key actions are logged best-effort on the server.
- **No external messaging guarantee**: notifications are in-app only; SMTP/SMS delivery is a manual future integration, not an implemented feature.
- **Exports require access**: PDF/Excel report downloads are restricted to authorized/scoped users.

## Advanced Modules (Admin & Teacher)

These screens are wired in `client/src/App.jsx` and appear under the **advanced** group in the sidebar (`client/src/components/Layout.jsx`). UI role checks only hide controls; the API enforces permissions and row-level scope.

### Administrator

- **Timetable** (`/admin/timetable`): define weekly periods (class, teacher, subject, day, period, time). Overlapping periods for the same class or teacher are rejected; updates/deletes are soft and audit-logged. Teachers are notified of changes.
- **Approval Center** (`/admin/approvals`): one queue combining new approval requests, existing permission requests and Sabaq correction requests (shown with their `source`). Decide requests with a status/remarks; permission decisions remain on `/admin/permissions`, and correction decisions update the original daily report.
- **Promotion** (`/admin/promotion`): manage academic years, select students and preview eligibility, then commit with an explicit confirmation. Decisions: promote, repeat, graduate or inactive. Each student gets a permanent class-history entry; parents are notified. A failed batch is compensated only for that batch — earlier history is never deleted.
- **Calendar** (`/admin/calendar`): create/update/cancel audience-scoped events (holiday, examination, madrasa event, academic activity). Cancelled events are hidden from readers; creating an event notifies the chosen roles.
- **Teacher Performance** (`/admin/performance`): view derived activity indicators for all teachers or one teacher; filter by class/date. Values come from recorded attendance, reports, exams and pending work — not a subjective rating. Export PDF/Excel.
- **Communication** (`/admin/communication`): review conversations and reported messages, resolve reports as reviewed/dismissed, and block/reopen conversations with a reason. Administrators do **not** read message bodies.
- **ID Cards** (`/admin/id-cards`): view a student's card or generate cards for an accessible class; emergency contact fields are opt-in and admin-only. Export PDF; branding comes from `MADRASA_*` environment values.
- **Certificates** (`/admin/certificates`): issue evidence-backed certificates, reprint (tracked) or revoke with a reason. Hifz/nazra issues require an approved completion approval; Para issues require a verified completion; exam achievements require a completed passed test.
- **Bulk Import** (`/admin/imports`): download templates, upload a base64 `.csv`/`.xlsx`, review the preview and download an error report before explicitly committing. It creates only student/teacher/parent profile data — **no accounts, passwords or roles** — and never updates existing records.
- **Audit Logs** (`/admin/audit`): filter administrative activity by actor/action/resource/date and export PDF/Excel. Useful for reviewing promotion, import, certificate, backup and online-session changes.
- **Backups** (`/admin/backups`): check provider configuration, trigger a backup, verify a succeeded backup and (only when explicitly enabled and verified) restore with an exact confirmation. Without a configured provider the record shows a failure and the API returns 502; no backup download endpoint exists.
- **Online Classes** (`/admin/online-classes`): schedule, start/end, reschedule/cancel sessions, share announcements/materials and review participation reports. Joining requires external Jitsi configuration; until then the provider status shows unconfigured and join returns 503.
- **Absence Follow-up** (`/admin/absence-followup`): tune the global absence threshold/window and notification flags, review repeated absences/submission gaps and send in-app follow-up notifications. It never changes Attendance records.

### Teacher

- **Timetable** (`/teacher/timetable`): read-only view of your own periods and upcoming slots; only admins can edit.
- **Approval Center** (`/teacher/approvals`): submit requests (with optional student/class/teacher context), track your own requests and outcomes; decisions are admin-only.
- **Calendar** (`/teacher/calendar`): read events targeted to the teacher role; only admins create/cancel events.
- **Teacher Performance** (`/teacher/performance`): view only your own derived indicators and exports.
- **Communication** (`/teacher/communication`): start conversations only with an assigned student's linked parent, send/read messages, mark as read by viewing, and report messages for admin review. No realtime chat, attachments or email/SMS delivery.
- **ID Cards** (`/teacher/id-cards`): view cards for accessible students/classes; emergency contact is never included for teachers.
- **Certificates** (`/teacher/certificates`): the list, detail and PDF download are available for accessible students; issuing/reprint/revoke is admin-only.
- **Attendance Insights / Absence Follow-up** (`/teacher/absence-followup`): review scoped absence lists/repeated absences and send in-app parent/admin follow-ups; you cannot change the policy or attendance records.
- **Online Classes** (`/teacher/online-classes`): create and manage sessions for classes you are assigned to; teachers are forced to their own profile. Start/end, reschedule/cancel, share announcements/materials, record separate online participation, and join as moderator when Jitsi is configured.

### Advanced limitations to remember
- Admin-only writes: timetable, policy, calendar, certificate issue/reprint/revoke, promotion, imports, audit, backups and approval decisions.
- Teacher/parent scope is enforced server-side; hiding a button in the UI is not access control.
- No mass assignment: forms/API schemas strip unsafe fields; accounts, passwords, roles and ownership cannot be set through advanced payloads.
- No credentials or secrets appear in responses/logs; Jitsi and backup tokens stay on the server.
- Online participation never marks physical attendance or Sabaq reports complete, and no live video is active until Jitsi is configured and verified.
