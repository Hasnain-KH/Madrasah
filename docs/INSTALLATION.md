# Installation Guide

## Prerequisites
- **Node.js**: `>= 20` (required by root `package.json` `engines`)
- **npm**: compatible with npm workspaces
- **MongoDB**: local server or hosted MongoDB/Atlas connection string (required to run API with persistent data; tests use in-memory MongoDB)
- **Git** (optional): repository is already a git working copy in this environment

## 1. Get the source
Use the existing project folder/workspace. If cloning elsewhere:
```bash
git clone <repository-url>
cd Madrasah
```

## 2. Install dependencies (root workspace)
From repository root:
```bash
npm install
```
This installs root dev tooling (e.g. `concurrently`) and workspace dependencies for `server` and `client`.

## 3. Create server environment file
Windows PowerShell:
```powershell
Copy-Item server\.env.example server\.env
```
macOS/Linux:
```bash
cp server/.env.example server/.env
```
Then edit `server/.env`:
- Replace the `MONGO_URI` placeholder with a real MongoDB Atlas connection string (see `docs/MONGODB_CONFIGURATION.md`)
- Replace the `JWT_SECRET` placeholder with a strong random secret of at least 32 characters
- Set `SEED_ADMIN_PASSWORD` to an explicit strong password (12+ characters with upper, lower, number and symbol). There is no default Admin password.
- Adjust `CORS_ORIGINS`, `PORT`, and demo seed values as needed

`server/src/config/env.js` loads `server/.env` regardless of the current working directory; shell/CI environment variables win over file values. Production fails fast on a missing/placeholder `MONGO_URI`, a weak/placeholder `JWT_SECRET`, or `CORS_ORIGINS=*` (wildcard CORS is development-only).

## 4. Bootstrap the first Admin / seed demo data
```bash
npm run seed
```
- Requires a reachable `MONGO_URI`.
- **The first Admin can only be created here** — there is no public signup. `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` are required; weak/placeholder passwords are rejected and never logged.
- Outside production, demo teacher/examiner/parent accounts, a class, students and guardian links are also ensured by default. `SEED_DEMO_DATA` defaults to `false` in production; enabling it there requires a strong `SEED_DEMO_PASSWORD`.
- The seed is idempotent: it reactivates demo guardian links, keeps demo class teachers assigned, and does not log passwords. Demo passwords are defined in `server/src/scripts/seed.js` and are not reproduced in documentation.
- After the first login with a temporary password, the user is forced to change it at `/change-password` before any other page is accessible. See [Accounts & Onboarding](ACCOUNTS_ONBOARDING.md).

## 5. Run the application (development)
Start API + web together:
```bash
npm run dev
```
Or run separately:
```bash
npm run dev:server
npm run dev:client
```

Default local endpoints:
- API: `http://localhost:5000`
- Client (Vite dev server): `http://localhost:5173`
- Health check: `GET http://localhost:5000/api/health`

In development, Vite proxies `/api` to `http://localhost:5000` (see `client/vite.config.js`), so the default client config works without setting `VITE_API_URL`.

## 6. Production build (client)
```bash
npm run build
```
Outputs static assets to `client/dist/`.

## 7. Run automated tests
```bash
npm test
```
Runs server Jest/Supertest suites with `mongodb-memory-server` (no external MongoDB required for tests). Test scripts set `NODE_ENV=test`; `server/tests/globalSetup.js` supplies `MONGOMS_URI` (not `MONGO_URI`), and the Jest config lives in `server/package.json` (there is no `server/jest.config.js`). Client build validation is `npm run build`.

## Common scripts (root `package.json`)
| Command | Description |
| --- | --- |
| `npm install` | Install workspace dependencies |
| `npm run dev` | Run server and client concurrently |
| `npm run dev:server` | Run API with nodemon |
| `npm run dev:client` | Run Vite dev server |
| `npm run build` | Build client (`client/dist`) |
| `npm start` | Start API (`node src/server.js`) |
| `npm test` | Run server tests |
| `npm run test:watch` | Watch mode for server tests |
| `npm run seed` | Seed database using `server/.env` / defaults |

There is no `lint` script in root, `server`, or `client`; use `npm test` and `npm run build` for validation.

## Troubleshooting
- **MongoDB connection errors on start/seed**: verify `MONGO_URI`, network access, credentials, and that MongoDB is running/reachable.
- **CORS errors in browser**: ensure client origin is included in `CORS_ORIGINS` (or use dev proxy). In production mode, non-listed origins are rejected by server CORS logic.
- **401/session expired**: client clears token and redirects to `/login` on unauthorized API responses. Sign-out also invalidates the JWT server-side.
- **403 "Password change required before continuing"**: the account still has a temporary password. Open `/change-password` and set a new one; other API routes are blocked until then.
- **`npm run seed` rejects the password**: `SEED_ADMIN_PASSWORD` (and `SEED_DEMO_PASSWORD` when demo data is enabled in production) must be strong and non-placeholder; see [Accounts & Onboarding](ACCOUNTS_ONBOARDING.md).
- **Port conflicts**: change `PORT` (server) and/or Vite port (`client/vite.config.js` or Vite CLI flags).
- **Tests fail downloading MongoDB binary**: `mongodb-memory-server` may need network access on first run/cache warmup depending on environment.
