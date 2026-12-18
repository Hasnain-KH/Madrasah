# Madrasa Management System

A production-oriented MERN application for managing madrasa operations across **Administrator**, **Teacher**, and **Parent** roles. The repository contains a workspace monorepo with an Express/Mongoose API (`server/`) and a Vite/React/Tailwind client (`client/`).

## Implemented Modules

- **Authentication & Onboarding**: admin-provisioned accounts only (no public signup), JWT login, forced first-login password change, server-side logout invalidation, admin-managed password resets, account history, and role-restricted routes (`admin`, `teacher`, `parent`) with matching backend RBAC.
- **Admin Panel**: dashboard metrics/analytics, users, teachers, parents, dynamic classes, students, attendance, daily reports review, permission decisions, para completions/exams, reports/exports, notifications.
- **Teacher Panel**: scoped dashboard, assigned/accessible students, attendance marking (single/bulk) and correction, daily sabq/Quran reports and correction requests, permission requests, para completion recording and examiner result submission where authorized.
- **Parent Portal**: linked-child dashboard, child list/profile/report access (read-only, row-level restricted), attendance/lesson/permission/para history, in-app notifications.
- **Student Management**: create/update/deactivate, admission number uniqueness, search/filter/pagination, transfer with current-class update while preserving historical snapshots, full history endpoint.
- **Dynamic Class Management**: create/update/deactivate classes (name/category/academic year/etc.), assign teachers, enroll students, class students/attendance/progress views.
- **Attendance**: single and bulk marking, per-student history, daily/today view, monthly/yearly summary/percentages, staff correction with access checks.
- **Daily Quran/Sabaq Reports**: teacher/admin submission, student/date/subject/status filters, correction request flow, admin review, in-app admin notifications on submission.
- **Permissions (Ijazat)**: staff request creation, pending/approved/rejected workflow, admin decision/remarks, parent/admin notifications.
- **Para Completion & Examinations (1–30)**: completion records, exam scheduling, examiner assignment/result submission, pass/fail, retest attempts, published results/history, parent/admin notifications.
- **Reports & Analytics**: full student history report, monthly/yearly/period filtering, PDF and Excel exports, dashboard/analytics aggregates and chart data.
- **Internationalization & UI**: English/Urdu language toggle with RTL document direction, responsive layouts/components.
- **Audit & Security Controls**: audit logging for key actions, helmet/CORS/compression/rate limiting, Zod request validation, centralized error handling, Mongoose models/indexes.
- **Advanced Operations (additive)**: timetable with class/teacher conflict checks, attendance insights and absence follow-up, an Approval Center that aggregates existing permission/Sabaq-correction workflows, academic-year promotion with append-only class history, audience-scoped calendar, derived teacher-performance indicators, teacher/parent messaging with admin report moderation, ID cards and evidence-checked certificates, bulk profile import, audit/backup administration and online-class scheduling.
- **Access Model for Advanced Modules**: admin-only writes; teacher/parent row-level scope via server helpers; sensitive actions (promotion commit, certificate issue, backup/restore, import, online join) use a tighter rate limit; frontend role checks are UX only.
- **Optional Providers**: short-lived Jitsi JWT links and webhook-recorded backups are opt-in environment configuration; no live video, provider credentials or backup storage are bundled.

## Repository Structure

```text
.
├─ client/                 # Vite + React frontend
│  ├─ src/api/             # Axios client, auth/error interceptors, file download helper
│  ├─ src/components/      # Layout, route guards, shared UI, charts
│  ├─ src/context/         # Auth and i18n (EN/UR, RTL) providers
│  ├─ src/pages/           # Role/module pages
│  └─ src/utils/           # authStorage (secure remember-me persistence)
├─ server/                 # Express + Mongoose API
│  ├─ src/config/          # env loading and MongoDB connection
│  ├─ src/controllers/     # Request handlers/business workflows
│  ├─ src/middleware/      # auth, validation, errors, rate limiting
│  ├─ src/models/          # Mongoose schemas and indexes
│  ├─ src/routes/          # API route modules
│  ├─ src/scripts/         # Seed script (exported runSeed + production gates)
│  ├─ src/services/        # audit, notifications, reports, PDF/Excel, timetable, advanced access, imports, Jitsi tokens
│  ├─ src/utils/           # validators (incl. advanced schemas), scope/access, HTTP helpers, errors
│  └─ tests/               # Jest + Supertest + mongodb-memory-server tests
├─ docs/                   # Project documentation
├─ package.json            # Workspace scripts (dev/build/test/seed)
└─ README.md
```

## Quick Start (Local)

### Prerequisites
- Node.js **>= 20** (see root `package.json` engines)
- npm (workspace-compatible)
- MongoDB instance/URI (local MongoDB or Atlas) for running the API outside tests

### 1) Install dependencies
```bash
npm install
```

### 2) Configure environment
From the repository root, copy the example and edit the copy:
```bash
# PowerShell
Copy-Item server\.env.example server\.env
# macOS/Linux
# cp server/.env.example server/.env
```
In `server/.env`:
- Replace the `MONGO_URI` placeholder from `server/.env.example` with a real MongoDB Atlas connection string (see [MongoDB Configuration](docs/MONGODB_CONFIGURATION.md)).
- Set `JWT_SECRET` to a strong, unique random value of at least 32 characters.
- Set `SEED_ADMIN_PASSWORD` to a strong password (12+ characters with upper, lower, number and symbol). **There is no default admin password.**

`server/src/config/env.js` always loads `server/.env` (anchored to that file, regardless of the current working directory), and values already supplied by the shell/CI take precedence over the file. In production the server fails fast if `MONGO_URI` is missing/placeholder, `JWT_SECRET` is weak/placeholder, or `CORS_ORIGINS` is `*` (wildcard CORS is development-only). Advanced module variables (`JITSI_*`, `BACKUP_*`, `ALLOW_RESTORE`, `MADRASA_*`) are present in `server/.env.example` with empty or disabled defaults; fill them only when enabling those features. See [Environment Variables](docs/ENVIRONMENT_VARIABLES.md).

### 3) Bootstrap the first Admin
```bash
npm run seed
```
Requires a reachable `MONGO_URI`. The first Admin can only be created by this seed/bootstrap step; there is no public signup. The command ensures the admin account and, by default outside production, local demo teacher/examiner/parent records, a class, students and guardian links. `SEED_DEMO_DATA` defaults to `false` in production; enabling demo data there also requires an explicit strong `SEED_DEMO_PASSWORD`. Re-running is idempotent and no passwords are logged. See [Accounts & Onboarding](docs/ACCOUNTS_ONBOARDING.md).

### 4) Run in development
```bash
npm run dev              # API + web together
# or run separately:
npm run dev:server
npm run dev:client
```
- Web: `http://localhost:5173` (Vite; proxies `/api` to the API by default)
- API: `http://localhost:5000` (default)
- Health check: `GET http://localhost:5000/api/health`

### 5) Build and test
```bash
# PowerShell: use the API origin for the deployment being built.
$env:VITE_API_URL="https://api.example.org/api"
npm run build
npm test
```
Production builds require `VITE_API_URL` to be an HTTPS API origin ending in `/api`.

## Accounts & Onboarding (at a glance)

- **No public signup** page or API; users cannot choose or escalate roles. Only an Admin provisions accounts.
- **First login** with a temporary password redirects from `/login` to `/change-password`. Until it is changed, the server blocks every other API route (403 "Password change required before continuing").
- **Role pages**: Admin `/admin`, Teacher `/teacher`, Parent `/parent`; management pages `/admin/users`, `/admin/teachers`, `/admin/parents`, `/admin/classes`.
- **Password lifecycle**: Admin reset via `POST /api/users/:id/reset-password` → temporary password + forced change on next login. Password change/reset/logout increment a token version so older JWTs stop working.
- **Credential delivery**: the system sends no email or SMS. Passwords must be handed to users out-of-band; the UI states this explicitly and never claims delivery.
- **Parent access**: only students explicitly linked by an Admin are visible; no admission-number-based claiming.
- **Not implemented**: invitation-token registration and email/SMS forgot-password. Recovery is Admin-managed only.

Full details: [Accounts & Onboarding](docs/ACCOUNTS_ONBOARDING.md).

## Default Seed Accounts
Emails are fixed/defaulted in code; passwords are intentionally not reproduced here.

| Role | Email (source / default) | Password source |
| --- | --- | --- |
| Admin | `SEED_ADMIN_EMAIL` (default `admin@madrasa.local`) | **Required** `SEED_ADMIN_PASSWORD`; no default |
| Teacher | `teacher@madrasa.local` | Development default in `server/src/scripts/seed.js`; production demo uses `SEED_DEMO_PASSWORD` |
| Examiner (teacher, `isExaminer=true`) | `examiner@madrasa.local` | Same as teacher demo password |
| Parent | `parent@madrasa.local` | Same as parent demo password |

> Demo accounts are off by default in production. Change or remove seed/demo accounts before any shared deployment, and never publish default demonstration passwords.

## Documentation
- [Architecture](docs/ARCHITECTURE.md)
- [Installation Guide](docs/INSTALLATION.md)
- [Accounts & Onboarding](docs/ACCOUNTS_ONBOARDING.md)
- [Environment Variables](docs/ENVIRONMENT_VARIABLES.md)
- [MongoDB Configuration](docs/MONGODB_CONFIGURATION.md)
- [Backend API Documentation](docs/BACKEND_API.md)
- [Frontend Setup Guide](docs/FRONTEND_SETUP.md)
- [Testing Guide](docs/TESTING.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Vercel Deployment](docs/VERCEL_DEPLOYMENT.md)
- [Admin & Teacher Usage Guide](docs/USAGE_ADMIN_TEACHER.md)
- [Parent Portal Usage Guide](docs/USAGE_PARENT.md)
- [Advanced Modules](docs/ADVANCED_MODULES.md)

## Important Notes / Limitations
- **Live MongoDB integration is not verified in this environment**: the configured Atlas URI was present but unreachable (`ECONNREFUSED`); automated tests and live API/UI verification used an ephemeral in-memory MongoDB. Configure a reachable `MONGO_URI` and validate with `npm run seed` + `npm run dev` in your environment.
- **Notifications are in-app only**: `server/.env.example` contains runtime variables only (no `SMTP_URL` / `SMS_PROVIDER_URL`), and no external provider integration is implemented. Email/SMS delivery is a manual future integration and must not be assumed.
- **No public signup, invitation tokens, or email/SMS recovery** are implemented. All account creation, activation and password resets are Admin-managed.
- **No lint script is configured** in root/server/client `package.json` (validation available: `npm test`, `npm run build`).
- `client/dist/` is present in the workspace; rebuild as needed for deployment.
- Client production builds may emit a Vite chunk-size warning (non-fatal).
- **JaaS is not activated by default**: without `JITSI_APP_ID`, `JITSI_KEY_ID` and `JITSI_PRIVATE_KEY`, online-session scheduling works but joining returns 503. Configure `JITSI_DOMAIN=8x8.vc` and the other credentials on the backend only. Tokens are short-lived, exact-room RS256 JWTs; the IFrame API receives them in memory only. Do not claim live video is active until tested with synthetic users.
- **Backup provider is not configured by default**: only `BACKUP_PROVIDER=webhook` plus URL/token enables provider calls; otherwise a backup records a failed outcome (502). Verify needs a succeeded backup; restore needs a verified backup, `ALLOW_RESTORE=true` and exact `RESTORE` confirmation. No backup download endpoint or bundled provider credentials exist.
- **SMTP/SMS delivery is not implemented**: all advanced notifications are in-app only; no external email/SMS provider is included.
- **Live Atlas/provider validation is not performed here**: prior test runs used an ephemeral in-memory MongoDB; real MongoDB connectivity, Jitsi meetings and webhook backups must be validated in the target environment.
- **Latest local verification**: `npm test` — 17 suites / 89 tests passed. The Vite production bundle also built successfully in memory with a configured API URL; existing `client/dist` files were left untouched. This does not verify live MongoDB, Redis, Cloudinary, Jitsi, backup providers, or Vercel deployment. No lint script is configured.

## License
Internal/project use unless otherwise specified.
