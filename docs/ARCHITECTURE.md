# Architecture

## Overview
Madrasa Management System is a **MERN monorepo**:

- **Client (`client/`)**: React 18 SPA (Vite) with React Router, Tailwind CSS, Axios, react-hook-form/zod (available), recharts-based UI charts, react-hot-toast, and a lightweight i18n context (English/Urdu + RTL).
- **Server (`server/`)**: Node.js/Express REST API (ESM) with Mongoose ODM, JWT auth, Zod validation, Helmet/CORS/rate limiting/compression, and domain services for audit logging, in-app notifications, and report aggregation/PDF+Excel export.
- **Database**: MongoDB (schemas/indexes in `server/src/models`). Automated tests use `mongodb-memory-server`.

Root npm workspaces (`package.json`) orchestrate dev/build/test/seed across `server` and `client`.

## High-Level Flow
1. User authenticates via `POST /api/auth/login` → server verifies credentials (`User.comparePassword`/bcrypt), issues JWT (`sub`, `role`), returns token + user.
2. Client stores token/user in `localStorage` (`mms_token`, `mms_user`) and sends `Authorization: Bearer <token>` (Axios interceptor in `client/src/api/client.js`).
3. Protected routes pass through `protect` middleware (`server/src/middleware/auth.js`) which verifies JWT and loads active user; role guards (`authorize`, `isAdmin/isTeacher/isParent/isStaff`) enforce RBAC.
4. Controllers apply **row-level scope** via `server/src/utils/scope.js` (`studentScope`, `getAccessibleStudent`, profile helpers) so teachers/parents only access permitted students/records.
5. Request bodies/params are validated/normalized by Zod schemas (`server/src/utils/validators.js`) through `validate` middleware.
6. Controllers persist/query via Mongoose models and call services:
   - `services/audit.service.js` → `AuditLog` (best-effort)
   - `services/notification.service.js` → in-app `Notification`/`ParentNotification`
   - `services/report.service.js` → aggregated student history; `controllers/report.controller.js` renders PDF/Excel
7. Centralized error handling (`middleware/error.js`, `utils/apiError.js`, `utils/asyncHandler.js`) returns consistent JSON errors.

## Backend Structure
- `src/app.js`: Express app setup (helmet, CORS, compression, JSON parsing, `/api` rate limiter in non-test, routes, 404/error handlers).
- `src/server.js`: startup (`connectDB`, listen), graceful shutdown.
- `src/config/env.js`: env loading/defaults/parsing (`CORS_ORIGINS`, rate limits, seed defaults). It always loads `server/.env` regardless of the current working directory; shell/CI values win over the file. Production fails fast on missing/placeholder `MONGO_URI`, weak/placeholder `JWT_SECRET`, or `CORS_ORIGINS=*` (wildcard CORS is development-only).
- `src/config/db.js`: `connectDB`/`disconnectDB`/`clearDatabase`.
- `src/routes/*.js`: resource routing mounted in `routes/index.js` (`/api/health`, auth/users, teachers, parents, classes, students, attendance, reports, permissions, para, notifications, insights, plus advanced prefixes `/timetable`, `/attendance-insights`, `/approvals`, `/promotion`, `/calendar`, `/performance`, `/communication`, `/identity`, `/backups`, `/audit`, `/imports`, `/online-sessions`).
- `src/controllers/*.js`: domain logic (CRUD, workflows, snapshots, access checks, pagination/filtering).
- `src/models/*.js`: schemas + indexes (e.g. unique student admission, attendance unique per student/date, para completion unique per student/para, class name scoped to academic year, guardian link uniqueness).
- `src/utils/scope.js`: central row-level access control (admin all; teacher by assigned students/classes; parent by active guardian links).
- `src/utils/http.js`: pagination, date/month filters, standardized success responses.

## Frontend Structure
- `src/main.jsx`: app bootstrap with `BrowserRouter`, `I18nProvider`, `AuthProvider`, global toaster/styles.
- `src/App.jsx`: route map by role (`/admin/*`, `/teacher/*`, `/parent/*`) wrapped in `ProtectedRoute` and `Layout`.
- `src/context/AuthContext.jsx`: token/user persistence, session bootstrap (`/auth/me`), login/logout.
- `src/context/I18nContext.jsx`: EN/UR dictionaries, `t()` lookup, language persistence (`mms_lang`), document `lang/dir` (RTL for Urdu).
- `src/api/client.js`: Axios base URL (`VITE_API_URL` or `/api`), bearer injection, 401 handling/redirect, toast errors, blob download helper.
- `src/components/*`: shared layout/navigation, guards, tables/forms/modals/cards/charts.
- `src/pages/*`: module screens for admin/teacher/parent workflows (students, classes, attendance, daily reports, permissions, para exams, reports/exports, notifications, users, etc.).

## Data & Domain Notes
- **Historical integrity**: attendance, daily reports, permissions, and para records store class/snapshot context where applicable so transfers/class changes do not rewrite history; `Student.transfer` updates current assignment/class only.
- **Para workflow**: para completion per student/para; tests track attempts/examiner/scheduling/results; retests preserved as separate test records; published results/notifications tied to correct student/result.
- **Access control**: enforced at route/middleware and reinforced in controllers/scope queries (teachers limited to accessible students/classes; parents limited to active linked children).
- **Notifications**: in-app records only (`Notification`, `ParentNotification`); external SMTP/SMS delivery is a manual future integration and is not implemented.
- **Audit logging**: key create/update/review/decision actions recorded best-effort to `AuditLog`.

## Security Posture (Implemented)
- JWT bearer auth + active-account checks
- RBAC and row-level scoping
- Zod input validation for params/bodies on key routes
- Helmet, CORS allow-list behavior (permissive in development only; explicit origins required in production), compression
- Rate limiting on `/api` and stricter auth login limiter (disabled in test mode)
- Consistent operational error responses; no stack traces in production responses
- Password hashing via Mongoose pre-save hook (bcryptjs)

See `docs/BACKEND_API.md`, `docs/ENVIRONMENT_VARIABLES.md`, and the final audit report for details and verified limits.

## Advanced Modules Architecture

Advanced modules are additive: they reuse `protect`/`authorize`, `validate`, `recordAudit`, `notifyUsers`, PDF/Excel streaming and the existing student/class scope helpers. No part of the original auth, attendance, Sabaq, permission, Para or report workflow was rebuilt.

### Routing and controller layer
- `server/src/routes/index.js` mounts 12 advanced routers under `/api`. Literal paths (`upcoming`, `export/pdf`, `summary`, `mine`, `provider`, `reports`, `policy`) are declared before parameterised paths.
- Controllers apply role checks again (e.g. policy reads, certificate issue, approval decisions, backup/audit/import admin gates) and enforce row-level access; route middleware alone is not the security boundary.
- Sensitive controllers (`promotion.commit`, certificate issue, backup create/verify/restore, import preview/commit, online join) use `sensitiveLimiter`.

### Services added
- `services/advancedAccess.js`: teacher/parent profile resolution, assigned-class checks, accessible student ids, conversation and online-session access, calendar audience checks.
- `services/online.service.js`: JaaS status, random room generation, server-side RS256 JWT signing and AppID-scoped IFrame room naming; the RSA private key never leaves the server.
- `services/import.service.js`: workbook parsing/normalisation, validation via existing Zod student/teacher schemas, duplicate checks, preview/commit and template generation.
- `services/timetable.service.js`: class/teacher overlap detection for active timetable entries.
- Existing `audit.service.js`, `notification.service.js`, `document.service.js` and `report.service.js` are reused; no external delivery adapter was added.

### Models and data integrity
- New collections: `AcademicYear`, `TimetableEntry`, `AttendancePolicy`, `ApprovalRequest`, `Promotion`, `CalendarEvent`, `Conversation`, `Message`, `Certificate`, `BackupRecord`, `OnlineSession`, `OnlineSessionAttendance`, `ImportBatch`.
- `Student.classHistory` is an append-only academic trail; promotion closes the prior entry and appends a new one, and a partial unique index prevents a second completed promotion for the same student/year.
- **Historical academic records are never deleted.** If a promotion batch fails, compensation removes only records from that batch and restores those students' prior state; earlier history remains.
- Approval Center normalises existing `Permission` and `StudentDailyReport` correction records into a queue view rather than copying them; decisions update the original records.
- Online participation lives in `OnlineSessionAttendance`, deliberately separate from physical `Attendance` and Sabaq reports.

### External integration boundaries
- Jitsi and backup webhook providers are opt-in through environment variables. Without Jitsi config, join returns 503; without backup config, a failed `BackupRecord` is stored and the API returns 502. No live video, backup storage or provider credential is bundled or verified here.
- Notifications remain in-app (`Notification` / `ParentNotification`, `delivery.channel: 'in_app'`); no SMTP/SMS sender exists.

### Frontend wiring
`client/src/App.jsx` adds role-scoped routes under `/admin/*`, `/teacher/*` and `/parent/*`; `client/src/components/Layout.jsx` groups them under the "advanced" navigation section. Page-level role variables hide controls for UX only — the API remains authoritative. See [Advanced Modules](ADVANCED_MODULES.md) and [Backend API](BACKEND_API.md#advanced-modules).
