# Vercel Preview and Production Deployment

This repository is deployed as two Vercel projects connected to the same GitHub repository:

1. A static Vite/React frontend rooted at `client/`.
2. An Express API rooted at `server/`.

Do not point Preview at Production data. Do not add credentials to this guide, source control, or the frontend environment.

## Project settings

Import the same GitHub repository separately for each project. Set the Production Branch to `main`.

| Setting | Frontend | Backend |
| --- | --- | --- |
| Root Directory | `client` | `server` |
| Framework Preset | Vite | Express |
| Install Command | `npm ci --workspace=client --include=dev --include=optional` | `npm ci --workspace=server --omit=dev --include=optional` |
| Build Command | `npm run build` | Framework auto-detection; no separate build script |
| Output Directory | `dist` | Leave unset; Express is a Function |
| Node.js | `22.x` (matches root `engines` and `.nvmrc`) | `22.x` (matches root `engines` and `.nvmrc`) |

Enable **Include source files outside of the Root Directory** so Vercel can use the root npm workspace manifest and `package-lock.json`. Keep the single root lockfile; do not create per-project lockfiles. The workspace install commands follow Vercel's [monorepo install guidance](https://vercel.com/docs/monorepos).

Keep optional dependencies enabled. The frontend needs Vite from devDependencies. The server needs the native sharp package at runtime. Check the root lockfile, the install log and the build cache if Rollup reports a missing native binary. For Linux x64 with glibc, the installed @rollup/rollup-linux-x64-gnu version must equal the version of rollup. Never make a platform-specific binary mandatory.

### Preview verification for online classes

1. Select the reviewed branch for Preview. Use an isolated backend database and synthetic accounts. Check that the four existing JaaS settings are scoped to the backend Preview environment. Allow the exact frontend Preview origin in backend CORS.
2. Set the frontend Preview VITE_API_URL to the backend Preview origin plus /api. The Production value for this application is https://madrasah-teal.vercel.app/api. Vite embeds this value at build time.
3. In each Vercel project open Deployments, choose the reviewed commit, select Redeploy and clear Use existing Build Cache. Check the backend first, then the frontend. Confirm Node 22.x and successful sharp and Rollup loading. Check a direct link to an authenticated class page after refresh.
4. Use separate browser profiles for the assigned teacher and a linked parent. Have the teacher schedule a class and join from the app. Select the linked child in the parent profile. Check two-way audio and video, device denial and retry, teacher-only moderation, Urdu layout on a narrow screen, closing and rejoining. A different guardian must be denied access as that child.
5. Check that signing a token leaves attendance unrecorded until an authorized user marks it. Keep all test identities and records in Preview. Only release after reviewing the results and rebuilding with the Production environment settings.

The backend entrypoint is `server/src/server.js`. It exports the Express application for Vercel and starts a listener only when invoked directly by the existing local `npm start`/`npm run dev` scripts.

## Frontend route fallback

`client/vercel.json` rewrites non-file routes to `/index.html`, allowing React Router routes and refreshes to resolve through the SPA. Vercel serves existing static files before applying the fallback. See [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite).

## Environment variables and scopes

Configure values in Vercel Project Settings > Environment Variables. Choose **Preview** and **Production** separately. Variables apply only to new deployments; redeploy after changing them.

### Frontend project

| Name | Preview | Production | Notes |
| --- | --- | --- | --- |
| `VITE_API_URL` | Preview backend origin ending in `/api` | Production API origin ending in `/api` | Public build-time URL, not a credential. Example format: `https://api.example.org/api`. |

Do not place backend secrets in the frontend project or any `VITE_` variable. The Vite build embeds `VITE_` values into browser assets.

### Backend project

Set these for both Preview and Production, with different database URIs and JWT secrets:

| Name | Scope / use |
| --- | --- |
| `NODE_ENV` | Backend runtime; set to `production` in both deployed environments so production validation and strict CORS apply. |
| `MONGO_URI` | Secret; Preview and Production must use isolated databases/credentials. |
| `JWT_SECRET` | Secret; use a high-entropy, unique value per environment (production validation requires at least 32 characters). |
| `CORS_ORIGINS` | Required exact comma-separated HTTPS frontend origins for that environment; never use `*`. |
| `JWT_EXPIRES` | Optional; defaults to seven days. |
| `PORT`, `HOST` | Optional for Vercel's Express listener integration. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Required; HTTPS Upstash Redis REST endpoint and bearer token. Shared state is used by general, authentication, and sensitive-action limiters. Requests fail closed (5xx) if Redis is unavailable; production does not fall back to per-instance memory. |
| `REDIS_KEY_PREFIX` | Required; use `madrasah:preview` in Preview and `madrasah:production` in Production. Runtime validation checks the value against Vercel's deployment environment. Each limiter uses a separate `ratelimit:api`, `ratelimit:auth`, or `ratelimit:sensitive` sub-namespace. Do not reuse the SchoolFlow prefix. |
| `TRUST_PROXY_HOPS` | Optional; defaults to `1` in Production. Keep `1` for Vercel's trusted proxy hop; validate client IPs in Preview before changing it. |
| `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_MAX` | Optional tuning of the shared limits. |

Feature-specific backend settings are optional, but set all values in each group to enable that feature:

| Names | Feature |
| --- | --- |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Private profile-photo uploads; API key and secret stay on the backend. |
| `JITSI_DOMAIN`, `JITSI_APP_ID`, `JITSI_KEY_ID`, `JITSI_PRIVATE_KEY` | Optional JaaS RS256 meetings; configure in backend project only. |
| `BACKUP_PROVIDER`, `BACKUP_WEBHOOK_URL`, `BACKUP_WEBHOOK_TOKEN` | External backup/verify/restore webhook; token stays on the backend. |
| `ALLOW_RESTORE` | Leave false until a verified backup and controlled restore process are ready. |

`SEED_ADMIN_EMAIL`, `SEED_ADMIN_NAME`, `SEED_ADMIN_PASSWORD`, `SEED_DEMO_DATA`, and `SEED_DEMO_PASSWORD` are for a deliberate one-time bootstrap, not normal Function execution. Do not configure seed passwords as general deployment variables. `SEED_ADMIN_PASSWORD` must be explicitly provided to the bootstrap process; production demo data should remain disabled.

`server/.env.example` contains safe placeholders, including blank Upstash fields. Never copy a real `.env` into the repository or frontend project.

## Database isolation and network access

- Use separate Preview and Production databases, preferably with separate least-privilege database users. Preview must contain synthetic/test records only.
- Confirm each `MONGO_URI` selects the intended database before running bootstrap commands.
- Atlas requires connections to come from an allowed IP. Vercel egress is dynamic unless static egress is configured. Use an approved static-egress/private-network arrangement where required; **do not allow `0.0.0.0/0`** to make deployment work. See [Vercel Static IPs](https://vercel.com/docs/networking/static-ips) and [Atlas IP access lists](https://www.mongodb.com/docs/atlas/security/ip-access-list/).
- The Mongoose pool is configured with a maximum of 10 and minimum of 0 per warm Function instance. Instances can scale independently; confirm aggregate Atlas connection capacity under realistic concurrency.

## Admin bootstrap

There is no public signup. Run the existing seed command once from a trusted operator environment or controlled CI job, with `NODE_ENV=production`, `MONGO_URI` pointing only to the intended isolated database, the required production settings (`JWT_SECRET`, exact HTTPS `CORS_ORIGINS`, Upstash REST URL/token, and `REDIS_KEY_PREFIX=madrasah:production`), and a strong `SEED_ADMIN_PASSWORD` supplied through a secret manager. The seed process does not call Redis; the variables are required because production configuration is validated at startup.

```text
npm run seed -w server
```

Set the intended `SEED_ADMIN_EMAIL` and `SEED_ADMIN_NAME`. Keep `SEED_DEMO_DATA=false`; never seed demo identities into a database holding real student or parent records. Do not run seeding as part of a Vercel build or Function startup. Remove temporary bootstrap credentials from the environment after the operation.

## Preview verification

1. Confirm the backend Preview has its own database URI, strong Preview JWT secret, and exact Preview frontend origin in `CORS_ORIGINS`.
2. Check `GET https://<preview-api-host>/api/health`. A successful response now requires a MongoDB connection.
3. Use a synthetic Admin identity to verify login, password-change behavior if applicable, and an Admin-only API. Verify teacher/parent identities cannot access Admin-only or out-of-scope records.
4. Set the frontend Preview `VITE_API_URL` to the backend Preview URL ending in `/api`; verify login, refresh/deep-link navigation, and API calls. Because Vite embeds this value at build time, rebuild after changing it.
5. If Cloudinary is configured, verify an Admin can upload an allowed image below 2 MiB, that the resulting private image is available through an authorized response, and that deletion succeeds. Without Cloudinary configuration, expect the media endpoint to report that configuration is required.
6. Check `/api/online-sessions/provider` and `/api/backups/config`. An unconfigured Jitsi provider or backup webhook must report unconfigured rather than claim success.
7. Test a representative import, PDF/XLSX exports, and the largest practical import batch with synthetic records. Do not use Production records for Preview tests.

Use stable Preview frontend/backend aliases where possible. CORS is exact-origin in production mode; a different per-deployment Preview origin must be explicitly allowed in the backend Preview environment and followed by a redeploy.

## Limits and operational risks

- Vercel Functions have a default 4.5 MB request and non-streamed response limit. Express JSON parsing is capped at 2 MiB.
- Profile photos are capped at 2 MiB and pass through the backend as multipart data before server-side normalization and Cloudinary upload.
- CSV/XLSX files are capped at 1,500,000 bytes and 1,000 records. Base64 encoding the largest file is about 2,000,000 bytes, below both request limits. The import preview response is capped at 4 MiB before a batch is stored; split files if the API returns 413.
- PDF and XLSX downloads stream through the Express response. Vercel supports streamed responses, but test these routes in Preview.
- The Express API is bundled as one Function. Vercel's standard uncompressed Function bundle limit is 250 MB. `sharp` is a native dependency; confirm the Linux-compatible binary and final bundle size in Vercel's build output. No Vercel bundle build has been performed as part of this repository change.
- Functions have finite execution duration and cold starts. Mongo connection establishment can take up to the configured server-selection timeout. Import duplicate checks/commits make sequential database calls; split large imports if they approach the deployment's duration limit. Do not raise file or row limits to work around a timeout.
- Production uses atomic fixed-window counters in Upstash Redis for the existing general, authentication, and sensitive-action limiters. Redis requests have a short timeout and fail closed (the request returns a server error) if the provider is unavailable; there is no production in-memory fallback. Local development may omit the Upstash variables and uses the default in-memory store.
- When reusing a Redis database across applications or environments, set a unique `REDIS_KEY_PREFIX` (`madrasah:preview` or `madrasah:production`). The code only reads/writes keys below that prefix and the limiter-specific suffix; it never flushes the database or touches other namespaces.
- `TRUST_PROXY_HOPS` defaults to one in production and zero for local direct development. Vercel's immediate proxy is trusted for client-IP extraction; do not raise this setting without verifying the actual proxy chain.

Vercel documents current platform-specific [Function limits](https://vercel.com/docs/functions/limitations) and the [Express integration](https://vercel.com/docs/frameworks/backend/express). Recheck plan-specific limits before Production.

## Production release checklist

- [ ] Production backend variables are scoped to Production only; Production database and credentials are distinct from Preview.
- [ ] Atlas network access is restricted to the approved Vercel egress path; no open-to-all-IP rule is used.
- [ ] `NODE_ENV`, `MONGO_URI`, `JWT_SECRET`, `CORS_ORIGINS`, and `TRUST_PROXY_HOPS=1` are verified in the Production backend project.
- [ ] Production backend has valid HTTPS `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`; shared rate limiting has been tested and Redis outage behavior is understood.
- [ ] `REDIS_KEY_PREFIX=madrasah:production` is set in Production and is distinct from Preview and SchoolFlow namespaces.
- [ ] Frontend `VITE_API_URL` points to the Production API origin and ends in `/api`; frontend CORS origin matches exactly.
- [ ] Admin bootstrap was deliberate and successful; no demo users or default credentials remain.
- [ ] Backup provider, schedule, retention, alerting, and restore procedure are operational and tested before real records are entered. Keep `ALLOW_RESTORE=false` except during an approved restore.
- [ ] Distributed rate limiting or an equivalent production abuse-control layer is configured.
- [ ] Login, password changes, RBAC/resource scoping, uploads, imports, and exports have been smoke-tested with non-production test accounts/data.
- [ ] Cloudinary/Jitsi are only advertised as available after their target-environment checks pass. Email/SMS delivery is not implemented; notifications are in-app only.
- [ ] HTTPS domains, monitoring, and access to Vercel and database audit logs are reviewed.

## Rollback

Use Vercel's dashboard to promote/rollback to the last known-good deployment. For split projects, coordinate the frontend and backend rollback so API contracts remain compatible; roll back the backend first if the new frontend depends on an unsupported API, otherwise restore the frontend first if it is sending incompatible requests. Verify `/api/health`, login, and core workflows afterward.

A Vercel rollback does not revert database writes, environment variables, or external Cloudinary/Jitsi/backup state. Do not restore a database as part of an ordinary code rollback. Database restoration requires an approved, verified backup and the existing explicit restore safeguards.
