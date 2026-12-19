# Para Test Center verification

18 December 2026 · Local development · `feature/smart-para-test` · Base `e850664c60a103fa664428986848adbe0eec064b`

For the latest results see [visual polish and final regression](#visual-polish-and-final-regression), the [13-finding review](PARA-TEST-SECURITY.md) and [local acceptance](#local-acceptance-on-this-windows-workstation). Earlier checkpoints are retained below for comparison.

## Initial scope and decisions

Extended the existing role-specific `/para` pages, student scopes, teacher examiner flag, ParaCompletion and ParaTest documents, in-app notifications, audit service and English/Urdu context. The original form used a text mistake field, manual marks, a rating, a default pass choice and a result modal. A teacher's normal roster could omit their outside-class examination assignment. Two submissions could both read a scheduled document before publication.

- Teachers retain completion recording for their roster. A qualified active examiner can mark only their assigned test. A cross-class assignment gives access to its workspace without granting the student profile. Parents use active guardian links. Administrators control assignments, cancellation and rescheduling.
- The five categories have separate integer counts from 0 to 9,999. Undo retains 100 local actions. Reset requires confirmation. The total is descriptive. Marks and a final examiner decision remain separate. No approved threshold, weighting, configurable grading policy or automatic progression was found.
- The existing fail result represents a retest recommendation. Reason, suggested date, optional weak references and revision guidance survive publication. Administrators confirm a separate attempt in Completions. A passed student can also receive a new attempt under the existing workflow. Published attempts remain immutable. There is no new override or correction permission.
- The tracker counts unique Paras with a recorded pass. Scheduled and pending states come from records. There is no verified source for an unrecorded in-progress Para, so the screen makes no sequential assumption. The app has no authoritative Quran reference map. References are optional, with structural range checks only. Historic attempts missing detailed counts do not acquire invented scores or trends.
- Save & next waits for publication and a refreshed authorized queue. An error retains the entries. The same request ID is used to retry an uncertain submission. The server checks assignment, status and revision. Draft data stays on the server and in the active editor's memory. The debounce is 850 ms. Only persisted drafts survive closing the device. A stale tab must reload or explicitly abandon local changes.
- In-app notices are addressed to active linked parents, the assigned teacher and administrators. Generic bilingual previews avoid putting marks, child names and weak portions in the notification text. Publication and notification errors are handled separately. Unique recipient/event keys protect retries. No external messaging is used.
- A signed-in examiner can open a queue row in one click. In the old interface, moving on after marking took Submit followed by selecting the next row. In the new flow, Save & next followed by confirmation opens the next eligible student. Both paths take two button presses in that specific comparison. The new flow removes manual row lookup and adds explicit confirmation. Each mistake or standard remark now takes one tap. The former free-text input had variable keystroke counts. No measured time saving is claimed.
- Sound is opt-in. The original Web Audio success and error envelopes respond to confirmed operations and errors. No sound is attached to individual mistakes, ordinary draft saves or a student's performance. The center offers quiet mode, volume, dark surfaces and reduced-motion CSS. Existing SweetAlert2 handles confirmations with plain-text fallback when unavailable.
- Daily, monthly, range and examiner reports use the filtered records. Individual and whole-student reports include history and a 30-Para summary where applicable. Print / Save PDF uses the browser's A4 print engine for Urdu shaping. Existing PDFKit and Excel endpoints are unchanged. A school logo appears when branding supplies an HTTPS logo.

## Database and compatibility

Additive exam fields include private draft data, revision, submission ID, optional counts, duration, remarks, reference details, suggested dates, class snapshot and scheduling keys. Sparse unique active keys cover a completion, a timed examiner slot and a timed student slot. Date-only schedules intentionally have no time reservation. Existing rows require no destructive rewrite. Notifications have an optional deduplication key with a partial unique index. MongoDB transactions apply on supported replica sets. Standalone tests used conditional writes, unique indexes and schedule compensation. Replica-set interruption, historical duplicate cleanup and data migration were not exercised.

The initial implementation left runtime settings, production databases, lockfiles, manifests, JaaS code, the Express entry point, production checks and deployment settings unchanged. The subsequent security review updated manifests, the lockfile and compatibility code locally.

## Initial implementation evidence

| Check | Result |
| --- | --- |
| Independent baseline on Windows Node 22.24.0 | 98 backend and 4 frontend tests passed. The synthetic HTTPS build passed in 24.63 s after a local HTTP build URL was correctly rejected. |
| Final server suite | 100 passed in 19 suites, 490.277 s. Includes authorization, scheduling, simultaneous publication, guardian separation, original-attempt preservation and existing JaaS tests. |
| Final client suite | 12 passed in 2 suites, 11.41 s. Includes rapid input, undo, reset, quick remarks, draft recovery, reconnect, conflict, timer, Urdu, sound and existing meeting tests. |
| Final production-mode build | Passed in 19.39 s with 2,106 modules. Lazy Para chunk 55.26 kB, 17.65 kB gzip. Main JS 1,068.21 kB, 285.76 kB gzip. Existing large-chunk warning remains. Wall times are individual runs, not a benchmark. |
| Chrome with synthetic accounts | Administrator scheduled three attempts, examiner saved a draft and resumed after refresh. A stale editor detected conflict. An intentionally interrupted submission preserved entries. Retry succeeded and opened the next student. Administrator confirmed the recommended retest. Teacher and parent notices, history and comparisons were checked. |
| Independent browser race | Two authenticated Chrome sessions submitted the same attempt. Responses were 200 and 409. One completed result and one parent notice were recorded. Unlinked parent history returned 403. |
| Visual and audio | Checked CSS widths 320, 360, 375, 390, 430, 768, 1024, 1440 and 1920. Inspected screenshots of the queue, marking, quick remarks, confirmation, retry, save and next, retest, parent, comparisons and report pages. English light and Urdu RTL dark workflows were exercised. Keyboard and reduced motion checks passed. Both sound cues generated nonzero samples. No listening test or physical phone test was performed. |
| Dependency audit | 41 findings in all dependencies, including 8 critical. Production-only audit returned 13 findings, including 2 critical (mongodb and mongoose), 4 high and 7 moderate. No dependency change was made. Review the affected versions and test an approved lockfile update before release. |

The UI reads server records in pages of 200, with 12 displayed at once. The client currently assembles the authorized pages for dashboard filters and comparisons. Large-roster load testing and real-world network performance remain open.

## Reproduction and files

Use Node 22, the project's test dependencies, a loopback MongoMemoryServer binary and Chrome. Set the test build API to the reserved synthetic origin `https://exam.example.test/api`. Use `npm test --workspace server`, `npm test --workspace client` and `npm run build --workspace client -- --outDir <isolated-build-directory>`. Set `PARA_PLAYWRIGHT` to an installed playwright-core module when it is outside the project. Run `node scripts/para-e2e.mjs <isolated-build-directory> <artifact-directory> after` and repeat with `race`. The harness routes the synthetic API origin to loopback, uses real Express and MongoDB, and never requires a production login.

Local evidence lives under `E:\Madrasah-check-01a28526\smart-para`. The `before` folder contains the old queue, result modal and parent screen. The original app had no counters, draft, comparison or sound-settings screens to capture. The `verified` and `acceptance-final` folders contain the new screenshots and A4 samples. Browser dependencies, database scratch files and the formatter are on E drive.

- Client changes in `client/src` include `App.jsx`, `components/Layout.jsx`, `context/I18nContext.jsx`, `pages/Notifications.jsx`, `pages/ParaExams.jsx` and new `pages/para/{Exam.jsx,Exam.test.jsx,History.jsx,Queue.jsx,Schedule.jsx,center.css,core.js,feedback.js,useDraft.js}`.
- Server changes in `server/src` include `controllers/para.controller.js`, `models/{Notification,ParaTest}.js`, `routes/para.routes.js`, `services/{notification,para}.service.js` and `utils/validators.js`.
- Additional files include `server/tests/para-center.test.js`, `scripts/para-e2e.mjs`, this report and `docs/PARA-TEST-IMPLEMENTATION-PROGRESS.md`.

## Initial implementation status

The first attempt to repeat the report workflow exceeded the 12-second navigation timeout. The rerun with a 60-second navigation allowance passed all assertions. Both final sample PDFs in `acceptance-final` rendered on a single A4 page with the signature area visible. The earlier two-page Urdu layout has been corrected. Git diff checks and an added-line credential-pattern scan passed. There are 11 modified and 14 new local files, none staged. Ready for local user acceptance testing. Resolve outstanding dependency risks before any release.

## Local acceptance on this Windows workstation

Open PowerShell and run the following commands. This starts the local frontend and backend together. It uses the installed Node 22 runtime and Playwright on E drive, local Chrome, the installed MongoDB test binary, the project dependencies and a fresh test database. It needs no login information or Vercel access. Keep this terminal open.

```powershell
Set-Location -LiteralPath 'C:\Users\XPERT TECH\Desktop\Madrasah'
node .\scripts\para-practice.mjs
```

1. Wait for the build and four signed-in Chrome windows. Use the Qari Hamid examiner window. It opens the Smart Para Test Center at `/teacher/para`. The other windows belong to Office, Qari Usman and Family A. The generated logins and local API forwarding are specific to these windows. The reserved test API origin is intercepted inside Chrome and routed to Express on loopback.
2. Open **Sound settings** in the queue. Sound effects start off. Enable them and use a low volume. Close settings. Select **Start test** for Ali Rahman. Choose **Start timer**. Keep sound off throughout any actual recitation that takes place without the timer.
3. Tap **+** on **Hifz mistakes**, **Tajweed mistakes**, **Pronunciation**, **Luqma** and **Hesitation**. Each should show 1. Tap **−** twice on one counter and verify it stops at zero. Use **Undo** to restore the last change. Confirm **Reset** and check that all five counts clear. Repeat a few taps and type a distinctive custom remark. Counter changes and background saves should be silent.
4. Pause the timer. Wait for **Draft saved** after your last change. Reload the same window and choose **Resume test**. Verify the five counts, time and remark. An offline edit is held in memory until it syncs. Do not reload during a pending save.
5. Enter **89** for **Marks awarded** and choose **Passed**. Choose **Save & next student**. Select **Review again** to cancel once. No result or success sound should occur. Submit again and confirm with **Submit result**. Expect one brief success tone when enabled and paused. Check that the next student has separate entries. To check running-timer silence, submit a second complete test with the timer running. Turn sound off in the queue, reload and verify the preference remains off.
6. To try a retest, choose **Retest required**, enter marks, a reason and a future suggested date. Use **Save & return** and confirm. Refresh Office, choose **Retest**, select an examiner, review and confirm. Open the new attempt in the examiner queue and expand the previous attempt.
7. Refresh Qari Usman's window. Open **Hifz progress** and choose Ali. Check all 30 Para tiles and the pass count. Family A should see Ali only. Open **Student report** and use the print dialog to save a PDF. Repeat with Urdu selected, checking the right-to-left layout and signature area.
8. In Chrome press **F12**, then **Ctrl+Shift+M**. Select Responsive and try **320 × 844**, **390 × 844** and **768 × 1000**. Verify the queue, counter controls, visible save buttons, progress tiles and Urdu labels without horizontal scrolling. This simulates a phone screen.
9. Press **Enter** in the terminal to close the practice windows and stop the temporary database. A new run generates new fixtures. Test build output stays on E drive. The launcher accepts `--check` for a headless startup check.

For normal local development with an already configured **isolated test database** and loopback client API, use `npm run dev --workspace server` and `npm run dev --workspace client` in separate terminals from the same repository root. Use the URL printed by Vite. Do not use real student accounts, production environment files or production database connections for acceptance testing. The practice command above avoids those prerequisites.

## Security and final QA

18–19 December 2026. This section supersedes the initial counts and release guidance above. The working tree contains 24 modified and 17 untracked files, compared with 25 changes at the previous checkpoint. All work remains local. The [security review](PARA-TEST-SECURITY.md) lists each affected package, version, dependency path, application risk and fix.

| Verification | Previous | After hardening |
| --- | --- | --- |
| Server | 100 tests, 19 suites | 104/104, 20 suites, 451.417 s on the final tree |
| Client | 12 tests, 2 files | 13/13, 2 files, 8.79 s |
| Production-mode Vite build | Passed, 2,106 modules | Passed on Windows Node 22.24.0 in 16.72 s, 2,114 modules |
| Production audit | 13 including 2 critical | 0 findings |
| All dependencies | 41 including 8 critical | 18 moderate, all in development tooling |
| Authenticated Chrome | Passed | Full Para workflow, two-session publication, local practice startup and 56 signed-in routes passed. |
| Git and credential checks | 25 changes | 41 changes, none staged. Whitespace checks passed. No credential patterns in additions, new files or five build text assets. |

- The full server suite includes authentication, password policy, role scoping, linked children, student and class management, attendance, corrections, daily reports, historical exams, messages, JaaS, permissions, notifications, media, imports, rate limiting and advanced workflows. Added regression coverage for Zod update behavior, password hashing and audit immutability, and ExcelJS round-trip and streaming reads.
- The client and Chrome runs covered five counters, rapid input, undo, reset confirmation, automatic and explicit drafts, reload, conflicting editors, denied operations, retry with preserved input, Save & next student, distinct retest history, progress, examiner assignment, parent scope and notifications. The separate race returned 200 and 409 with one result and one parent notice. A parent without a link received 403.
- Verified SweetAlert2, keyboard input, normal counter animations, reduced motion, and no overflow or clipped controls at 320, 360, 375, 390, 430, 768, 1024, 1440 and 1920 CSS pixels in tested views. Exam screens and progress were exercised in Urdu RTL. Chrome generated single-page A4 English and Urdu examples with the tracker and signature. The English singular record label was corrected during review.
- The examiner starts muted. Counter input, background saves and a submission while the timer was running produced no oscillator starts. Failed and successful submissions with the timer paused produced separate nonzero signal samples. An interrupted request showed a short localized retry message, retained the marks and did not complete a result. A mismatched completion cannot trigger advancement. Mute persisted across reload. The timer is the signal for recitation. Keep sound disabled for untimed recitation. No microphone monitoring is used.
- Headless practice startup confirmed the four user sessions and three scheduled tests. The interactive launcher uses the same setup and opens visible Chrome windows. Browser evidence and audit reports are under `E:\Madrasah-check-01a28526\para-security`, with the final rerun in `qa-post-fix`. A local synthetic API origin was used. No production service or credentials are required.
- The final 117 automated tests include a new six-request attendance policy regression. The first full server run passed 103 tests before the route check uncovered that problem. The final run added one test and passed all 104. The additional post-fix Chrome workflow passed. Both inspected 19 December samples fit on one A4 page, 154,480 bytes for English and 291,310 for Urdu.

### Additional regression caught in Chrome

On a new database, visiting the absence follow-up page made several attendance insight requests together. The initial broad test opened every page but reported a 409 on that page in two runs. The controller performed a separate lookup and insertion for the global policy. The new concurrent test failed before the change. Initialization now uses the unique scope key and applies schema defaults and timestamps only when the row is inserted. Existing policy reads do not write. Administrator-only editing remains unchanged.

The final `routes` run passed all 56 routes from the application router with a fresh synthetic database, including 26 admin, 17 teacher and 13 parent pages. It verified the final URL, nonempty main content, no observed page exception and no failed HTTP status from the test API during the page checks. This is a navigation check. It does not exercise every action inside every page. To reproduce, replace `after` with `routes` in the browser command above.

### Changed files compared with the implementation checkpoint

The original file groups listed above remain. This pass also changed root `package.json`, `package-lock.json`, both workspace manifests, `client/src/main.jsx`, `server/src/models/{User,AuditLog}.js` and `server/src/routes/{class,parent,student,teacher}.routes.js`. It added `server/tests/dependency-compatibility.test.js`, `scripts/para-practice.mjs` and `docs/PARA-TEST-SECURITY.md`. The route check also led to changes in `server/src/controllers/attendanceInsights.controller.js` and `server/tests/advanced-calculations.test.js`. Existing Para files updated in this pass include `Exam.jsx`, `Exam.test.jsx`, `History.jsx`, `Schedule.jsx`, `useDraft.js`, server validators, the Chrome harness and the two progress and verification documents.

### Limits

The build still warns about the main chunk (1,085.24 kB, 291.87 kB gzip). The lazy Para JS is 55.72 kB, 17.80 kB gzip. Mongoose 9 warns about existing `new: true` update options. Plan a separate change to `returnDocument: 'after'` across affected controllers. The tests verified current behavior. No real JaaS meeting, physical device, speaker listening test, large roster, live data migration, replica-set failure or actual Linux runtime was tested. The local build and dependencies were verified without contacting or changing Vercel. Keep the work local for acceptance testing and track the development advisory.

## Visual polish and final regression

19 December 2026 · `feature/smart-para-test` · This section supersedes earlier file and test counts. The starting checkpoint for this pass contained 41 local changes, including the prior dependency repairs and attendance race fix.

### Using the updated examiner view

Start the [isolated practice session](#local-acceptance-on-this-windows-workstation). In Qari Hamid's queue choose **Start test**, then **Focus mode**. The same editor stays mounted. The main navigation disappears, the timer and all five counters stay available and **Marks** jumps directly to the marks field. **Details** reveals staff, class, date, queue position and timer controls. Use **Exit focus** or Escape to return. Focus continues when advancing to the next scheduled student. Confirmations still require a deliberate submission and return focus to the initiating control on cancellation.

- At 390 × 844 the original editor showed 4 counters in English light, 3 in English dark and 3 in both Urdu themes. The updated regular and Focus views show all 5 in each combination. The action bar has a separate layout row, scroll padding and safe-area clearance. Short landscape windows can scroll the whole form.
- The Para route uses logical sidebar spacing, dark shell colors, isolated mixed-script names and identifiers, direction-aware navigation and consistent Urdu typography. The interface uses the existing language and sound preferences. User-entered remarks retain their original script and line breaks.
- Comparisons require completed attempts for the same student, Para and completion record with valid marks on the same scale. The synthetic retest improved from 65/100 to 93/100, a gain of 28 percentage points. Numeric counts show fewer, more or unchanged mistakes. Missing historical values stay unavailable.
- The report uses the name and HTTPS logo supplied by the existing branding response. No live settings were accessed. The fixture has the default app name and no institutional logo, so the examples show the neutral book symbol. The supplied-logo path was checked separately in a component test. The reference is the saved exam identifier. Exercise unusually long remarks and multi-attempt histories on the intended printer before rollout.
- The original success and error cues still describe software outcomes, independent of grades. An optional, default-off admin alert applies only to a partial bulk assignment. No cues were attached to counting, timer controls or automatic draft saves. Keep sound off when reciting without the timer. Browser testing measured nonzero Web Audio signals. No subjective listening test was performed.

### Test evidence

| Check | Observed result |
| --- | --- |
| Backend on Node 22.24.0 | 104/104 in 20 suites, 547.688 s. No backend changes in the UI pass. |
| Client | 16/16 in 2 files, 7.60 s. Added coverage for equivalent attempts, missing values, branding, unchanged Urdu remarks and expandable details. |
| Vite production mode on Windows | Passed in 13.86 s, 2,116 modules. Para JS 64.83 kB, 20.18 kB gzip. Main JS 1,085.34 kB, 291.90 kB gzip. The large-chunk warning remains. |
| Authenticated Chrome | 56 signed-in routes passed. Concurrent publication returned 200 and 409 with one result and one parent notification. An unlinked parent's request returned 403. |
| Audio and motion | Confirmed silent counters and saves, silent submission with the timer running, volume persistence, mute, two nonzero outcome signals and no overlapping starts. Verified counter animation, dashboard card styling, progress animation, next-student transition, confirmation entrance, success check and reduced motion. |
| npm security | Same verified lockfile bytes. 0 production findings, 18 moderate development findings through glob, 0 high and 0 critical. See [security review](PARA-TEST-SECURITY.md). |

### Local evidence and reproduction

Use the build and synthetic MongoDB configuration in [Reproduction and files](#reproduction-and-files). The optional browser modes are `visual-before` against the original UI build and `visual-after` against the updated build. Run `node scripts/para-e2e.mjs <build-directory> <output-directory> visual-after`. The tool signs into isolated role-specific sessions and writes images, PDFs and layout measurements to the supplied directory. The original build is required for an authentic before comparison.

All review artifacts remain outside Git under `E:\Madrasah-check-01a28526\para-security`. Open `visual-review.html` for side-by-side comparison. The original 160 screenshots are in `ui-before`. The new 192 are in `ui-final`. The original had no Focus Mode, so its standard examination screen is paired with the new Focus Mode. Each set covers widths 320, 360, 390, 430, 768, 1024, 1440 and 1920, in English and Urdu, light and dark. The original nine-width checks also cover 375. The examiner, teacher and parent views include the queue, active marking, dialog, progress, history and results.

The UI pass changed `client/src/components/Layout.jsx`, `client/src/pages/ParaExams.jsx`, the Para-specific `Exam.jsx`, `Exam.test.jsx`, `Queue.jsx`, `History.jsx`, `Schedule.jsx`, `core.js`, `feedback.js`, the browser workflow and both Para progress documents. Added `client/src/pages/para/surface.css`, `client/src/pages/para/report.css` and `scripts/para-visual.mjs`. No production settings, authentication, role checks, JaaS code, server models, database records or dependencies were changed in this pass.

During review the initial Urdu report pushed the result card onto the second page. Removing duplicate single-result identification from the print summary and tightening print spacing kept all content on one A4 page in both final samples. Both were rendered and inspected in color and grayscale. The final English PDF measured 238,100 bytes and Urdu measured 435,105 bytes. PDF inspection with pypdf confirmed embedded Type 3 glyph programs and Unicode mappings including Inter and Noto Nastaliq Urdu. The final samples are `ui-final/report-en.pdf` and `ui-final/report-ur.pdf`.

An intermediate responsive check measured the sidebar during its transition from mobile to desktop. The browser harness now waits for the drawer animation to complete before measuring. The one-pixel sidebar threshold and existing layout assertions remain in place. Test files and screenshots use synthetic data. No physical phone, physical print, live school logo, live JaaS meeting, Linux runtime or deployment was tested in this pass.

### Final local verdict

All 192 after-layout checks passed, including sidebar placement and access to the last editor control. All five counters were visible in 64/64 exam and Focus Mode captures with the synthetic names. The before set showed all five in 16/32 exam captures. Verified every file in the 160-before and 192-after sets and exercised the local comparison page in Chrome. Sample images were reviewed visually. The 120 automated tests passed. Ready for local acceptance with the limitations above. No commit, push, merge, deployment or Vercel setting change.
