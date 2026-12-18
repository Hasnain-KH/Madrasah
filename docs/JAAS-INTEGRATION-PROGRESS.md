# JaaS integration progress

## Verification checkpoint · 18 December 2026

**Staging** is ready for an isolated Preview deployment and live acceptance testing. **Production** remains on hold for a real Linux/Vercel build, the deployed security checks and a live two-party JaaS call. Nothing was committed, pushed or deployed. No production data or real JaaS credentials were used.

### Final results

| Check | Observed result |
| --- | --- |
| Runtime | Node 22.24.0 from E: and npm 11.12.1 on Windows x64. The system installation is Node 24.15.0. The root engine and .nvmrc target Node 22. |
| Dependency recovery | The initial C: install reported ENOSPC, including one run that returned success. A clean Windows install with optional packages on E: added 837 packages. The final lockfile also adds platform records outside Windows x64. Checked 32,780 dependency files and restored 1,156 missing or truncated files (3,041,724 bytes) in the original workspace. `npm ls --all` and the native module smoke checks passed. |
| Disk | The disk monitor recorded 5,520 MiB free on C: and 26,193 MiB on E: at the end of regression testing. Large caches, temporary databases, isolated tests, browser data and build output were directed to E:. |
| Lockfile | Restored missing integrity metadata and the missing Rollup platform entries. No previously locked package version changed. All 123 scoped native references checked for Rollup, sharp and esbuild matched their pinned versions. |
| Linux package selection | A fresh `npm ci --include=optional --ignore-scripts --os=linux --cpu=x64 --libc=glibc` on Windows installed 836 packages. Verified GNU Rollup 4.68.7, esbuild 0.25.12 and 0.21.5, sharp 0.35.5 and libvips 1.3.4. The musl Rollup entry also matches 4.68.7. This check did not execute Linux binaries. No installed Linux distribution or container runtime was available. |
| Server | `npm run test -w server` passed 98 tests across 18 suites with 0 failed and 0 skipped. The run used isolated loopback MongoDB 8.2.6 and temporary RSA keys. |
| Client | `npm run test -w client` passed 4 tests with 0 failed and 0 skipped. Includes StrictMode, late script completion, errors, retry, token renewal, listener and iframe cleanup. |
| Production build | The root build passed at the previous checkpoint. After the final changes its Vite workspace command passed with output redirected to E: and `VITE_API_URL=https://madrasah-teal.vercel.app/api`. Vite transformed 2,097 modules. The main JavaScript bundle was 1,077.72 kB (287.00 kB gzip). The chunk-size warning remains. |
| Deployment | Both workspace install commands in [the Vercel guide](VERCEL_DEPLOYMENT.md) passed dry runs from their respective subdirectories. The Vercel dashboard, actual Preview build and production environment were not accessed. |
| Git and secrets | The final git diff --check passed. The proposed path list matches all 29 files in git status. The only tracked environment template was server/.env.example. Private keys and environment files were ignored. The URI pattern match was a documented placeholder. No conflict markers or unresolved relative imports were found. The production bundle scan found the public API URL and no checked secret markers. These are local checks, not a full historical secrets audit. |

### Fixes and browser evidence

- Repaired the JSX syntax error in Communication and the session document loading needed for edits. Convert local scheduling and rescheduling times to ISO instants. The Chrome run confirmed a Karachi start time was stored at the correct UTC instant.
- Verify teacher identity and current class assignment before moderator issuance. Reject teacher reassignment by a teacher. Limit child access to a linked, active participant in the current class. Hide room names from normal responses and rosters and edit history from parents. Join responses use `Cache-Control: no-store`.
- A correctly configured provider can issue tokens for sessions previously scheduled without credentials. Tests verified literal room matching, RS256 signatures, claims, expiry limits, PEM formats, safe configuration failures, disabled meetings and expired or cancelled sessions. Issuing tokens and leaving do not imply attendance. Correcting attendance to absent clears stale timestamps.
- Chrome 150 used real local logins, Express, an isolated MongoDB and synthetic identities. The teacher scheduled and joined a class. The parent joined the same room in Urdu RTL at 390 pixels. The teacher alone had moderator privileges. Another child's join and leave both returned 403. The linked child's leave succeeded and a deactivated parent was denied. The test checked layout bounds, role-specific claims, iframe disposal, listener removal and zero implicit attendance.
- The browser blocked external requests and simulated the third-party IFrame API. It covered script failure, device errors, fatal connection errors, retry and close. After a simulated 16-minute browser clock advance the client requested a new signed token for the same room. The test verified a different token and the moderator claim. No uncaught browser errors occurred. Real media and provider enforcement are still unverified.
- Local evidence is under `E:\Madrasah-check-01a28526` in `repair.log`, `server-verified.log`, `client-final.log`, `build-final.log`, `linux-verified.log`, `browser-renewal.log` and `space-monitor.log`. The local browser harness and logs are outside the proposed commit. An earlier incomplete dependency directory remains under the ignored build/partial-01a28526 folder.

### Remaining acceptance checks

Use the [Preview instructions](VERCEL_DEPLOYMENT.md#preview-verification-for-online-classes). Check a clean Linux deployment, signed API access, browser headers, CORS and authenticated deep links. Verify real camera and microphone permission handling, two-way media, authorized teacher moderation, denied parent moderation, reconnect and attendance with synthetic accounts. Keep all four existing JaaS settings on the backend. Never save keys or tokens in build logs.

### Reviewed files and optional Git commands

The following explicit path list covers 23 modified files and 6 new files. The commands are for the repository root in PowerShell after review. Pushing can trigger a connected Vercel deployment.

```powershell
git status --short --untracked-files=all
git diff --check
git switch -c codex/jaas-integration
git add -- .nvmrc README.md package.json package-lock.json
git add -- client/package.json client/vercel.json client/vitest.config.js
git add -- client/src/components/JaasMeeting.jsx client/src/components/JaasMeeting.test.jsx client/src/context/I18nContext.jsx
git add -- client/src/pages/Communication.jsx client/src/pages/OnlineClasses.jsx
git add -- server/.env.example server/src/config/env.js server/src/controllers/onlineSession.controller.js server/src/models/OnlineSession.js
git add -- server/src/services/advancedAccess.js server/src/services/online.service.js
git add -- server/tests/advanced-calculations.test.js server/tests/authorization-regressions.test.js server/tests/globalSetup.js server/tests/jaas.test.js
git add -- docs/ADVANCED_MODULES.md docs/ARCHITECTURE.md docs/BACKEND_API.md docs/DEPLOYMENT.md docs/ENVIRONMENT_VARIABLES.md docs/JAAS-INTEGRATION-PROGRESS.md docs/VERCEL_DEPLOYMENT.md
git diff --cached --check
git diff --cached --stat
git diff --cached
git commit -m "Secure JaaS classrooms and restore cross-platform workspace builds"
git push -u origin codex/jaas-integration
```

The notes below describe the earlier interrupted session. The results above supersede its status, file inventory and blockers.
## Historical notes from 17 December 2026

## Status
- Branch: `main`
- Date: 2026-12-17
- Scope: Resume and complete unfinished Jitsi/JaaS integration (no restart, no discard of existing work)
- Overall verdict: **NOT READY** (live JaaS meeting not executed in this session; local verification blocked by environment disk-space failure during `npm ci`)

## Previous Copilot work recovered (preserved)
Recovered from the existing working tree before making further changes:
- Backend JaaS migration started: `server/src/services/online.service.js` replaced HS256 link/token flow with RS256 JWT creation (`jsonwebtoken`), exact-room claims, short-lived expiry cap (15 min / session end), clock tolerance (`nbf`), and JaaS room naming (`appId/roomName`).
- Backend config validation added: `server/src/config/env.js` validates `JITSI_DOMAIN=8x8.vc`, App ID format, Key ID belongs to App ID, RSA private key PEM (multiline or escaped `\n`), RSA type, and minimum 2048-bit modulus. Partial config fails with value-free errors; domain-only/empty config keeps JaaS disabled.
- Controller/model changes present: `server/src/controllers/onlineSession.controller.js` and `server/src/models/OnlineSession.js` moved toward JaaS token issuance (no join URL), hid `roomName` from ordinary session responses, removed join-token attendance side effects, and marked manual/unrecorded attendance handling.
- Frontend JaaS embed started: `client/src/components/JaasMeeting.jsx` (official `https://8x8.vc/<appId>/external_api.js` loader, in-memory token passed to IFrame API, loading/connecting/error/ended states, retry, cleanup/dispose) and `client/src/pages/OnlineClasses.jsx` modal integration.
- Client i18n/test scaffolding added: `client/src/context/I18nContext.jsx` meeting strings (EN/UR), `client/vitest.config.js`, `client/src/components/JaasMeeting.test.jsx`.
- Server tests added/updated: `server/tests/jaas.test.js` (config validation, RS256 claims, role/moderator, no attendance on join, unconfigured/cancelled/expired cases) plus updates in `server/tests/advanced-calculations.test.js` and `server/tests/authorization-regressions.test.js`.
- Docs/env updated: `README.md`, `server/.env.example`, `docs/DEPLOYMENT.md`, `docs/ENVIRONMENT_VARIABLES.md`, `docs/VERCEL_DEPLOYMENT.md`, `docs/ADVANCED_MODULES.md`, `docs/ARCHITECTURE.md`, `docs/BACKEND_API.md`.
- Vercel frontend header added: `client/vercel.json` CSP `frame-src` and `Permissions-Policy` for `https://8x8.vc` camera/microphone.
- Package manifests updated: root `package.json` test script includes client tests; `client/package.json` adds `test` (vitest) and test devDependencies.
- Accidental untracked file `,` (zero bytes) was present; removed during this session.

## Work completed in this resume session
- Inspected full working tree (`git status`, diffs, changed files, new tests, docs, manifests).
- Confirmed Copilot's interrupted `npm install --package-lock-only --ignore-scripts` had **not** completed (lockfile missing new client test deps). Ran it to completion; `package-lock.json` now includes `vitest`, `jsdom`, and `@testing-library/react`.
- Fixed join authorization/config gate in `server/src/controllers/onlineSession.controller.js`: join now requires current JaaS config (`env.jitsi.configured`) rather than rejecting sessions whose stored provider is stale `unconfigured`/legacy; when config is present, legacy/unconfigured session provider is upgraded to `jaas` on successful token issuance. This preserves the no-insecure-fallback rule while avoiding false 503s after enabling config.
- Hardened join response expiry extraction: `expiresAt` now uses decoded token `exp` defensively.
- Fixed `server/tests/jaas.test.js` env-probe to exercise real JaaS validation (`MADRASAH_AUTOMATED_TEST='false'`, `NODE_ENV=development`) so the config-validation subprocess does not take the test-mode bypass path in `env.js`.
- Removed accidental untracked file `,`.
- Created this progress record.

## Files changed (current working tree)
Modified:
- `README.md`
- `client/package.json`
- `client/src/context/I18nContext.jsx`
- `client/src/pages/OnlineClasses.jsx`
- `client/vercel.json`
- `docs/ADVANCED_MODULES.md`
- `docs/ARCHITECTURE.md`
- `docs/BACKEND_API.md`
- `docs/DEPLOYMENT.md`
- `docs/ENVIRONMENT_VARIABLES.md`
- `docs/VERCEL_DEPLOYMENT.md`
- `package.json`
- `package-lock.json`
- `server/.env.example`
- `server/src/config/env.js`
- `server/src/controllers/onlineSession.controller.js`
- `server/src/models/OnlineSession.js`
- `server/src/services/online.service.js`
- `server/tests/advanced-calculations.test.js`
- `server/tests/authorization-regressions.test.js`

Untracked (new):
- `client/src/components/JaasMeeting.jsx`
- `client/src/components/JaasMeeting.test.jsx`
- `client/vitest.config.js`
- `docs/JAAS-INTEGRATION-PROGRESS.md`
- `server/tests/jaas.test.js`

## Verification results (actual)
- `git status` / `git diff --stat` / `git diff` / `git diff --cached --stat`: inspected (see working tree state above).
- `npm install --package-lock-only --ignore-scripts`: **PASS** (completed; lockfile updated to include new client test deps).
- `npm ci`: **FAIL (environment blocker)**. Command ran but failed with `ENOSPC: no space left on device` while extracting packages. `C:` drive reported 0 bytes free. `npm ci` removed/replaced parts of `node_modules` before failing, leaving the local install incomplete (e.g. `cross-env` binary missing).
- `npm test`: **NOT RUN TO COMPLETION (blocked by broken node_modules after failed `npm ci`)**. `npm run test -w server` failed immediately because `cross-env` was missing after the failed `npm ci`; direct Jest invocation also failed due to missing modules (`jest-util`), confirming install corruption from disk exhaustion.
- `npm run build`: **NOT EXECUTED** (same broken local dependency state / no-space condition).
- `git diff --check`: **PASS for content issues** (output contained only LF/CRLF warnings on Windows; no trailing-whitespace/conflict-marker errors reported).

## Security/behavior checks in code (static review)
- RS256 signing uses server-side private key (`env.jitsi.privateKey` KeyObject); no private key returned to client.
- JaaS config validates domain=`8x8.vc`, App ID format, Key ID belongs to App ID, PEM parse, RSA key type, >=2048-bit modulus; invalid config throws value-free errors.
- JWT claims include `aud=jitsi`, `iss=chat`, `sub=<appId>`, exact `room`, `nbf` with 30s tolerance, short-lived `exp` capped to session end / 15 minutes, `context.features` disabled (recording/livestreaming/transcription/calls/file upload/visitor listing off), `context.room.regex=false`.
- Moderator claim is only `true` for assigned teacher path; parent/student gets participant token only for linked/rostered student and cannot receive moderator.
- `roomName` is removed from normal session responses/listing; join returns token + composed JaaS room only to authorized participant.
- Join does not create attendance records; leave does not create attendance records; attendance endpoints/report use manual attendance records.
- Cancelled/expired/not-yet-open sessions rejected; missing/invalid JaaS config returns unavailable (503) without anonymous fallback.
- Frontend loads official JaaS external API script `https://8x8.vc/<appId>/external_api.js`, passes token in memory to IFrame API (not URL), handles loading/error/retry/ended states, cleans up listeners and disposes iframe on unmount.
- Frontend Vercel headers allow framing/camera/mic for `https://8x8.vc`.

## Remaining / blockers
1. **Disk space blocker (critical):** `C:` has 0 bytes free. `npm ci` could not complete and left `node_modules` incomplete. Free disk space, then rerun `npm ci`.
2. **Tests not executed after fix:** rerun server tests (especially `server/tests/jaas.test.js`, `server/tests/advanced-calculations.test.js`, `server/tests/authorization-regressions.test.js`) and client tests (`client/src/components/JaasMeeting.test.jsx`) after restoring dependencies.
3. **Build not executed:** rerun `npm run build` after restoring dependencies.
4. **No live JaaS meeting test performed:** requires configured real JaaS credentials in a target environment and authorized synthetic users; do not claim live video works.
5. **Lockfile churn:** `npm install --package-lock-only --ignore-scripts` regenerated lockfile entries (large diff). Review lockfile diff for unintended resolution changes before commit; if unacceptable, regenerate on a clean environment with the project's expected npm version.
6. **Potential environment-specific check:** confirm the project's expected Node/npm versions and CI behavior on Windows vs Linux for the updated lockfile.

## Next safe steps
1. Free disk space on `C:` (or move npm cache/temp) so installs can run.
2. Run `npm ci` (clean install) and confirm success.
3. Run `npm run test -w server` and `npm run test -w client` (or `npm test`).
4. Run `npm run build`.
5. Run `git diff --check` and review `git status`.
6. Manually test JaaS in a staging environment with backend-only env vars set (`JITSI_DOMAIN=8x8.vc`, `JITSI_APP_ID`, `JITSI_KEY_ID`, `JITSI_PRIVATE_KEY`) using synthetic teacher/parent/student accounts.
7. Commit/push only after verification passes.

## No secrets
- No real JaaS private key, App ID, Key ID, JWT, or other environment secret was printed, committed, or recorded in this document.

## Rollup and Node update from the interrupted session

- The previous session added Linux x64 GNU and musl lockfile entries for Rollup 4.68.7 after the missing native package error on Vercel. It checked the package metadata with npm view and confirmed the GNU package version matched Rollup.
- The previous session set the root engine to 22.x, added .nvmrc and updated the Vercel deployment guide after a reported build using Node 26.15.0.
- At that point C: had zero free space and the interrupted installation had left node_modules incomplete. The 18 December results above supersede that failure.
