# Testing Guide

## Automated Tests (Server)
The project includes Jest + Supertest integration-style tests for the API using **`mongodb-memory-server`** (in-memory MongoDB).

### Run tests
From repository root:
```bash
npm test
```
Watch mode:
```bash
npm run test:watch
```
Directly in `server/`:
```bash
npm run test -w server
```

### Test environment details
- `NODE_ENV=test` (set by the `npm test` / `npm run test:watch` scripts)
- `NODE_OPTIONS=--experimental-vm-modules` for ESM/Jest
- Jest config: the `jest` field in `server/package.json` (there is no `server/jest.config.js`)
  - `globalSetup`: `server/tests/globalSetup.js` (starts in-memory Mongo server unless one is supplied, and sets `MONGOMS_URI` for tests — **not** `MONGO_URI`)
  - `globalTeardown`: stops in-memory Mongo server
  - `setupFilesAfterEnv`: `server/tests/setup.js` (app/DB lifecycle hooks per test context as configured)
- Test helpers: `server/tests/helpers.js` (factories, auth helpers, request wrappers)

### Test suites (actual files)
- `server/tests/auth.test.js` — login/JWT, auth/me, password change, validation, RBAC guard
- `server/tests/onboarding.test.js` — seed gates/no default admin password, bcrypt provisioning, forced first login and server-side block, password-change/reset/logout token invalidation, parent linking and row-level access, in-app notification, profile status sync, admin-only account history
- `server/tests/security.test.js` — malformed tokens/unknown routes/errors, validation details, role restrictions/data isolation
- `server/tests/authorization-regressions.test.js` — RBAC/scope regressions including deactivated users and teacher/parent isolation
- `server/tests/students.test.js` — student CRUD/validation/search, teacher/parent scoping, transfer/history preservation
- `server/tests/classes.test.js` — dynamic class create/assign/enroll/listing, uniqueness constraints, RBAC
- `server/tests/attendance.test.js` — single/bulk attendance, duplicates/idempotency, summaries/history, correction
- `server/tests/reports-permissions.test.js` — daily report submission/notifications/correction/review, permission workflow/decisions/notifications
- `server/tests/para-workflow.test.js` — end-to-end para completion/scheduling/examiner result/retest/history/notifications/access control
- `server/tests/advanced-authorization.test.js` — role gates, unauthenticated denials and teacher/parent row-level isolation across advanced prefixes
- `server/tests/advanced-workflows.test.js` — timetable conflicts, approvals/corrections, promotion preview/commit and history preservation, calendar class persistence, messaging, certificate evidence, CSV/XLSX import preview/commit, backup/restore gating, audit immutability and online-session lifecycle
- `server/tests/advanced-calculations.test.js` — absence policy/summary calculations, performance indicators, provider configuration reporting, Jitsi-gated joins and online attendance separation from physical Attendance/Sabaq
- (plus shared setup/global files)

Run only the onboarding suite:
```bash
npm test -w server -- tests/onboarding.test.js
```

### Latest verified run (after all fixes)
- **Command**: `npm test` → PASS — **12 suites, 71 tests** (343 s), including the 3 advanced suites (25 advanced tests).
- **Command**: `npm run build -w client` → PASS — 2096 modules transformed; only the non-fatal Vite chunk-size warning.
- Earlier targeted onboarding run: `npm test -w server -- tests/onboarding.test.js` → PASS — 1 suite, 11 tests.
- Jest `testTimeout` is 120 s in `server/package.json` so integration suites remain stable on slower machines.

## Build Validation (Client)
```bash
npm run build
# Equivalent explicit workspace build:
npm run build -w client
```
- Builds Vite/React client to `client/dist/`
- Latest verified run: PASS (chunk-size warning observed, non-fatal)
- The Vite chunk-size warning is non-fatal; it is not a test failure.

## Lint / Static Validation
- There is no configured `lint` script in root, `server/package.json`, or `client/package.json`.
- Available validation commands in this repo: `npm test` (server Jest/Supertest suites), `npm run build` (client build).

## Manual / Workflow Testing Checklist
Recommended with a real MongoDB (`MONGO_URI`) and seeded data:

1. **Auth/RBAC**: login as admin/teacher/parent; verify allowed routes and 401/403 behavior; password change.
2. **Admin**: create/manage users, teachers, parents, classes (assign teachers/enroll students), students (create/update/transfer/deactivate), review daily reports, decide permissions, schedule para exams, view dashboards/analytics, export PDF/Excel.
3. **Teacher**: view only accessible students/classes; mark/correct attendance; submit daily reports and correction requests; create permission requests; record para completions; submit assigned examiner results.
4. **Parent**: view only linked children; access child profile/history/report; view notifications and para/permission outcomes.
5. **History integrity**: transfer student and confirm prior attendance/reports/permissions/para records remain intact.
6. **I18n/UI**: toggle English/Urdu and verify RTL layout and key labels (including admission number labels in student views/forms).
7. **Exports**: generate and download student PDF/Excel reports for permitted users.
8. **Onboarding**: bootstrap the Admin with `npm run seed` (no public signup); log in with a provisioned temporary password and confirm the forced redirect to `/change-password`, that other pages/APIs are blocked, and that changing it restores access.
9. **Admin account management**: create teacher/parent accounts, confirm linked `User` + profile records and bcrypt hashes, reset a password (old sessions invalidated), activate/deactivate, and inspect account history.
10. **Parent scoping**: confirm only explicitly linked children appear and that non-linked child reports return 403; unlink and deactivate then confirm access is removed.

## Advanced Module Suites

The advanced modules are covered by three server suites in `server/tests/`:

- `advanced-authorization.test.js` — role gates and teacher/parent row-level isolation across the new prefixes (including admin-only writes and no cross-child access).
- `advanced-workflows.test.js` — timetable conflicts, approval aggregation/corrections, preview/commit promotion with class-history preservation, calendar `classId` persistence, messaging/moderation, certificate evidence, CSV/XLSX import preview/commit, backup/restore gating, immutable audit logs and online-session lifecycle/join.
- `advanced-calculations.test.js` — absence threshold/window and summary percentage, attendance submission counts, performance indicators, provider configuration reporting, Jitsi-gated joins and online attendance separation from physical Attendance/Sabaq.

**Verified status:** all three files are present and pass. Latest full-suite result is 12 suites / 71 tests passed. Re-run them with:

```bash
npm test                                  # all server suites
npm test -w server                        # equivalent explicit workspace command
npm test -w server -- tests/advanced-authorization.test.js
npm test -w server -- tests/advanced-workflows.test.js
npm test -w server -- tests/advanced-calculations.test.js
npm run build -w client
```

Rate limiting is disabled under `NODE_ENV=test`, so sensitive-action limiter behaviour is not exercised by Jest; verify it manually in a non-test environment.

### Advanced manual verification checklist

1. **Auth/RBAC**: with each role, confirm navigation visibility and that direct API calls to admin-only writes return 403; confirm UI checks are not the only gate.
2. **Timetable**: create overlapping class/teacher periods as admin (expect 409), update/soft-delete, and verify teacher/parent read scope.
3. **Absence follow-up**: tune global policy, verify threshold flags, `notify` de-duplication and that no physical Attendance record is created.
4. **Approvals**: create a request as teacher/parent, decide as admin, and confirm existing permission/correction items appear with the correct `source` without duplicates.
5. **Promotion**: preview then commit with `CONFIRM`; confirm `classHistory` append, one-completed-per-year rule, parent notification and that a forced mid-batch failure does not erase earlier history.
6. **Identity**: verify evidence-gated certificate issue, unique numbers, reprint/revoke audit, and that emergency contact is admin-only.
7. **Imports**: download all three templates, upload base64 CSV/XLSX, check oversized/invalid files, error report, 30-minute expiry and that no User/password/role is created.
8. **Backups**: with no provider configured, confirm 502 + failed record; with a test webhook confirm backup→verify→restore gating, exact `RESTORE` confirmation and no download endpoint.
9. **Online classes**: with Jitsi unconfigured confirm 503 on join; schedule/start/end, verify random room name, short-lived token, disabled recording and that online attendance is separate from physical Attendance/Sabaq.
10. **Audit**: verify advanced actions appear in `/api/audit` for admins only and that exports respect filters.

## Important Caveat
Automated tests **do not** prove integration against a real MongoDB deployment, an external Jitsi deployment or a backup webhook provider. Do not claim live MongoDB, live video or provider integration is verified unless the app has been run and workflows tested against those real systems. No deploy, push or commit is performed by this documentation pass.
