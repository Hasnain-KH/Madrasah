# Backend API Documentation

Base URL (default local): `http://localhost:5000/api`
Content type: `application/json` unless noted (file exports return binary streams).
Authentication: `Authorization: Bearer <JWT>` for protected routes.

## Response & Error Format
- **Success**: `{ "success": true, "data": <payload>, "meta"?: { total, page, limit, pages, hasNext, hasPrev } }`
- **Error**: `{ "success": false, "error": { "message": string, "details"?: [...] } }`
- Common status codes: `200`, `201`, `400` (validation/bad request), `401` (auth), `403` (RBAC/scope), `404`, `409` (conflict/duplicate), `429` (rate limit), `500`.

Validation errors (Zod) return `400` with `error.details` entries like `{ field, message }`.

## Auth & RBAC
- **Roles**: `admin`, `teacher`, `parent`
- **Middleware**: `protect` (JWT, active user), `authorize(...roles)`, `isStaff` (admin/teacher), `isAdmin`, `isTeacher`, `isParent`
- **Row-level access** (`utils/scope.js`): teachers limited to assigned/current-class students; parents limited to active linked children; admins unrestricted for student scope.

## Health
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/health` | No | Service health: `{ success: true, status: 'ok', uptime }` (no `data`, `service`, or `timestamp` fields) |

## Authentication & Users
### Auth (`/auth`)
| Method | Path | Auth | Body/Notes |
| --- | --- | --- | --- |
| POST | `/auth/login` | No (rate-limited) | `{ email, password }` → `{ token, user }`. User includes `mustChangePassword`. |
| GET | `/auth/me` | Yes | Current user profile |
| POST | `/auth/change-password` | Yes | `{ currentPassword, newPassword }` → `{ message, token, user }`. Clears `mustChangePassword`, increments `tokenVersion`, and returns a fresh JWT so the session continues. |
| POST | `/auth/logout` | Yes | Server-side logout: increments `tokenVersion`, invalidating all JWTs issued before it. Client also clears stored session. |

JWT payload is `{ sub, role, pwd, ver }`. `protect` checks the password timestamp and token version against the user, rejects inactive users, and blocks every route except `/auth/me`, `/auth/change-password` and `/auth/logout` while `mustChangePassword` is true (`403 Password change required before continuing`). New, reset, and changed passwords must be at least 12 characters with uppercase and lowercase letters, a number, and a symbol; a small common-password denylist is also applied.

### Users (`/users`, admin only)
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/users` | admin | List users. Query: `role`, `search` (name/email), `isActive`, `page`, `limit` |
| POST | `/users` | admin | Create user `{ name, email, password, role, isActive? }`. Password is bcrypt-hashed and `mustChangePassword=true`. |
| GET | `/users/:id` | admin | Get user |
| GET | `/users/:id/audit` | admin | Last 100 `AuditLog` entries for or by this user |
| PATCH | `/users/:id` | admin | Update user fields (validated; password optional in schema as applicable). Activation changes sync the linked Teacher/Parent profile. Admins cannot deactivate themselves or remove their own admin role. |
| DELETE | `/users/:id` | admin | Deactivate user (`isActive=false`) and sync the linked profile |
| POST | `/users/:id/reset-password` | admin | `{ "password": "..." }` → temporary password set, `mustChangePassword=true`, `tokenVersion` incremented (old sessions invalid), audit entry written. Response contains no password. |

Accounts are provisioned only by an Admin; there is no public signup endpoint and no invitation-token registration.

## Teachers (`/teachers`)
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/teachers` | admin, teacher | List teachers. Query: `search`, `isExaminer`, `isActive`, `page`, `limit` |
| POST | `/teachers` | admin | Create teacher + linked user account |
| GET | `/teachers/:id` | admin, teacher | Get teacher |
| GET | `/teachers/:id/students` | admin, teacher | Students assigned/accessible for teacher context (as implemented) |
| PATCH | `/teachers/:id` | admin | Update teacher/profile |
| DELETE | `/teachers/:id` | admin | Deactivate teacher |

**Create teacher body**: `name, email, password, employeeId, phone?, specialization?, qualifications?, joiningDate?, address?, subjects?, isExaminer?, isActive?`

## Parents (`/parents`)
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/parents/me/children` | parent | Linked children for logged-in parent |
| GET | `/parents/me/report/:id` | parent | Full report for a linked child (`:id` = student id) |
| GET | `/parents` | admin | List parents |
| POST | `/parents` | admin | Create parent + linked user account |
| GET | `/parents/:id` | admin | Get parent |
| PATCH | `/parents/:id` | admin | Update parent (syncs name/email/status to the linked `User`) |
| DELETE | `/parents/:id` | admin | Deactivate parent and linked `User` account |
| POST | `/parents/:id/link` | admin | Link student to parent `{ student, relation?, isPrimary? }` |
| DELETE | `/parents/:id/link/:studentId` | admin | Unlink a student from a parent (deactivates the guardian link). This is the actual unlink route; there is no `POST /parents/:id/unlink` endpoint. |

**Create parent body**: `name, email, password, phone?, relation?, address?, occupation?, isActive?`

Teacher/parent creation writes a bcrypt-hashed `User` and a linked profile in one transaction-like flow with compensating cleanup on failure, sets `mustChangePassword=true`, creates an in-app "account ready" notification, and writes an audit entry. No email or SMS is sent.

## Classes (`/classes`)
All class routes require `admin` or `teacher` (parents are not permitted). Teachers only see assigned/accessible classes via the scope helpers; all mutating routes below are admin-only.

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/classes` | admin, teacher (scoped) | List classes. Query: `search`, `category`, `academicYear`, `isActive`, `page`, `limit` |
| POST | `/classes` | admin | Create class `{ name, description?, category, academicYear?, teachers?, capacity?, startDate?, endDate?, isActive? }` |
| GET | `/classes/:id` | admin, teacher (scoped) | Class details |
| GET | `/classes/:id/students` | admin, teacher (scoped) | Students in class (access-aware as implemented) |
| GET | `/classes/:id/attendance` | admin, teacher (scoped) | Class attendance view |
| GET | `/classes/:id/progress` | admin, teacher (scoped) | Class progress view |
| PATCH | `/classes/:id` | admin | Update class |
| DELETE | `/classes/:id` | admin | Deactivate class |
| POST | `/classes/:id/teachers` | admin | Add/assign teachers `{ teachers: [teacherId,...] }` |
| DELETE | `/classes/:id/teachers/:teacherId` | admin | Remove a teacher assignment from a class |
| POST | `/classes/:id/students` | admin | Enroll students `{ students: [studentId,...], assignedTeacher? }` |

## Students (`/students`)
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/students` | authenticated | List students with scope/pagination. Query: `search`, `admissionNumber`, `classId`, `teacherId`, `enrollmentStatus`, `isActive`, `page`, `limit` |
| POST | `/students` | admin | Create student |
| GET | `/students/:id` | authenticated (scoped) | Student details |
| GET | `/students/:id/history` | authenticated (scoped) | Attendance, daily reports, permissions, para completions/tests history |
| PATCH | `/students/:id` | admin | Update student |
| PATCH | `/students/:id/transfer` | admin | Transfer student `{ classId, assignedTeacher?, note? }` (updates current assignment; history preserved) |
| DELETE | `/students/:id` | admin | Deactivate student |

**Create/update student fields (validated)**: `admissionNumber, firstName, lastName, fatherName, dateOfBirth?, gender?, contactNumber?, guardianName?, guardianPhone?, address?, admissionDate?, assignedTeacher?, currentClass?, educationalLevel?, enrollmentStatus?, photoUrl?, notes?, isActive?`

## Attendance (`/attendance`)
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/attendance` | staff (admin/teacher) | Mark single attendance |
| POST | `/attendance/bulk` | staff | Bulk mark attendance (idempotent per student/date handling as implemented) |
| GET | `/attendance/today` | authenticated | Today's attendance view |
| GET | `/attendance/summary` | authenticated | Summary/percentages (e.g. `year`, `month`, filters as implemented) |
| GET | `/attendance/student/:id` | authenticated (scoped) | Student attendance history |
| GET | `/attendance` | authenticated | List attendance with filters/pagination |
| PATCH | `/attendance/:id` | staff (scoped) | Correct attendance; allowed updatable fields: `status`, `remarks` |

**Single create body**: `{ student, date?, classId?, teacher?, status: present|absent|late|leave|half_day, remarks? }`
**Bulk body**: `{ date?, classId?, teacher?, entries: [{ student, status, remarks? }, ...] }`

## Daily Reports (`/reports`)
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/reports` | staff | Submit daily report (teacher/admin). Admin submissions must resolve/provide `teacher`. |
| GET | `/reports` | authenticated | List reports. Query: `student`, `teacher`, `status`, `subject`, `unread=true`, date filters, pagination |
| GET | `/reports/student/:id` | authenticated (scoped) | Reports for student |
| GET | `/reports/:id` | authenticated (scoped) | Report details |
| PATCH | `/reports/:id/request-correction` | staff | Request correction `{ note }` (submitting teacher/admin per access rules) |
| PATCH | `/reports/:id/review` | admin | Mark reviewed (optional note handling as implemented) |

**Create body**: `{ student, date?, classId?, teacher? (admin case), subject, surahName?, previousLesson?, newLesson?, memorizationProgress?, revision?, mistakes?, performanceRating?, remarks?, nextLessonTarget?, status?: draft|submitted }`

## Permissions / Ijazat (`/permissions`)
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/permissions` | staff | Create permission request. Teacher requests use the teacher's own profile as `requestedBy`; an admin must supply `requestedBy` referencing an **active** teacher. The client's "New Request" action is teacher-only. |
| GET | `/permissions` | authenticated | List permissions (filters: `status`, date, pagination as implemented) |
| GET | `/permissions/student/:id` | authenticated (scoped) | Student permissions |
| GET | `/permissions/:id` | authenticated (scoped) | Permission details |
| PATCH | `/permissions/:id/decision` | admin | Approve/reject `{ status: approved|rejected, adminRemarks? }` |

**Create body**: `{ student, reasonType: going_home_early|temporary_leave|leaving_classroom|other, customReason?, reason, dateTime?, expectedReturnTime?, requestedBy? }` (`requestedBy` required only for admin-created requests; must be an active teacher.)

## Para Completions & Tests (`/para`)
### Completions
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/para/completions` | staff | Record para completion (1–30) |
| GET | `/para/completions` | authenticated | List completions |
| GET | `/para/completions/student/:id` | authenticated (scoped) | Student completions |
| GET | `/para/completions/:id` | authenticated (scoped) | Completion details |
| POST | `/para/completions/:id/schedule-test` | admin only | Schedule exam / retest `{ examiner, examDate?, notes? }`; examiner must be an active teacher with examiner rights |

**Completion body**: `{ student, paraNumber, completionDate?, classId?, recordedBy?, notes? }`

### Tests
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/para/tests` | authenticated | List tests |
| GET | `/para/tests/student/:id` | authenticated (scoped) | Student test history |
| GET | `/para/tests/:id` | authenticated (scoped) | Test details |
| POST | `/para/tests/:id/result` | assigned examiner (teacher) only | Submit/publish result; the controller verifies the teacher profile matches the test's assigned examiner |

**Result body**: `{ totalMarks, obtainedMarks, mistakes?, performanceRating?, result: pass|fail, remarks?, nextRecommendation? }` (`obtainedMarks <= totalMarks` enforced)

## Reports, Exports & Analytics (`/insights` / student reports)
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/dashboard` | authenticated | Role-aware dashboard payload |
| GET | `/analytics` | authenticated | Aggregated analytics/charts data (admin/staff views as implemented) |
| GET | `/student-reports/:id/full` | authenticated (scoped) | Full historical report JSON; supports period filters (e.g. `month`, `year`, date range as implemented) |
| GET | `/student-reports/:id/pdf` | authenticated (scoped) | PDF export (binary, attachment) |
| GET | `/student-reports/:id/excel` | authenticated (scoped) | Excel export (binary, attachment) |

## Notifications (`/notifications`)
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/notifications` | authenticated | List current user's in-app notifications (pagination/filters as implemented) |
| GET | `/notifications/unread-count` | authenticated | Unread count |
| PATCH | `/notifications/read-all` | authenticated | Mark all as read |
| PATCH | `/notifications/:id` | authenticated | Mark single notification as read |

> Notifications are stored in-app only. External SMTP/SMS delivery is not implemented; it is a manual future integration.

## Validation & IDs
- Path params `:id` are validated as MongoDB ObjectIds on routes that declare `idParamSchema`.
- Date inputs accept parseable date strings; some endpoints normalize to UTC day boundaries (e.g. attendance/daily reports).
- Pagination: `page` (>=1), `limit` (capped, default varies by helper usage; see `utils/http.js`).

## Audit Logging
Key actions (login, logout, creates/updates/reviews/decisions, transfers, report generation, password changes/resets, activation changes, guardian link changes, etc.) are recorded best-effort to `AuditLog` via `services/audit.service.js`. Admins can read a user's trail at `GET /api/users/:id/audit`.

## Advanced Modules

All routes below are mounted in `server/src/routes/index.js` under `/api` and require a Bearer JWT (`protect`). Zod validation applies where noted and strips unknown fields (no mass assignment into users, roles, ownership or credentials); list responses use `page` (default 1) / `limit` (default 20, max 200) with `meta`. Sensitive actions use `sensitiveLimiter`: `max(5, floor(RATE_LIMIT_MAX / 10))` requests per window (30 by default). RBAC is checked in routes **and** controllers; teachers/parents are row-level scoped by `services/advancedAccess.js` and `utils/scope.js`. Frontend role checks are UX only. Responses/logs contain no passwords or provider secrets. See [Advanced Modules](ADVANCED_MODULES.md) for behavior and limitations.

### Timetable (`/api/timetable`) — all roles read; admin writes
| Method | Path | Roles | Body / Query / Notes |
| --- | --- | --- | --- |
| GET | `/timetable` | admin, teacher, parent | Query `classId`, `teacherId`, `dayOfWeek` (0–6), `academicYear`, `page`, `limit`; teacher sees own periods, parent sees children's classes |
| GET | `/timetable/upcoming` | all | Next 20 periods ordered by weekday/time (UTC weekday) |
| GET | `/timetable/export/pdf` | all | Binary PDF, max 500 scoped entries |
| POST | `/timetable` | admin | `{ class, teacher, subject, dayOfWeek, period, startTime: HH:mm, endTime: HH:mm, academicYear?, room?, notes?, isActive? }`; 409 on class/teacher time conflict |
| PATCH | `/timetable/:id` | admin | Partial update; re-checks conflicts excluding this entry |
| DELETE | `/timetable/:id` | admin | Soft delete (`isActive=false`); ID validated |

### Attendance Insights (`/api/attendance-insights`)
| Method | Path | Roles | Body / Query / Notes |
| --- | --- | --- | --- |
| GET | `/attendance-insights/policy` | admin (controller-enforced) | Global `AttendancePolicy` (auto-created: threshold 3, window 30 days) |
| PATCH | `/attendance-insights/policy` | admin | `absenceThreshold?` (1–60), `windowDays?` (1–365), `notifyParents?`, `notifyAdmins?`, `trackSubmission?`, `classId?` (accepted but API uses global only) |
| GET | `/attendance-insights/absent-today` | all (scoped) | `date?` (UTC day), `page`, `limit`; includes `repeatedAbsences`, `needsFollowUp` |
| GET | `/attendance-insights/repeated` | all (scoped) | `date?`, pagination; students at/above threshold in the window |
| GET | `/attendance-insights/summary` | all (scoped) | `date?`; overall/per-class counts, percentage (`leave` excluded), submission status |
| GET | `/attendance-insights/export/pdf` | all (scoped) | `date?`; binary absentee list |
| GET | `/attendance-insights/export/excel` | all (scoped) | `date?`; binary `.xlsx` absentee list |
| POST | `/attendance-insights/notify` | admin, teacher | `date?` in query or body; in-app notifications only, de-duplicated per attendance record |
| GET | `/attendance-insights/access/:id` | all | `:id` = student ID; verifies row-level access, returns `{ allowed: true }` |

### Approval Center (`/api/approvals`)
| Method | Path | Roles | Body / Query / Notes |
| --- | --- | --- | --- |
| GET | `/approvals` | admin | `status?`, `type?`, `priority?`, `search?`, pagination; aggregates ApprovalRequest + Permission + Sabaq corrections (`source` field), no duplication |
| GET | `/approvals/summary` | admin | Counts by status/type/priority |
| GET | `/approvals/mine` | all | Own `ApprovalRequest` records only, pagination |
| POST | `/approvals` | admin, teacher, parent | `{ type, student?, classId?, teacher?, title, description, priority?, dueDate?, sourceModel?, sourceId?, evidence?, remarks? }`; student row checked; admins notified. Validated `classId` is mapped to the model's `class` field |
| GET | `/approvals/:id` | all | Row-level check for requester/student |
| PATCH | `/approvals/:id/decision` | admin | `{ status: approved\|rejected\|needs_info\|completed, remarks? }`; only pending/needs_info ApprovalRequests |
| PATCH | `/approvals/corrections/:id/decision` | admin | Same body; `:id` is an existing `StudentDailyReport` with `correction_requested`; updates it in place (`reviewed`/`submitted`) |

### Promotion & Academic Years (`/api/promotion`)
| Method | Path | Roles | Body / Query / Notes |
| --- | --- | --- | --- |
| GET | `/promotion/academic-years` | all | All academic years sorted by start date |
| POST | `/promotion/academic-years` | admin | `{ label: YYYY\|YYYY/YYYY, startDate, endDate, isCurrent?, isClosed?, notes? }`; unique label; setting current clears other current flags |
| PATCH | `/promotion/academic-years/:id` | admin | Partial academic-year update |
| POST | `/promotion/preview` | admin | `{ academicYear, decision: promote\|repeat\|graduate\|inactive, studentIds (1–500), fromClass?, toClass?, reason? }` → eligible/blocked/summary |
| POST | `/promotion/commit` | admin + sensitive limiter | Preview body plus `confirm: 'CONFIRM'`; appends class history, writes snapshots, notifies parents; batch-scoped compensation on failure |
| GET | `/promotion` | all (scoped) | `academicYear?`, `decision?`, pagination; non-admins see only accessible students |

### Calendar (`/api/calendar`)
| Method | Path | Roles | Body / Query / Notes |
| --- | --- | --- | --- |
| GET | `/calendar` | all | `type?`, `classId?`, `academicYear?`, `from?`, `to?`, pagination; audience + parent class filters |
| GET | `/calendar/upcoming` | all | Events starting now or later (limit 100) |
| GET | `/calendar/export/pdf` | all | Binary, max 300 events |
| POST | `/calendar` | admin | `{ title, description?, type, startDate, endDate, allDay?, audience?, classId?, academicYear?, status? }`; notifies audience. Validated `classId` is mapped to the model's `class` field |
| GET | `/calendar/:id` | all | Audience/class visibility; cancelled events return 404 |
| PATCH | `/calendar/:id` | admin | Partial update; dates parsed |
| POST | `/calendar/:id/cancel` | admin | `{ reason }` (3–500 chars); sets `status='cancelled'`, stores `cancellationReason` and writes an audit entry |

### Teacher Performance (`/api/performance`) — admin or teacher only
| Method | Path | Roles | Body / Query / Notes |
| --- | --- | --- | --- |
| GET | `/performance` | admin, teacher | `teacher?` (admin only; teachers forced to own profile), `classId?`, `from?`, `to?`, `month?`, `year?`, `academicYear?`; derived indicators + `methodology` |
| GET | `/performance/export/pdf` | admin, teacher | Same filters; binary PDF |
| GET | `/performance/export/excel` | admin, teacher | Same filters; binary `.xlsx` with Methodology sheet |

### Communication (`/api/communication`)
| Method | Path | Roles | Body / Query / Notes |
| --- | --- | --- | --- |
| GET | `/communication` | admin, teacher, parent | `status?`, pagination; admin all, teacher/parent own conversations |
| POST | `/communication` | teacher, parent | `{ student, teacher? (parent must supply), body }`; verifies assignment/guardian link; unique conversation, first message created |
| GET | `/communication/summary` | admin, teacher, parent | `{ open, blocked, unread }` scoped to the caller |
| GET | `/communication/reports` | admin | `status?` (default `open`), pagination |
| PATCH | `/communication/reports/:messageId/:reportId` | admin | `{ status: reviewed\|dismissed }` |
| GET | `/communication/:id/messages` | teacher, parent | `unread=true?`, pagination; marks other party's messages read; admins explicitly denied |
| POST | `/communication/:id/messages` | teacher, parent | `{ body }` (1–2000); blocked conversations reject sends |
| POST | `/communication/:id/messages/:messageId/report` | teacher, parent | `{ reason }` (3–500); one open report per user |
| PATCH | `/communication/:id/status` | admin | `{ status: open\|blocked\|closed, reason? }`; records block metadata |

### Identity: ID Cards & Certificates (`/api/identity`)
| Method | Path | Roles | Body / Query / Notes |
| --- | --- | --- | --- |
| GET | `/identity/id-cards/class/:classId` | admin, teacher | `includeContact=true?` (admin only); scoped class roster |
| GET | `/identity/id-cards/:id` | admin, teacher, parent | `:id` = student; row-level scoped; same `includeContact` rule |
| GET | `/identity/id-cards/:id/pdf` | admin, teacher, parent | Binary card PDF |
| GET | `/identity/certificates` | admin, teacher, parent | `type?`, `status?`, pagination; scoped for non-admin |
| GET | `/identity/certificates/:id` | admin, teacher, parent (scoped) | Certificate detail |
| GET | `/identity/certificates/:id/pdf` | admin, teacher, parent (scoped) | Binary certificate PDF |
| POST | `/identity/certificates` | admin + sensitive limiter | `{ student, type, title, description, issueDate?, academicYear?, signatoryName, signatoryTitle, approvalRequest?, evidence? }`; evidence checks per type; generated certificate number |
| POST | `/identity/certificates/:id/reprint` | admin | Increments `printCount`; only issued certificates |
| PATCH | `/identity/certificates/:id/revoke` | admin | `{ reason }` (3–500); only issued certificates |

### Backups (`/api/backups`) — admin only
| Method | Path | Roles | Body / Query / Notes |
| --- | --- | --- | --- |
| GET | `/backups/config` | admin | `{ provider, configured, restoreEnabled, reason }`; no secrets |
| GET | `/backups` | admin | `status?`, pagination |
| POST | `/backups` | admin + sensitive limiter | `{ reason? }`; 201 on provider `ok:true`, otherwise failed record + admin notification + 502 |
| POST | `/backups/:id/verify` | admin + sensitive limiter | Requires `status: 'succeeded'`; 200/502 by provider result |
| POST | `/backups/:id/restore` | admin + sensitive limiter | `{ confirmation: 'RESTORE', reason (5–500) }`; requires verified backup + `ALLOW_RESTORE=true`; 200/502; once only |

Provider contract: POST `{ action: 'backup'\|'verify'\|'restore', backupId, reason?/checksum? }` with Bearer webhook token; expects `{ ok: true, checksum?, sizeBytes? }`. No download endpoint. Details in [Advanced Modules](ADVANCED_MODULES.md#backup--restore-contract).

### Audit Logs (`/api/audit`) — admin only
| Method | Path | Roles | Body / Query / Notes |
| --- | --- | --- | --- |
| GET | `/audit` | admin | `actor?`, `action?`, `resourceType?`, `resourceId?`, `search?`, `from?`, `to?`, `month?`, `year?`, `academicYear?`, pagination |
| GET | `/audit/summary` | admin | Total + 30-day counts by action/resource |
| GET | `/audit/actors` | admin | Up to 300 users (`name`, `email`, `role`) |
| GET | `/audit/export/pdf` | admin | Binary, max 500 logs |
| GET | `/audit/export/excel` | admin | Binary, max 2000 logs |

### Bulk Import (`/api/imports`) — admin only
| Method | Path | Roles | Body / Query / Notes |
| --- | --- | --- | --- |
| GET | `/imports` | admin | Pagination; rows stripped from list output |
| POST | `/imports/preview` | admin + sensitive limiter | `{ type: students\|teachers\|parents, fileName, contentBase64 }`; ≤1.5 MB decoded, ≤1000 rows; returns `batchId`, `rows`, `issues`, `summary`, `expiresAt` (30 min) |
| POST | `/imports/commit` | admin + sensitive limiter | `{ batchId, confirm: 'IMPORT' }`; per-row results; no users/passwords/roles created |
| GET | `/imports/template/:type` | admin | Binary `.xlsx` template |
| GET | `/imports/:id/errors` | admin | Binary `.xlsx` error report (`row`, `field`, `error`) |
| GET | `/imports/:id` | admin | Batch detail including rows/issues |

### Online Sessions (`/api/online-sessions`)
| Method | Path | Roles | Body / Query / Notes |
| --- | --- | --- | --- |
| GET | `/online-sessions/provider` | all | `{ provider, configured, domain?, note }`; configuration-required note when JaaS is unset |
| GET | `/online-sessions` | all (scoped) | `status?`, `classId?`, `from?`, `to?`, pagination |
| GET | `/online-sessions/reports` | admin, teacher | Same filters + pagination; join/leave/announcement/material counts |
| GET | `/online-sessions/reports/export/pdf` | admin, teacher | Binary, max 300 sessions |
| POST | `/online-sessions` | admin, teacher | `{ title, description?, subject?, class, teacher?, startsAt, endsAt, academicYear?, participants? (≤500) }`; `teacher` is optional in validation; teacher callers are derived from the authenticated profile, admin callers may specify an assigned teacher; teacher must be assigned to class |
| GET | `/online-sessions/:id` | all (scoped) | Admin/teacher-own/parent-linked session |
| PATCH | `/online-sessions/:id` | admin, teacher (manager) | Partial update; only `scheduled` sessions; appends history |
| POST | `/online-sessions/:id/reschedule` | admin, teacher (manager) | `{ startsAt, endsAt, reason (3–500) }`; notifies participants |
| POST | `/online-sessions/:id/cancel` | admin, teacher (manager) | `{ reason (3–500) }`; scheduled/live only |
| POST | `/online-sessions/:id/start` | admin, teacher (manager) | `scheduled` → `live`; notifies participants |
| POST | `/online-sessions/:id/end` | admin, teacher (manager) | `live` → `completed` |
| POST | `/online-sessions/:id/announcements` | admin, teacher (manager) | `{ message }` (1–1000); active session only |
| POST | `/online-sessions/:id/materials` | admin, teacher (manager) | `{ title, description?, url? }`; URL must be `http(s)` |
| POST | `/online-sessions/:id/join` | teacher, parent + sensitive limiter | `{ student? }` (parent must supply a linked, rostered participant); window starts 15 min before `startsAt`, closes at `endsAt`; returns an in-memory-use `token`, `appId`, exact `roomName`, `domain`, `expiresAt`, or **503** when unconfigured |
| POST | `/online-sessions/:id/leave` | teacher, parent | `{ student? }` for parents; records `leftAt`/`status: left` |
| GET | `/online-sessions/:id/attendance` | admin, teacher (manager) | Rows for all participants (absent defaults); `separateFromPhysicalAttendance: true` |
| POST | `/online-sessions/:id/attendance` | admin, teacher (manager) | `{ student, status: joined\|left\|absent, notes? }`; participant only, manual source |

Online participation is stored in `OnlineSessionAttendance`; issuing a token does not create an attendance record and it never marks physical `Attendance` or Sabaq reports complete. JaaS recording is disabled. Do not treat a scheduled session as live video unless JaaS is configured and verified in the target environment.
