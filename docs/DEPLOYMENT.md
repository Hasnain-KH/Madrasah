# Deployment Guide

This project ships as a **Node/Express API** (`server/`) and a **Vite React SPA** (`client/`). Deploy them according to your infrastructure (single host, split web/API, containerized, or PaaS). The steps below reflect the actual implementation and scripts.

For the selected two-project Vercel setup, see [Vercel Deployment](VERCEL_DEPLOYMENT.md) for exact project settings, Preview/Production isolation, and release checks.

## 1. Prerequisites
- Node.js >= 20 on build/runtime hosts (as required)
- Reachable MongoDB instance/cluster (`MONGO_URI`)
- Secure secrets/config management for `.env` values (especially `JWT_SECRET`)
- HTTPS termination (recommended) and trusted domain/CORS configuration

## 2. Configure environment (server)
Create `server/.env` (or inject env vars in your platform) with production-appropriate values:

```env
NODE_ENV=production
PORT=5000
HOST=0.0.0.0
MONGO_URI=<your-production-mongodb-uri>
JWT_SECRET=<long-random-secret>
JWT_EXPIRES=7d
CORS_ORIGINS=https://your-frontend-domain.example
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX=300
AUTH_RATE_LIMIT_MAX=20
UPSTASH_REDIS_REST_URL=<https Upstash Redis REST endpoint>
UPSTASH_REDIS_REST_TOKEN=<server-only Upstash token>
REDIS_KEY_PREFIX=madrasah:production
TRUST_PROXY_HOPS=1
# Optional seed vars only if you intentionally seed this environment
# SEED_ADMIN_EMAIL=...
# SEED_ADMIN_PASSWORD='REPLACE_WITH_STRONG_PASSWORD'   # required, strong (12+ chars: upper/lower/digit/symbol); no default
# SEED_ADMIN_NAME=...
# SEED_DEMO_DATA=false      # defaults to false in production
# SEED_DEMO_PASSWORD='REPLACE_WITH_STRONG_PASSWORD'    # required if SEED_DEMO_DATA is enabled in production
```

Notes:
- `server/src/config/env.js` loads `server/.env` regardless of the current working directory; shell/CI values override file values.
- Production fails fast on a missing/placeholder `MONGO_URI`, a weak/placeholder `JWT_SECRET` (< 32 chars), non-exact/non-HTTPS `CORS_ORIGINS`, or missing Upstash Redis credentials/key namespace. Wildcard CORS is development-only; list production origins explicitly.
- The production rate limiters require Upstash Redis REST credentials and fail closed if Redis is unavailable. Local development can omit the credentials and uses the in-memory limiter.
- Set `JWT_SECRET` to a strong, unique value; never use the dev fallback.
- There is no default Admin password: `SEED_ADMIN_PASSWORD` must be an explicit strong value when seeding. New, changed, and reset account passwords require at least 12 characters, upper- and lowercase letters, a number, and a symbol; common passwords are rejected. `SEED_DEMO_DATA` defaults to `false` in production; enabling it requires a strong `SEED_DEMO_PASSWORD`. Demo accounts are disabled by default and should not be deployed.
- Accounts are provisioned by an Admin only (no public signup/invitation tokens); temporary passwords force a change at first login and are delivered out-of-band. Email/SMS delivery is not implemented; external notifications are a manual future integration.

## 3. Install, test and build
From repository root:
```bash
npm ci
npm test
npm run build
```
- `npm run build` produces static frontend assets in `client/dist/`.
- If frontend and API are hosted on different origins, build the client with `VITE_API_URL` pointing to the API base (e.g. `https://api.example.com/api`):
  ```bash
  # example (bash)
  VITE_API_URL=https://api.example.com/api npm run build -w client
  # PowerShell
  # $env:VITE_API_URL="https://api.example.com/api"; npm run build -w client
  ```

## 4. Database preparation
- Provision MongoDB and set `MONGO_URI`.
- Bootstrap the first Admin (no public signup) with an explicit strong password:
  ```bash
  npm run seed
  ```
  `SEED_ADMIN_PASSWORD` is mandatory; there is no default. Demo data is off by default in production. **Do not** deploy with demonstration credentials; override/remove demo accounts for shared/production environments. See [Accounts & Onboarding](ACCOUNTS_ONBOARDING.md).
- Ensure backups, monitoring, and network/security controls are in place.

## 5. Run the API
```bash
npm start
```
(Equivalent: `npm run start -w server` → `node src/server.js`)

Recommendations:
- Run under a process manager (PM2/systemd/container orchestrator) with restart policies and log collection.
- Place behind a reverse proxy/load balancer for TLS, compression, timeouts, and request limits as needed.
- Health endpoint: `GET /api/health`.

## 6. Serve the frontend
Options:
- **Static hosting/CDN**: deploy `client/dist/` (Netlify/Vercel/S3+CloudFront/Nginx static site, etc.) and configure SPA fallback to `index.html`.
- **Behind reverse proxy**: serve `client/dist/` via Nginx/Apache and proxy `/api` to the Node server if same-origin routing is desired.
- Ensure the frontend can reach the API (`VITE_API_URL` / proxy config) and CORS allows the frontend origin.

### SPA routing
Configure rewrites so all non-file routes resolve to `index.html` (client uses React Router).

## 7. Post-deployment verification
- `GET /api/health` returns `{ success: true, status: 'ok', uptime }` (no `data`, `service`, or `timestamp` fields)
- Login works for provisioned users; JWT-protected endpoints respond correctly
- A temporary password forces `/change-password` and blocks other APIs until changed; after the change the fresh JWT works and the old one is rejected
- Role access and row-level restrictions behave as expected (admin/teacher/parent)
- Core workflows: student/class management, attendance, daily reports, permissions, para exams, notifications, report exports
- PDF/Excel downloads succeed for authorized users
- CORS, HTTPS, and rate limiting operate as intended

## 8. Operational considerations
- **Secrets**: rotate `JWT_SECRET` carefully (invalidates existing tokens).
- **Rate limits**: production general, login, and sensitive-action limits share atomic Redis state. Tune `RATE_LIMIT_*` for expected traffic; login limiter skips successful requests by design. Redis failures fail closed.
- **Logging/monitoring**: capture stdout/stderr and platform logs; audit logs are stored in MongoDB (best-effort writes).
- **Scaling**: app is stateless at API layer aside from DB; JWT auth supports horizontal scaling if all instances share config/secrets and DB.
- **Data integrity**: historical records use snapshots; transfers update current student placement without rewriting history.

## Manual production checklist
- [ ] Set `NODE_ENV=production` (in `server/.env` or injected by the platform).
- [ ] Use a real MongoDB Atlas URI; verify cluster network access/IP allowlist and DB user credentials.
- [ ] Set a strong, unique `JWT_SECRET` (at least 32 chars, non-placeholder).
- [ ] Set explicit `CORS_ORIGINS` to the trusted frontend origins (never `*` in production).
- [ ] Run `npm ci`, `npm test`, `npm run build`, then `npm run seed` if this environment is intentionally seeded.
- [ ] Run the API behind TLS/a reverse proxy; serve `client/dist` with SPA rewrites.
- [ ] Restrict DB user privileges and rotate credentials/secrets; avoid default seed accounts in shared environments.
- [ ] Verify `GET /api/health` and login for admin/teacher/parent roles with correct scoping.

## Remaining manual configuration (environment-specific)
- Provide/secure a real `MONGO_URI` and verify live connectivity/workflows in the target environment.
- Set production `JWT_SECRET`, `CORS_ORIGINS`, and frontend `VITE_API_URL`.
- Configure reverse proxy/TLS, SPA rewrites, backups, monitoring, and user/account provisioning.
- Change/remove default seeded credentials if seeding was performed.
- If external email/SMS notifications are required, implement and verify a provider integration (not included).

## Advanced Module Configuration (production)

Add the following to the injected server environment (`server/.env` is loaded but is not the only source; shell/CI values win). These optional variables are listed as placeholders in `server/.env.example`. No provider credentials are included in the repository.

```env
# Branding for ID cards/certificates
MADRASA_NAME=<display name>
MADRASA_LOGO_URL=<https URL or empty>
MADRASA_ADDRESS=<address or empty>

# Online classes (optional; all four required to enable JaaS)
JITSI_DOMAIN=8x8.vc
JITSI_APP_ID=<JaaS App ID>
JITSI_KEY_ID=<full AppID/key-suffix ID>
JITSI_PRIVATE_KEY=<server-only RSA PEM>

# Backups (only webhook is recognized; unconfigured backup returns 502)
BACKUP_PROVIDER=webhook
BACKUP_WEBHOOK_URL=<https backup service endpoint>
BACKUP_WEBHOOK_TOKEN=<server-only bearer token>
ALLOW_RESTORE=false
```

- **Reverse proxy / CORS / JWT**: terminate TLS at the proxy, forward `/api` to the Node process, keep `CORS_ORIGINS` as an explicit list of HTTPS frontend origins (never `*` in production), serve the SPA with `index.html` fallback, and inject the same strong `JWT_SECRET` on every API instance. `TRUST_PROXY_HOPS` defaults to one in production (zero for local direct development); verify it against the actual proxy chain.
- **JaaS**: use the App ID, full API Key ID and downloaded RSA private key from the 8x8 Developer Console. Set them only in backend Vercel environment variables (separate Preview/Production values). The API issues RS256 exact-room JWTs; keys never reach the frontend. Without credentials, scheduling works and join returns 503. Do not advertise live video until a synthetic-user meeting is verified in the target environment. See the [JaaS setup](ENVIRONMENT_VARIABLES.md#jaas-provider-setup-requirements).
- **Backups**: the API only records outcomes. The webhook provider must POST-handle `{ action: 'backup'|'verify'|'restore', backupId, reason?/checksum? }` with the configured bearer token and return `{ ok: true, checksum?, sizeBytes? }` (15 s timeout). Keep `ALLOW_RESTORE=false` until an operator intentionally enables it; restore additionally requires a verified backup and exact `RESTORE` confirmation. There is no download endpoint. Failed/unconfigured backups return 502, not success.
- **Sensitive rate limits**: `sensitiveLimiter` applies to promotion commit, certificate issue, backup create/verify/restore, import preview/commit and online-session join (`max(5, floor(RATE_LIMIT_MAX / 10))` per window). Tune `RATE_LIMIT_MAX`/`RATE_LIMIT_WINDOW_MS` for expected traffic; verify the limiter in a non-test environment because tests disable it.
- **Monitoring**: watch audit logs at `/api/audit` (admin only) for `BACKUP_FAILED`, `RESTORE_FAILED`, `STUDENTS_PROMOTED`, `IMPORT_COMMITTED`, `CERTIFICATE_*`, `ONLINE_*` and conversation moderation actions. Audit writes are best-effort, so also collect application stdout/stderr and provider-side logs. Monitor failed backup records and in-app `backup_failed` notifications.
- **Data integrity**: real MongoDB connectivity must be verified in the target environment (`npm run seed` + `npm run dev` / live API checks). Historical academic records are never deleted; promotion compensation is limited to the current batch. There is no built-in restore of a MongoDB dump without the external provider.
- **Client build**: ensure all imported page modules in `client/src/App.jsx` resolve before shipping `client/dist/`; run `npm run build -w client` in the release pipeline. The Vite chunk-size warning is non-fatal. There is no lint script.

### Additional post-deployment checks
- `GET /api/online-sessions/provider` matches the intended Jitsi configuration state; unconfigured join returns 503.
- `GET /api/backups/config` shows no secret and reflects `restoreEnabled` accurately; a test backup with no provider produces a failed record/502.
- Admin-only advanced routes (audit, imports, backups, promotion commit, certificate issue) reject teacher/parent tokens; teacher/parent communication and online-session access are row-scoped.
- Bulk import preview/commit does not create `User` records and the error report downloads.
- PDF/Excel exports for advanced reports succeed for authorized roles.

## Status of This Documentation Pass

No deployment, push or commit was performed while producing these docs. Live MongoDB connectivity, Jitsi meeting quality and backup webhook behaviour still require verification in the target environment.
