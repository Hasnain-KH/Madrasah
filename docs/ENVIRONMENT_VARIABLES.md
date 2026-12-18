# Environment Variables

## Server (`server/.env`)

Create from `server/.env.example`:
```bash
# PowerShell
Copy-Item server\.env.example server\.env
# macOS/Linux
# cp server/.env.example server/.env
```

### Variables (actual implementation)

| Variable | Default (from code/env example) | Required | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | `development` | No locally; required as `production` in Vercel Preview and Production | Runtime mode (`development`, `test`, `production`). Affects behavior such as CORS strictness in production, error response details in non-production, rate limiter activation (disabled in tests), and audit log console output. |
| `PORT` | `5000` | No | HTTP port for the API server. |
| `HOST` | `0.0.0.0` | No | Bind host for the API server. |
| `MONGO_URI` | Local fallback in `server/src/config/env.js`; placeholder in `server/.env.example` | Yes (for real DB usage) | MongoDB connection string used by `npm start`, `npm run dev:server`, and `npm run seed`. Replace the placeholder with a real Atlas URI; production fails fast if missing/placeholder. Tests use `MONGOMS_URI` instead. |
| `JWT_SECRET` | Development-only fallback in `server/src/config/env.js`; placeholder in `server/.env.example` | Yes (set a strong secret) | Secret used to sign/verify JWTs. Use a non-placeholder value of at least 32 chars; production fails fast on weak/placeholder values. |
| `JWT_EXPIRES` | `7d` | No | JWT expiration passed to `jsonwebtoken.sign`. |
| `CLOUDINARY_CLOUD_NAME` | empty | For profile photos | Cloudinary product-environment cloud name. All three `CLOUDINARY_*` values must be set or media endpoints return 503; unrelated features keep working. |
| `CLOUDINARY_API_KEY` | empty | For profile photos | Cloudinary API key. Server-side only; never sent to the client. |
| `CLOUDINARY_API_SECRET` | empty | For profile photos | Cloudinary API secret. Server-side only; never logged or returned by the API. |
| `SEED_ADMIN_EMAIL` | `admin@madrasa.local` | No | Seeded admin account email. |
| `SEED_ADMIN_PASSWORD` | **None** — must be set explicitly | **Yes (for seeding)** | Seeded admin password. Must be strong: 12+ characters with lowercase, uppercase, digit and symbol. Placeholders/weak values are rejected; the value is never logged. |
| `SEED_ADMIN_NAME` | `System Administrator` | No | Seeded admin display name. |
| `SEED_DEMO_DATA` | `true` outside production, `false` in production | No | Whether `npm run seed` also creates demo teacher/examiner/parent accounts, classes, students and guardian links. Production requires explicit opt-in. |
| `SEED_DEMO_PASSWORD` | None | Only when demo data is enabled in production | Strong password applied to seeded demo users in production (same 12+ character rule). Development demo passwords come from `server/src/scripts/seed.js`. |
| `CORS_ORIGINS` | `http://localhost:5173` (code fallback) / local dev origins in the example | Required for split frontend/API deployments | Comma-separated allowed browser origins. In production, requests from origins not in this list are rejected and `*` is rejected at startup (wildcard CORS is development-only). Non-production middleware is permissive. |
| `RATE_LIMIT_WINDOW_MS` | `900000` (15 min) | No | Rate-limit window in milliseconds for API and auth limiters. |
| `RATE_LIMIT_MAX` | `300` | No | Max requests per window for general `/api` limiter. |
| `AUTH_RATE_LIMIT_MAX` | `20` | No | Max failed/success-tracked auth attempts per window for login limiter (`skipSuccessfulRequests: true`). |
| `UPSTASH_REDIS_REST_URL` | Empty | Required in production | HTTPS Upstash Redis REST endpoint. Production fails fast without it; local development may omit it and uses the existing in-memory limiter. |
| `UPSTASH_REDIS_REST_TOKEN` | Empty | Required in production | Upstash Redis REST bearer token. Keep it server-side and separate by Preview/Production environment. Redis request failures fail closed rather than using per-instance memory in production. |
| `REDIS_KEY_PREFIX` | `madrasah:development` locally | Required in production | Application/environment namespace prepended to every distributed rate-limit key. Use `madrasah:preview` for Preview and `madrasah:production` for Production; Vercel validates these values against its deployment environment. Other namespaces are rejected to prevent cross-application collisions. Each limiter adds its own `ratelimit:api`, `ratelimit:auth`, or `ratelimit:sensitive` segment. |
| `TRUST_PROXY_HOPS` | `0` locally; `1` in production | No | Number of trusted reverse-proxy hops used for `req.ip`. Keep `1` behind Vercel; production accepts 1–5 only. |

### Notes
- Outside automated tests, `server/src/config/env.js` loads `server/.env` via `dotenv`, anchored to that file so it works regardless of the current working directory. Values already set in the shell/CI are not overwritten by the file. Automated tests skip dotenv, clear externally supplied service settings, and use an isolated loopback MongoMemoryServer URI. The config parses integers/comma-separated origins.
- In production the server fails fast on: missing/placeholder `MONGO_URI`, weak/placeholder `JWT_SECRET` (< 32 chars), wildcard or non-HTTPS/non-origin `CORS_ORIGINS`, missing Upstash Redis credentials or `REDIS_KEY_PREFIX`, or an invalid `TRUST_PROXY_HOPS`.
- JWT payload contains `{ sub, role, pwd, ver }`; user must be active to pass `protect` middleware. `pwd` (password-change timestamp) and `ver` (`tokenVersion`) are checked on every request; password changes, Admin resets and logout increment the version so older tokens are rejected. While `mustChangePassword` is true, only `/auth/me`, `/auth/change-password` and `/auth/logout` are allowed.
- General API, authentication, and sensitive-action limits use the Upstash Redis REST store when configured. Production requires it and does not fall back to memory; local development can omit it. Rate limiting is applied to `/api` only when `NODE_ENV !== 'test'`.
- Automated tests set `NODE_ENV=test` and use `MONGOMS_URI` via `server/tests/globalSetup.js`, not `MONGO_URI`; Jest config is in `server/package.json`.
- There are no `SMTP_URL` or `SMS_PROVIDER_URL` variables in `server/.env.example` or the codebase. Notifications are in-app only; external email/SMS delivery is a manual future integration.
- For the two-project Vercel deployment, see [Vercel Deployment](VERCEL_DEPLOYMENT.md) for Root Directory settings, environment scopes, database isolation, and Preview checks.

### Cloudinary profile-photo storage

- Set all three `CLOUDINARY_*` variables in `server/.env` to enable private student/teacher photos. Missing values never stop the server: `/api/media/profile-photo` returns 503 while health, student, teacher and identity-card routes continue to work.
- APIs (Admin token required): `POST /api/media/profile-photo` (`multipart/form-data`: `file`, `resourceType=student|teacher`, `resourceId`) and `DELETE /api/media/profile-photo` (JSON: `resourceType`, `resourceId`).
- Accepted images: JPEG, PNG and WebP up to 2 MB. The server checks MIME type, magic bytes and decodes/re-encodes the image before upload. Client filenames and remote URLs are never used as storage paths.
- Uploads use the official Cloudinary Node SDK with `type: authenticated`, a server-generated public ID, `X-Robots-Tag: noindex`, and short-lived signed URLs (10 minutes) generated per authorised response. No public CDN URL or API credential is stored in MongoDB or sent to the frontend.
- Legacy `photoUrl` values remain in place until an Admin uploads or removes a photo; new photos set `photoProvider: 'cloudinary'`, `photoPublicId` and `photoFormat`. Signed URLs are regenerated on read, so they are never persisted in the database.

## Client (`client` / Vite)

Vite exposes variables prefixed with `VITE_` to client code.

| Variable | Default | Required | Description |
| --- | --- | --- | --- |
| `VITE_API_URL` | `/api` (Axios client fallback) and `http://localhost:5000` (dev proxy target fallback) | Required at production build time | Base URL for API requests. In dev, leaving unset works with Vite proxy (`/api` -> backend). Production builds require a valid HTTPS origin ending exactly in `/api` (e.g. `https://api.example.com/api`); credentials, query strings, and fragments are rejected. This value is embedded in the public frontend build and must not contain credentials. |

### Where used
- `client/src/api/client.js`: `axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api' })`
- `client/vite.config.js`: production build validation and dev server proxy configuration. The dev proxy uses only the configured API origin, while browser requests use the full `/api` URL.

## Security Recommendations
- Use a unique, high-entropy `JWT_SECRET` per environment.
- Restrict `CORS_ORIGINS` to trusted frontend origins in production.
- Never commit real `.env` secrets.
- Rotate seed/default passwords and disable/remove demo accounts outside local/testing environments. There is no default Admin password; `SEED_ADMIN_PASSWORD` is mandatory for seeding.
- Only an Admin provisions accounts; there is no public signup, invitation-token registration, or email/SMS recovery. Deliver temporary passwords out-of-band.
- Notifications are in-app only; email/SMS delivery via the SMTP/SMS placeholders is a manual future integration and is not implemented.

## Advanced Module Variables (server)

These are read by `server/src/config/env.js` and listed as placeholders in `server/.env.example`. For Vercel, configure them only in the backend project and only for the environments where the integration is enabled. No provider credentials or example secrets are included in this repository. None of these integrations is activated by default.

| Variable | Default (code) | Required | Description |
| --- | --- | --- | --- |
| `JITSI_DOMAIN` | `8x8.vc` in the example; otherwise empty | For live JaaS | Must be `8x8.vc`. Domain-only configuration leaves online classes disabled. |
| `JITSI_APP_ID` | empty | For live JaaS | App ID from the JaaS Developer Console; public identifier used as the JWT `sub`. |
| `JITSI_KEY_ID` | empty | For live JaaS | Full API Key ID (`<AppID>/<key suffix>`) from the Developer Console; written to the JWT `kid` header. |
| `JITSI_PRIVATE_KEY` | empty | For live JaaS | RSA private key PEM, server-only. Preserve multiline PEM or encode line breaks as literal `\n`; never use a `VITE_` variable. |
| `BACKUP_PROVIDER` | `none` | For backups | Only `webhook` is recognized. Any other value leaves backups unconfigured. |
| `BACKUP_WEBHOOK_URL` | empty | For backups | HTTPS endpoint that performs the actual backup/verify/restore operation. |
| `BACKUP_WEBHOOK_TOKEN` | empty | For backups | Bearer token sent to that endpoint. Never returned by `/api/backups/config`. |
| `ALLOW_RESTORE` | `false` | For restore only | Opt-in flag (`true`, `1`, `yes`, `on`); restore remains disabled unless explicitly enabled **and** the backup is verified. |
| `MADRASA_NAME` | `Madrasa Manager` | No | Branding name printed on ID cards and certificates. |
| `MADRASA_LOGO_URL` | empty | No | Optional logo URL for card/certificate data; no file upload is implemented. |
| `MADRASA_ADDRESS` | empty | No | Optional address shown in branding data. |

### JaaS provider setup requirements

- Create an App ID and API key in the 8x8 JaaS Developer Console and download/save the private key when generated; 8x8 does not retain private keys for later retrieval. Set all four variables in the backend only. The API validates the RSA key and checks that the full key ID starts with the configured App ID.
- Leave App ID, Key ID and private key empty to disable meetings. Scheduling remains available; `/api/online-sessions/provider` reports `configured: false` and join returns **503**. Partial credential configuration fails startup with a value-free configuration error.
- JaaS JWTs use `RS256`, `aud=jitsi`, `iss=chat`, `sub=<AppID>`, the exact stored room (regex matching disabled), a per-token unique participant ID, a 30-second not-before clock tolerance and an expiry no later than 15 minutes or the session end. Moderator status comes only from the assigned teacher check. The token disables recording, livestreaming, transcription, calls, file upload and visitor listing.
- The API returns the short-lived token only to an authenticated, authorized participant; it is held in React memory and passed directly to the JaaS IFrame API, never persisted in browser storage or included in a meeting URL.
- For Vercel, add all credentials only to the backend project, separately for Preview and Production. Do not copy secrets into the frontend project, frontend environment, Git, logs, screenshots or issue reports. Use separate JaaS keys/credentials per environment where the provider account permits.
- Numeric Developer Plan quotas are not stated in the official JWT/IFrame/API-key references. Verify the current account-specific quota and any concurrency limit in the JaaS Console before rollout; do not assume unlimited use. Monthly active users count distinct users active during a billing month, while concurrent participants count users connected at the same time. They are separate measures and are not interchangeable.
- Official references: [JaaS JWT](https://developer.8x8.com/jaas/docs/api-keys-jwt/), [IFrame API](https://developer.8x8.com/jaas/docs/iframe-api-integration/), [API keys](https://developer.8x8.com/jaas/docs/jaas-console-api-keys/).

### Backup provider setup and webhook contract

- Set `BACKUP_PROVIDER=webhook`, `BACKUP_WEBHOOK_URL` and `BACKUP_WEBHOOK_TOKEN`. The API itself performs **no** database dump, cloud storage or scheduling; the webhook service must implement those operations.
- The API POSTs JSON with `Authorization: Bearer <BACKUP_WEBHOOK_TOKEN>` and `Content-Type: application/json`, with a 15-second timeout:
  - `{ "action": "backup", "backupId": "<id>", "reason": "<optional>" }`
  - `{ "action": "verify", "backupId": "<id>" }`
  - `{ "action": "restore", "backupId": "<id>", "checksum": "<if present>", "reason": "<sanitized>" }`
- Expected response: `{ "ok": true }`, optionally `{ "checksum": "<string>", "sizeBytes": <number> }`. Any non-ok/non-2xx/malformed/timed-out response is recorded as a failure (502). Error text is sanitized and no URL, path or response body is stored.
- Without configuration, `POST /api/backups` records `status: 'failed'` and returns 502 — it never claims success. Verify requires a succeeded backup; restore requires a verified backup, `ALLOW_RESTORE=true` and body `{ confirmation: 'RESTORE', reason: ... }`. There is no download endpoint.
- `GET /api/backups/config` returns only `{ provider, configured, restoreEnabled, reason }` — no token or URL.

### Notes on production validation

`env.js` fails fast on required production database, JWT, HTTPS CORS, Upstash Redis, and trusted-proxy settings. Advanced providers are optional and degrade explicitly (503 for Jitsi join, 502 for unconfigured backups). Rate limits for sensitive actions are derived from `RATE_LIMIT_MAX`: `max(5, floor(RATE_LIMIT_MAX / 10))` per `RATE_LIMIT_WINDOW_MS`. See [Advanced Modules](ADVANCED_MODULES.md) and [Deployment](DEPLOYMENT.md).
