# Smart Para Test dependency review

Local review on 18 December 2026, branch `feature/smart-para-test`. The comparison starts with the unmodified workspace lock from `e850664c60a103fa664428986848adbe0eec064b`. The production report counted packages, including parents that inherited an advisory. The two critical rows trace to the same MongoDB driver.

## Production findings and disposition

Paths start at the workspace. The last column shows the tested resolution target, including inherited fixes where changing the package itself would add risk.

| Package before | Severity | Path | Potential application impact | Resolution |
| --- | --- | --- | --- | --- |
| mongodb 6.20.0 | Critical | server → mongoose → mongodb | The server uses the driver for database access. SRV discovery can cross a DNS boundary. Timeout isolation and OIDC handling also have advisories. Actual connection configuration was not inspected. | Use 7.9.1 via Mongoose. 7.8 addresses the SRV issue and 7.9 includes the OIDC fix. |
| mongoose 8.24.10 | Critical | server → mongoose | Inherits the driver issues across models, including users and results. | 9.13.6 brings a supported 7.9.x driver. Migrate password hashing and immutable audit middleware to promise/throw semantics. |
| react-router 6.30.6 | High | client → react-router-dom → react-router | Path processing can consume excessive CPU. Other advisories concern redirects and server rendering. This is a client-rendered SPA. | 7.18.8 through the matching DOM adapter. Remove obsolete v7 opt-in flags. |
| react-router-dom 6.30.6 | Moderate | client → react-router-dom | Inherits router behavior on navigation and deep links. | 7.18.8 with existing declarative routes. |
| zod 3.25.76 | High | client and server → zod | Untrusted form and API values can cause expensive validation. | 4.6.7 in both workspaces, above the 4.6.6 fix. Keep omitted PATCH fields absent and adapt record and error APIs. |
| exceljs 4.4.0 | High | server → exceljs | Workbook handling pulls in vulnerable ZIP and ID helpers. A library downgrade could break imports and exports. | Retain 4.4.0 and override only affected dependency paths. Test normal and streaming workbook I/O. |
| unzipper 0.10.14 | High | server → exceljs → unzipper | Archive extraction can escape the destination via a sibling path prefix. In-memory XLSX reads do not directly invoke directory extraction. | Scope 0.12.5 to ExcelJS. This also removes its old fstream chain. |
| uuid 8.3.2 | Moderate | server → exceljs → uuid | Incorrect buffer bounds for affected generators. ExcelJS uses v4, reducing direct exposure. | Scope 11.1.1 to ExcelJS to keep CommonJS support. |
| archiver 5.3.2 | Moderate | server → exceljs → archiver | Workbook ZIP export inherits path handling issues through its helpers. | Keep 5.3.2 and update the two underlying glob paths. |
| zip-stream 4.1.1 | Moderate | server → exceljs → archiver → zip-stream | Indirect pattern handling in ZIP stream creation. | Retain 4.1.1 with patched glob under its helper. |
| archiver-utils 2.1.0 and 3.0.4 | Moderate | archiver → archiver-utils and archiver → zip-stream → archiver-utils | Both utilities load glob. Ordinary workbook stream writes do not accept a user glob pattern. | Keep both helpers. Scope glob 14.0.9 to their synchronous API under ExcelJS. |
| rimraf 2.7.1 | Moderate | server → exceljs → unzipper → fstream → rimraf | Inherits glob behavior for file cleanup. | Removed by the unzipper update. No forced rimraf API change. |
| glob 7.2.3 | Moderate | Both archiver-utils paths and the old rimraf path above | An absolute ignore pattern may behave incorrectly in a brace-containing working directory. No matching application use was established. | Use 14.0.9 for both production paths and remove the old cleanup chain. See the separate test tooling exposure below. |

The MongoDB driver advisories cover [SRV resolution](https://github.com/advisories/GHSA-qmhq-mh7j-xr7c), [timeout handling](https://github.com/advisories/GHSA-77w5-j825-v4qm) and [OIDC](https://github.com/advisories/GHSA-c5cf-gf4q-92vj). Router advisories cover [path matching](https://github.com/advisories/GHSA-x8j4-g9rr-8j87), [redirects](https://github.com/advisories/GHSA-wrjc-x8rr-h8h6), [navigation](https://github.com/advisories/GHSA-7m2v-44vx-v55w) and [hydration](https://github.com/advisories/GHSA-337j-9hxr-rhxg). See also [Zod](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5), [unzipper](https://github.com/advisories/GHSA-2756-j7rr-9464), [uuid](https://github.com/advisories/GHSA-w5hq-g745-h8pq) and [glob](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g).

The [Mongoose 9 migration guide](https://mongoosejs.com/docs/migrating_to_9.html) and [Zod 4 migration guide](https://zod.dev/v4/changelog) explain why updating the manifests alone would change behavior. The previous supported major lines available at audit time did not resolve all reported production paths. Targeted overrides cross upstream semver ranges. Recheck them when upgrading ExcelJS, including workbook round trips and streaming reads.

## Measured audit and dependency integrity

| npm audit scope | Before | Updated working tree |
| --- | --- | --- |
| Production | 13 total, 2 critical, 4 high, 7 moderate | 0 findings |
| All dependencies | 41 total, 8 critical, 4 high, 29 moderate | 18 moderate, 0 high, 0 critical |

The initial audit used the original package lock. The final audit checked the installed workspace and a separate clean install. Both updated reports agree. npm's advisory database changes over time. These results only cover reported dependency issues, with no guarantee against undisclosed issues or unrelated application vulnerabilities.

- Node 22.24.0, npm 11.21.3 for resolution, Windows install and final audit. Clean install with optional packages and scripts disabled added 792 packages. Both that tree and the updated workspace passed `npm ls --all`. The installed workspace lock is byte-identical to the verified clean candidate. No same-version package at an unchanged path lost or changed its integrity digest. All HTTPS tarball entries have integrity metadata. Earlier exploratory trees with stale overrides or invalid ranges were excluded.
- npm 10.9.4 installed 794 packages on Windows using `npm ci --include=optional --ignore-scripts --os=linux --cpu=x64 --libc=glibc` in a separate folder. Verified ELF headers for Rollup 4.68.7, esbuild 0.25.12 and sharp 0.35.5. This checks lockfile portability and package selection. Linux execution, a Linux Vite build and Vercel deployment were outside this local run.
- Manifest and lock changes also move Vitest from 2.1.9 to 4.1.12 and mongodb-memory-server from 10.x to 12.0.0 to avoid affected test-only dependency paths. cross-spawn resolves to 7.1.2. The nodemon minimatch override is restricted to that watcher. No forced audit fix, package-manager downgrade or global configuration change was used.
- Reproduce from the workspace root with Node 22 and npm 11.21.3 using `npm ls --all`, `npm audit --omit=dev` and `npm audit`. The full audit exits nonzero while the moderate findings remain. The before and after JSON reports are stored locally in `E:\Madrasah-check-01a28526\para-security`. Keep these disposable files out of version control.

## Residual exposure and follow-up

One [glob advisory](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g) propagates through 18 development packages. The affected names are `glob`, `test-exclude`, `babel-plugin-istanbul`, `babel-jest`, `create-jest`, `jest`, `jest-circus`, `jest-cli`, `jest-config`, `jest-resolve-dependencies`, `jest-runner`, `jest-runtime`, `jest-snapshot`, `@jest/core`, `@jest/expect`, `@jest/globals`, `@jest/reporters` and `@jest/transform`.

Jest 29.7 and coverage instrumentation still use glob 7.2.3. The audit suggests Jest 25.0.0, a breaking downgrade. Public metadata for Jest 30.5.2's config, runtime and reporters and test-exclude 8.0.0 still specify glob 13.x, below the 14.0.6 fix. A blanket override risks breaking older callback callers. Keep test paths trusted and free of braces, avoid relying on absolute ignore patterns for isolation, and revisit when the upstream test tools support a patched glob API. Test discovery and coverage should be regression-tested before adopting that change. No affected glob 7 instance remains in the production audit.

## Final checks on 19 December

The repeated installed-tree audits in `final-prod.json` and `final-all.json` again returned 0 production and 18 moderate development findings. The 19 selected dependency paths checked in both installations matched the reviewed lock. The scan covered Git additions, complete new files and five local build text assets. It found no credential patterns or private keys. The build contained the synthetic test API. No environment files, dependency folders, PDFs, logs or browser artifacts appeared among the 41 Git changes. Pattern scanning is a limited check and cannot prove the absence of every secret.
