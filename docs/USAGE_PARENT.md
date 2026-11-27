# Parent Portal Usage Guide

The Parent Portal provides **read-only, child-scoped access** to linked students' information. Parents can only view children explicitly linked to their parent account by an administrator.

## Access & Login
1. Open the application at `/login` and sign in with the parent account credentials provided by the administrator.
2. If the password is temporary, you are first redirected to `/change-password` and must set a new password before the dashboard opens. After that you land on `/parent`.
3. Use the language toggle to switch between English and Urdu (Urdu enables RTL layout).

There is no self-registration: accounts are created by an administrator, and passwords are delivered out-of-band (the system sends no email or SMS). If you cannot see a child or specific records, contact an administrator to confirm the parent-child link and account status; admission numbers cannot be used to claim a child yourself.

## Dashboard
- Summary of linked children and relevant updates (attendance/reports/permissions/para/notifications as available).
- Quick access to recent activity and notifications.

## My Children / Student Profiles
- **Children** (`/parent/children`): list of linked children only. The topbar search also opens `/parent/children` with a `search` query.
- **Child Profile** (`/parent/children/:id`): view child details and historical records you are permitted to access, including:
  - Attendance history
  - Daily Quran/sabaq reports
  - Permission (ijazat) requests and decisions
  - Para completion and examination/test results (including retest history)
  - Overall progress/history views presented in the profile

Parents cannot create or modify academic records, attendance, reports, permissions, or para results.

## Reports & History
- There is no separate `/parent/reports` route; report information is viewed from the child profile at `/parent/children/:id` and the scoped pages below.
- Attendance history for linked children is available at `/parent/attendance`; daily report data is available from the child profile and permitted child-report endpoints (including period-based history as implemented).
- Full student report data for a linked child is available through permitted report views/endpoints used by the portal.
- PDF/Excel exports for a linked child are available from the child profile (`/parent/children/:id`) on the Report tab; the server restricts them to linked children.

## Attendance, Permissions & Para
- **Attendance** (`/parent/attendance`): read-only attendance records for linked children.
- **Permissions** (`/parent/permissions`): read-only view of permission requests and decisions for linked children.
- **Para** (`/parent/para`): read-only view of para completions and exam results for linked children.

## Notifications
- **Notifications** (`/parent/notifications`): in-app notifications related to linked children and relevant events (e.g. permission decisions, para test publication/scheduling as configured).
- View unread counts and mark notifications as read / mark all read.

## Privacy & Access Control
- Access is restricted to **active linked children** only (row-level enforcement on the server). Admission numbers cannot be used to claim a child; an administrator must create the link.
- Attempts to access non-linked student data are denied.
- Temporary passwords must be changed at first login; an administrator can reset a forgotten password, which invalidates existing sessions.
- In-app notifications are scoped to the parent account; there is no email/SMS delivery — external delivery is a manual future integration only.

## Troubleshooting
- **No children listed**: administrator must link the student to your parent profile.
- **Session expired / logged out**: sign in again; expired/invalid sessions return you to the login screen.
- **Missing recent data**: records appear after teachers/admins submit and (where applicable) publish/review them.
- **Language/layout issues**: re-toggle language; refresh if the interface does not immediately reflect direction changes.

## Advanced Parent Pages

These routes are wired under `/parent/*` in `client/src/App.jsx` and grouped in the sidebar under "advanced". All data remains limited to children explicitly linked to your account.

- **Timetable** (`/parent/timetable`): read-only weekly periods for your children's classes; you cannot create or edit periods.
- **Calendar** (`/parent/calendar`): read-only events targeted to parents and relevant to your children's classes; cancelled events are hidden.
- **Approval Center** (`/parent/approvals`): submit new requests and view your own requests/outcomes (`/approvals/mine`). Requests involving a child are checked against your linked children. Existing permission requests and Sabaq correction items also appear in the admin queue; only admins decide them.
- **Communication** (`/parent/communication`): message the teacher assigned to your child, reading replies and reporting a message for admin review. Conversations are unique per child/teacher/parent and can be restricted by an administrator. There is no realtime chat, attachment support or email/SMS delivery.
- **Certificates** (`/parent/certificates`): view and download PDF certificates issued for your linked children. Issuance, reprint and revocation are admin-only.
- **Online Classes** (`/parent/online-classes`): view scheduled sessions for your children, receive in-app scheduling/start/cancellation notices, and join only as an authorized participant. Joining issues a short-lived signed link from the server; it fails with a configuration-required response until the madrasa configures Jitsi. Recording is disabled, and online participation is recorded separately — it does not mark physical attendance or Sabaq reports complete.

### Parent limits
- Everything is read-only except submitting approval requests, sending/reporting messages and joining/leaving an authorized online session.
- You cannot see other children, other parents' conversations, audit logs, backups, imports or performance reports; admin-only paths are rejected by the server even if a UI route is guessed.
- No admission-number-based claiming: an administrator must create the guardian link.
- In-app notifications are the only delivery channel; email/SMS is not implemented.
