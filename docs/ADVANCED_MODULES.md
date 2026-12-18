# Advanced Modules

These modules were **added on top of** the existing authentication/RBAC, students, teachers, parents, classes, attendance, Sabaq reports, permissions, Para exams, reports and notifications. They do not replace or rebuild those workflows. The backend is mounted under `/api` in `server/src/routes/index.js`; the frontend pages are wired by role in `client/src/App.jsx` and `client/src/components/Layout.jsx`.

This document describes the code as implemented. It does **not** claim that any deployment, push, commit, live provider validation or real MongoDB validation has been performed.

## Module Overview

| Module | API prefix | UI (by role) | Write access | Purpose / important behavior | Key limitations |
| --- | --- | --- | --- | --- | --- |
| Timetable | `/api/timetable` | `/admin/timetable`, `/teacher/timetable`, `/parent/timetable` | Admin only | Weekly periods with class/teacher/time conflict detection, soft delete, teacher notification, PDF export | No recurrence exceptions, room booking or calendar sync; "upcoming" uses UTC weekday |
| Attendance Insights & Absence Follow-up | `/api/attendance-insights` | `/admin/absence-followup`, `/teacher/absence-followup` | Policy and follow-up: admin (notify also teacher) | Global absence threshold/window, absent-today, repeated absences, summary/submission tracking, PDF/Excel, notification dispatch | Does not write Attendance; percentage excludes `leave`; only the **global** policy is used by the API |
| Approval Center | `/api/approvals` | `/admin/approvals`, `/teacher/approvals`, `/parent/approvals` | Requests: all roles; decisions: admin | Aggregates `ApprovalRequest` with existing `Permission` and Sabaq correction records, without duplicating them | Permission decisions remain on `/permissions/:id/decision`; evidence is JSON only (no attachment upload) |
| Promotion & Academic Years | `/api/promotion` | `/admin/promotion` | Admin only | Academic-year registry, preview/commit of promote/repeat/graduate/inactive decisions, snapshot history, parent notifications | Max 500 students/batch, `CONFIRM` required, compensation only for the current batch, no undo endpoint |
| Academic Calendar | `/api/calendar` | `/admin/calendar`, `/teacher/calendar`, `/parent/calendar` | Admin only | Audience-scoped events, class relevance filter for parents, cancellation, notifications, PDF | No recurrence or external calendar sync; cancelled events are hidden |
| Teacher Performance | `/api/performance` | `/admin/performance`, `/teacher/performance` | Read-only | Derived counts/averages from recorded activity with an explicit methodology; PDF/Excel | Not a teacher-quality score; teachers see only themselves; no external evaluation input |
| Communication | `/api/communication` | `/admin/communication`, `/teacher/communication`, `/parent/communication` | Messages: teacher/parent; moderation: admin | One conversation per student+teacher+parent, read receipts, reporting and admin moderation, blocking | No realtime/WebSocket, attachments or email/SMS; admins review reports but do not read message bodies |
| Identity (ID Cards & Certificates) | `/api/identity` | `/admin/id-cards`, `/teacher/id-cards`, `/admin/certificates`, `/teacher/certificates`, `/parent/certificates` | Issue/reprint/revoke: admin only | Branding-aware cards, evidence-checked certificates, unique generated numbers, reprint/revoke audit, PDF | No QR verification/digital signature; emergency contact is admin opt-in only |
| Backups | `/api/backups` | `/admin/backups` | Admin only | Records real outcomes from an external webhook provider; config/verify/restore gates | No built-in storage, scheduler or download endpoint; disabled provider records a failed outcome (502) |
| Audit Logs | `/api/audit` | `/admin/audit` | Read-only (admin) | Append-only administrative activity record, filters, summary, actors, PDF/Excel | Best-effort writes, no tamper-proof chain or retention policy |
| Bulk Import | `/api/imports` | `/admin/imports` | Admin only | Template download, base64 `.csv`/`.xlsx` preview, explicit `IMPORT` commit, error report | No account/password/role creation, no update/upsert, 1.5 MB / 1000 rows, previews expire after 30 minutes |
| Online Classes | `/api/online-sessions` | `/admin/online-classes`, `/teacher/online-classes`, `/parent/online-classes` | Create/manage: admin/teacher (teacher own only) | Session scheduling, lifecycle, short-lived Jitsi JWT join links, announcements/materials, separate participation records | Live video requires external Jitsi config; recording disabled; online participation never marks physical Attendance or Sabaq complete |
| Absence Follow-up (UI) | Uses `/api/attendance-insights` | `/admin/absence-followup`, `/teacher/absence-followup` | Notify: admin/teacher | UI over repeated-absence and policy endpoints | No automatic parent contact beyond in-app notifications |

## Cross-Cutting Rules

- **Authentication**: every advanced endpoint requires `Authorization: Bearer <JWT>`. Provisioned accounts with `mustChangePassword=true` are blocked from all of them until the password is changed.
- **RBAC and row-level scope**: roles are checked by route middleware and again in controllers. Teachers are limited to assigned students/classes and sessions they manage; parents are limited to active linked children; admins are unrestricted for student scope. Helpers live in `server/src/services/advancedAccess.js` and `server/src/utils/scope.js`.
- **Frontend checks are UX only**: `ProtectedRoute`, `Layout` navigation and per-page `role` checks hide controls but are not security. The server enforces every rule.
- **Validation / no mass assignment**: Zod schemas in `server/src/utils/validators.js` validate and normalize request segments; unknown fields are stripped. Writes use explicit allow-lists/derived values rather than spreading untrusted input into credentials, roles or ownership fields. Import fields such as `userId`, `role`, `password`, `isActive`, `currentClass` and `assignedTeacher` are stripped.
- **No secrets in responses or logs**: passwords are never selected into user responses; the Jitsi API secret and backup webhook token stay server-side. `/api/backups/config` exposes only provider, configured/restore flags and a configuration hint. Backup error text is sanitized; no provider URLs, paths or response bodies are stored in `BackupRecord`.
- **Pagination**: list endpoints use `page` (default 1) and `limit` (default 20, max 200) with `meta` from `server/src/utils/http.js`. Some exports have fixed caps (e.g. 300/500/2000 rows).
- **Rate limits**: general `/api` limiter applies outside tests. Sensitive actions use `sensitiveLimiter` — `max(5, floor(RATE_LIMIT_MAX / 10))` requests per `RATE_LIMIT_WINDOW_MS` (30 by default) — on promotion commit, certificate issue, backup create/verify/restore, import preview/commit and online-session join. Rate limiting is disabled in `NODE_ENV=test`.
- **Audit**: `recordAudit` writes best-effort `AuditLog` entries; a logging failure must not fail the primary operation.

Exact methods, paths, roles, payload and query fields are listed in [Backend API Documentation](BACKEND_API.md#advanced-modules).

## Module Behavior and Limits

### Timetable
Admin creates/updates periods with `class`, `teacher`, `subject`, `dayOfWeek` (0–6), `period` (1–12), `startTime`/`endTime` (`HH:mm`), optional `academicYear`, `room`, `notes`. `findTimetableConflicts` rejects an overlapping active period for the same class or teacher on the same day (409, with conflict details); updates exclude themselves. Delete is a soft delete (`isActive=false`). Teachers see only their own periods; parents see the classes of their linked children. Mutations notify the teacher and write audit entries.

### Attendance Insights / Absence Follow-up
`AttendancePolicy` is a global record (`scopeKey: 'global'`) auto-created with threshold 3 / window 30 days. `POST /notify` uses the policy flags to send in-app absence warnings to parents and a daily list to admins, de-duplicated per attendance record. `leave` records are excluded from the percentage calculation. The schema supports `classId` overrides, but the current API reads/writes only the global policy. These endpoints never create or modify `Attendance` records.

### Approval Center
`GET /approvals` merges three sources into a common shape with `source: 'approval' | 'permission' | 'correction'`; filters are applied in memory before pagination. Decisions on `ApprovalRequest` require status `pending`/`needs_info`; correction decisions update the original `StudentDailyReport` status (`reviewed`/`submitted`) rather than creating a copy. A hifz/nazra certificate requires an **approved** `certificate_approval` request with matching evidence. The validated `classId` is mapped to the model's `class` field on create, so class-scoped requests are persisted.

### Promotion & Academic Years
Only one completed `Promotion` per student per academic year is allowed (controller check plus partial unique index). Preview reports eligible/blocked students; commit requires `confirm: 'CONFIRM'`. Each student's current class/status is changed, `Student.classHistory` is appended with the old entry closed via `toDate`, a `Promotion` snapshot is written, and linked parents are notified. On a mid-batch failure, compensation restores only this batch's students and removes only this batch's `Promotion` records; earlier academic history is never erased. There is no undo endpoint and no automatic re-enrollment beyond resolving the supplied class ids.

### Academic Calendar
Events carry `audience` (any of `admin`, `teacher`, `parent`), optional `class`, `type`, dates and `status`. Non-admins only see events whose audience includes their role; parents additionally see only events relevant to their children's classes. Creating an event notifies active users in the audience. Cancellation sets `status='cancelled'`, stores the reason in `cancellationReason` and writes an audit entry; cancelled events are hidden from list/get unless explicitly requested. The validator/UI use `classId`, which the create/update controllers map to the model's `class` field, so class scoping is persisted. Administrators can always open event detail, including events aimed at a single other role.

### Teacher Performance
Admin sees all active teachers or `?teacher=<id>`; a teacher may only view their own profile. Indicators are counts from `Attendance`, `StudentDailyReport`, `ParaTest`, `ApprovalRequest` and pending corrections for active assigned classes and the selected period. The response includes a `methodology` array; exports include it in Excel and as PDF notes. No inference, ranking or teacher-quality score is produced.

### Communication
Conversations are unique per student+parent+teacher and require an active assignment/ guardian link. Teachers are derived from the authenticated profile; parents must name an assigned teacher. Admin can list conversations and review/resolve reported messages but `GET /:id/messages` explicitly denies admins. Reading messages marks the other party's messages read. Blocks prevent sending; reporting de-duplicates an open report per user. There is no realtime transport or attachment support.

### Identity
ID cards include branding from `MADRASA_NAME` / `MADRASA_LOGO_URL` / `MADRASA_ADDRESS`. Emergency contact fields are returned only when an admin passes `includeContact=true`. Certificates use generated `MMS-<year>-<hex>` numbers; `hifz_completion`/`nazra_completion` require a matching approved approval request, `para_completion` requires a verified `ParaCompletion`, and `examination_achievement` requires a completed passed `ParaTest`. Reprint increments `printCount`; revoke requires a reason. PDFs are generated server-side.

### Bulk Import
Download a template, upload `{ type, fileName, contentBase64 }`, review the preview (`rows`, `issues`, `summary`, `expiresAt`), then commit with `{ batchId, confirm: 'IMPORT' }`. See [templates and rules](#bulk-import-templates). Commit writes records one-by-one and reports per-row success/failure; already committed rows are not rolled back.

### Online Classes
A session gets a cryptographically random server-stored `roomName` (`mms-<hex>`). Teacher callers are derived from the authenticated profile; admins may schedule only a teacher assigned to the selected class. The backend issues a per-participant RS256 JWT with an exact room restriction and a lifetime capped at 15 minutes and the session end. Only the assigned teacher gets the JaaS moderator claim; a parent receives a regular participant token only for a linked child listed in that session. The React client embeds the meeting with the official JaaS IFrame API and does not put JWTs in URLs or browser storage. Recording, livestreaming, transcription, calls, file upload and visitor listing are disabled. Issuing a token does not count as attendance: participation records must be marked by an authorized teacher/admin and remain separate from physical attendance.

The JaaS integration is optional. Configure `JITSI_DOMAIN=8x8.vc`, `JITSI_APP_ID`, `JITSI_KEY_ID` and `JITSI_PRIVATE_KEY` on the backend only. Without credentials, schedules can still be managed but joining returns **503**. Existing stored `jitsi` sessions are upgraded to JaaS when a valid participant token is issued; no HS256 secret or anonymous fallback is supported.

JaaS Developer Plan quotas are account-specific and numeric limits are not stated in the official JWT, IFrame or API-key references linked here. Check the current Developer Console quotas and concurrency limits before enabling the feature. Monthly active users are distinct participants active over the billing month; concurrent participants are those connected simultaneously. These are different usage measures, and this integration does not bypass provider quotas. Do not enable premium capabilities.

Official references: [JaaS JWT](https://developer.8x8.com/jaas/docs/api-keys-jwt/), [IFrame API](https://developer.8x8.com/jaas/docs/iframe-api-integration/), [API keys](https://developer.8x8.com/jaas/docs/jaas-console-api-keys/).

## Bulk Import Templates

Templates are served as `.xlsx` from `GET /api/imports/template/:type` and built from `server/src/services/import.service.js`:

- **students**: `admissionNumber`, `firstName`, `lastName`, `fatherName`, `dateOfBirth`, `gender`, `contactNumber`, `guardianName`, `guardianPhone`, `address`, `className`, `educationalLevel`
- **teachers**: `employeeId`, `name`, `email`, `phone`, `specialization`, `qualifications`, `joiningDate`, `address`
- **parents**: `name`, `email`, `phone`, `relation`, `address`, `occupation`

Headers are normalized (case/space/`_`/`-`/`/` removed) and aliases include `admissionno`, `employeeno`, `father`, `guardian`, `guardiancontact`, `mobile`/`contact`. Uploads are base64-encoded `.csv` or `.xlsx` files; decoded size must be 1 byte–1,500,000 bytes with at most 1000 data rows. Duplicate keys in the file and existing database values are reported. `className` must match an existing class name exactly.

**No `User`, password, email delivery or role is created.** Teachers are linked only to an already provisioned active teacher account matching `email`; parents require an already provisioned active parent account with no existing profile. Student admission date is the import date (not the date of birth). Error reports are downloadable as `.xlsx` with `row`, `field`, `error` columns.

## Backup & Restore Contract

Without provider configuration the API does not claim success: `POST /api/backups` creates a `BackupRecord` with `status: 'failed'`, writes an admin notification and returns **502**. With a configured webhook it POSTs `Authorization: Bearer <BACKUP_WEBHOOK_TOKEN>` and JSON:

```json
{ "action": "backup", "backupId": "<BackupRecord id>", "reason": "<optional admin reason>" }
```

`action` is `backup`, `verify` or `restore`; verify sends `backupId`; restore sends `backupId`, `checksum` and a sanitized `reason`. The expected response is `{ "ok": true }`, optionally with `checksum` (string) and `sizeBytes` (non-negative number). Non-`ok`, non-2xx, malformed or timed-out (15 s) responses are recorded as failures with a sanitized reason and returned as 502.

Rules: verification requires `status: 'succeeded'`; restore requires `status: 'verified'` **and** `ALLOW_RESTORE=true` **and** body `{ confirmation: 'RESTORE', reason: <5–500 chars> }`. A backup can be restored at most once. There is **no download endpoint** and no provider credentials are bundled with this repository.

## Environment & Providers

See [Environment Variables](ENVIRONMENT_VARIABLES.md) for `JITSI_*`, `BACKUP_*`, `ALLOW_RESTORE` and `MADRASA_*`. Both external integrations are opt-in:

- **JaaS**: set `JITSI_DOMAIN=8x8.vc`, App ID, full API Key ID and RSA private key in the backend only. Startup validates key type and Key ID/App ID pairing. Without all credentials, `/api/online-sessions/provider` reports `configured: false` and join returns **503**. The official integration uses RS256; no self-hosted HS256 or anonymous fallback is used.
- **Backups**: only `BACKUP_PROVIDER=webhook` is recognized; the provider must implement the contract above. No provider credentials or example secrets are included. Restore is disabled by default.
- **Notifications**: in-app only. No SMTP/SMS provider is implemented.

## Data Model Notes

New collections: `AcademicYear`, `TimetableEntry`, `AttendancePolicy`, `ApprovalRequest`, `Promotion`, `CalendarEvent`, `Conversation`, `Message`, `Certificate`, `BackupRecord`, `OnlineSession`, `OnlineSessionAttendance`, `ImportBatch`. Existing models extended: `Student.classHistory` (append-only academic trail) and the `Notification`/`ParentNotification` type enum (absence, approval, promotion, calendar, message, certificate, backup and online-session event types; `delivery.channel` defaults to `in_app`).

**Historical academic records are never deleted.** Promotion closes the previous `classHistory` entry with `toDate`, appends a new entry, and compensation is limited to the current batch. See [Architecture](ARCHITECTURE.md#advanced-modules-architecture) for the service layer.

## Source-Contract Notes

Remaining limitation:

- `AttendancePolicy` accepts `classId` in validation, but the API reads/writes only `scopeKey: 'global'`; per-class overrides are not exposed.

Previously documented gaps that are now fixed and covered by tests:

- `ApprovalRequest` maps validated `classId` to the model's `class` field on create.
- `CalendarEvent` maps validated `classId` to `class` on create and update, and stores/audits the cancellation reason.
- Certificate detail and PDF endpoints allow teachers for accessible students, matching the certificate list.
- Online-session creation accepts an optional `teacher`; teacher callers are derived from the authenticated profile.
- Failed backup/verify/restore provider outcomes return `success: false` with HTTP 502 while preserving the persisted record.
- Administrators can open calendar event detail for any audience.

## Testing & Deployment

Advanced suites in `server/tests/` are `advanced-authorization.test.js`, `advanced-workflows.test.js` and `advanced-calculations.test.js`; run them with `npm test` / `npm test -w server`. Latest verified full run: **12 suites / 71 tests passed**. Verify the client with `npm run build -w client` (latest run passed, non-fatal chunk-size warning only). There is no lint script. See [Testing](TESTING.md) and [Deployment](DEPLOYMENT.md). No deploy, push or commit is performed by this documentation.
