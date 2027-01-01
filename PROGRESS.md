# Android development progress

**Local verification through v0.19.1. Successful real Google authentication deferred to mandatory v0.23.0 UAT under the revised roadmap. See the release evidence below for completed milestones.** [Roadmap](docs/ROADMAP.md) · [Changelog](CHANGELOG.md)

Current [approved Web campaign handoff](#web-campaign-handoff) · [resume pointer](docs/SESSION_HANDOFF.md)

**Testing workflow (2026-12-30).** Updated [session rules](AGENTS.md) and [focused commands](docs/TESTING.md). Verified command failure and timeout status propagation. One final `scripts/test-all.sh` run exited 0 with 21 backend and 40 Flutter tests, static and build checks, isolated API and database scenarios, Android workflows on emulator-5554, runtime logs and cleanup. No application version or release change.

Follow session order A through D where applicable. Task IDs stay stable when work moves between sessions. Each session budgets five hours including verification. Unchecked means pending unless marked **In progress** or **Blocked** with a reason. Check only after the matching test passes and record evidence beside the task.

## [v0.1 Project Foundation](docs/releases/v0.1.md)

Historical evidence for the existing Flutter shell. The client below was retired in v0.1.1.

- [x] v0.1-T1 · A · 1.5h — Create the Flutter Android project and feature folders
- [x] v0.1-T2 · A · 2h — Wire Riverpod, GoRouter and Supabase configuration
- [x] v0.1-T3 · A · 1.5h — Add shared Vietnamese amount and date formatters

**Verification.** Dependency resolution, formatting, static analysis, all seven tests and the debug APK build passed. A clean Android 11 ARM64 emulator launch showed Nha khoa Pi and the Vietnamese offline notice without credentials.

Unit and widget evidence in [foundation tests](test/foundation_test.dart) and [widget tests](test/widget_test.dart) covers the localized root route, missing and invalid settings, lazy client creation, whole VND and the UTC year boundary.

**D-10 setup assessment.** No database exists in v0.1. An encrypted off-site export is the free-tier candidate and requires an operator, storage and restore checks. Compare managed backups if the clinic needs shorter recovery intervals. Ownership, retention, acceptable loss and recovery time remain OPEN. Agree targets before billing and rehearse before live use.

## [v0.1.1 Google Cloud Ready Architecture](docs/releases/v0.1.1.md)

- [x] v0.1.1-T1 · A · 5h — Remove the old Flutter client and replace settings with a public API origin
- [x] v0.1.1-T2 · B · 5h — Create a NestJS TypeScript package with minimal health REST endpoint and OpenAPI contract
- [x] v0.1.1-T3 · C · 5h — Configure Prisma PostgreSQL connectivity and versioned migration workflow
- [x] v0.1.1-T4 · D · 5h — Package the API for Docker and verify Android integration and offline fallback

**Backend foundation.** T2 passed clean install, build, lint, formatting, four unit tests and three HTTP end-to-end tests including the generated OpenAPI contract. npm audit reported zero vulnerabilities.

T3 passed Prisma validation, a read-only runtime query and a migration rehearsal using separate roles on disposable PostgreSQL 17. The isolated probe applied once across two runs. Missing migration configuration failed without runtime fallback. Invalid runtime credentials produced a sanitized error. No migration SQL was added to the project. The initial migration rehearsal used local PostgreSQL only.

**v0.1.1 database follow-up.** Verified the configured Neon development database through Prisma 7.10.1 with a pooled runtime SELECT 1 and a direct Prisma CLI SELECT 1. Both passed. The running backend returned 200 on two readiness checks and 200 on liveness before and after. SIGTERM completed with exit code 0. No migrations or writes ran on Neon. All 11 tests passed, including unavailable database 503, recovery, liveness isolation, shared concurrent probes, shutdown and rejection of pooled migration settings. Build, lint, type checks, formatting, Prisma validation and OpenAPI regeneration passed. See the [migration and Cloud SQL guide](backend/README.md).

**T4 container verification.** Docker image built and ran as non-root on PORT 9187. Health, production Swagger denial, sanitized request logs, a container database check and graceful SIGTERM exit passed. The runtime checks below complete the Android portion. See [backend setup](backend/README.md).

**T1 and T4 runtime evidence.** Removed the legacy client and settings, replaced the root configuration with a public API origin and preserved the native Firebase setup described below. Flutter analysis, 8 unit/widget tests and the Android integration test passed. NestJS built successfully and all 11 backend tests passed. The host returned HTTP 200 for liveness and Neon readiness. Android 11 ARM64 reached both routes through 10.0.2.2:8080 with local NestJS and with Docker mapped to container port 9187. Verified offline cold start and successful manual retry after restarting the container. Backend logs confirmed both 200 responses. Emulator logs showed nonfatal graphics warnings without an application crash.

Both APKs built and were checked for database credentials and retired client settings. Compiled debug policy permits HTTP only to the emulator host. The ARM64 release build denied cleartext and displayed no development checks. Release signing remains deferred. No authentication, schema changes or deployment.

**v0.1.1 Firebase verification.** Moved the local Google Services configuration into android/app/ and verified its registered package and generated project and app IDs. Restored the Google Services plugin and Firebase BoM with firebase-common. Clean, dependency resolution, analysis, eight Flutter tests and the debug build passed. The Android 11 emulator logged successful default Firebase initialization, displayed the connected screen and reached both backend probes. No Analytics or Authentication enabled.

## [v0.2.0 Authentication](docs/releases/v0.2.md)

**Verification.** Applied 202612290001_auth_users to verified Neon development only. Migration status current. Backend build, lint, type checks, schema validation, 14 tests and disposable PostgreSQL concurrency test passed. Live health and readiness returned 200, missing and invalid tokens returned 401. Flutter analysis, 16 tests, debug APK and the signed-out Android integration test passed on PiDentalGoogle (API 35). Docker build passed. On emulator-5554, Google sign-in opened the profile, the backend returned HTTP 200 and Neon showed one active user with one mapping. A cold restart restored the profile. Logout, Back navigation and chooser cancellation returned to login. No crash or unhandled Flutter error in the inspected app logs. After cancellation, signing in again returned HTTP 200 and restored the welcome screen. Both database connections confirmed one active user and one mapping. Forced refresh failure was simulated in the HTTP client tests. The Admin credential library issued a fromJSON deprecation warning without affecting sign-in.

- [x] v0.2-T1 · A · 5h — Connect Firebase Google sign-in and handle cancellation
- [x] v0.2-T4 · B · 5h — Verify ID tokens in NestJS and map internal users through Prisma
- [x] v0.2-T2 · C · 2.5h — Restore sessions and guard routes
- [x] v0.2-T3 · C · 2.5h — Verify identity reuse and logout cleanup

## [v0.2.1 Automated Testing Foundation](docs/releases/v0.2.1.md)

- [x] v0.2.1-T1 · A · 5h — Verify the unattended test stack, Android lifecycle and resource isolation.

**Isolation correction.** An early device test removed the development package during Flutter test cleanup despite a distinct test application ID. Reinstalled the original development APK. Its local session was lost. The revised runner builds integration APKs, checks their package IDs before installing with adb, removes only the test package and compares the development install path after cleanup.

**Final run.** scripts/test-all.sh exited 0 unattended on emulator-5554. Backend formatting, lint, types, build, OpenAPI, Prisma validation, Docker build, 16 tests and the separate PostgreSQL concurrency check passed. Six synthetic identities were reused without granting roles. Verified 401, 403 and production rejection of unsigned tokens. Flutter formatting, analysis, 16 tests, debug build, both probe checks, token refresh, process restart, logout and account switch passed. No detected runtime errors. Confirmed the development installation was unchanged in the corrected run. Test APK, PostgreSQL and test listeners were removed. The development API stayed up on 8080. Real Google sign-in was not repeated.

## [v0.3.0 Role Management](docs/releases/v0.3.md)

- [x] v0.3-T1 · A · 2h — Define clinic membership and approved first Admin setup
- [x] v0.3-T2 · A · 3h — Implement atomic role assignment and audit
- [x] v0.3-T3 · B · 2h — Expose role selection and assignment in Vietnamese
- [x] v0.3-T4 · B · 3h — End roles with audited Admin controls

**T1 and T2.** Applied 202612290002_clinic_roles only to the verified Neon development target and disposable test databases. Development migration status is current and SELECT 1 passed. No development administrator or role granted. The test command set up two synthetic clinics and ten identities. Repeated setup was idempotent. Confirmed 401 and 403 handling, rejection of duplicate grants and self-promotion, scoped member operations, audit entries and cross-clinic denial.

**T3 and T4.** The final ./scripts/test-all.sh run exited 0 without interaction. Backend dependency install, formatting, lint, type check, build, OpenAPI, Docker build, Prisma checks and 17 backend tests passed. Separate PostgreSQL concurrency and live API checks passed. Concurrent administrator self-removals produced one success and one conflict. Suspension and revocation blocked the next request. Other grants remained intact.

Flutter analysis, formatting, 21 tests, debug APKs and device integration passed on emulator-5554. Verified all five homes, unassigned and inactive access, clinic and role switching, denied navigation, member search, confirmed grant and revoke, restart and logout. The earlier Android semantics assertion did not recur on the complete run. The runner checked logs and preserved the development package. Test services and the test APK were removed. The v0.3.0 development app opened at login with both probes ready on port 8080. The real Google chooser was not exercised.

## [v0.4.0 Patient Management](docs/releases/v0.4.md)

- [x] v0.4-T1 · A · 5h — Create patient registration and code validation
- [x] v0.4-T2 · B · 2.5h — Implement scoped patient search
- [x] v0.4-T3 · B · 2.5h — Connect registration and result screens

**Verification (2026-12-30).** Applied additive migration `202612300001_patients` to the verified Neon development database and checked migration status and connectivity. No real profiles or permissions changed. `./scripts/test-all.sh` exited 0 with 19 backend tests, isolated PostgreSQL and Firebase Emulator API checks (concurrent codes, shared contacts, isolation, stale writes and audit), 32 Flutter tests, APK build and unattended Android workflows A–E (`PI_PATIENTS_OK`). Test services exited. The development APK started on emulator-5554 with the login screen and backend readiness confirmed on port 8080.

## [v0.5.0 Patient Linking and Family Access](docs/releases/v0.5.md)

**Recovery (2026-12-30).** v0.4.0 was already committed in `87c5e18`. Its separate verification was stopped after the scope correction. Recovered T1–T5 in backend patient-access, Flutter patient_access, API and Android tests, scripts and docs (25 modified, 14 untracked, nothing staged before this progress edit). Prior pi5run recorded a complete pass. Neon read-only metadata matches all four SQL migrations including `202612300002_patient_access`, none unfinished. D-04 requires independent in-person original document checks, coded outcomes and applicable consent or authority. Active grants allow personal reads without roles or enrollment. Non-active memberships, disabled users, archived patients and ended grants deny reads. Only Admin assigns roles.

**API and Flutter checkpoint.** Added rejection checks for free-text notes and document fields and confirmed receptionist approval without enrollment in scripts/access_checks.py. The release run passed 21 backend tests, Docker build, clean migration and repeat deploy, Firebase Auth Emulator, PostgreSQL API checks, forced grant rollback, formatting, analysis and 40 Flutter tests. Development liveness and readiness returned 200.

- [x] v0.5-T1 · A · 5h — Submit requests and display own status
- [x] v0.5-T2 · B · 5h — Handle clarification, response and rejection
- [x] v0.5-T3 · C · 5h — Approve verified requests atomically
- [x] v0.5-T5 · D · 2h — Verify independent review and grant scope
- [x] v0.5-T4 · D · 3h — Support individual revocation and review history

**Acceptance results (2026-12-30).** `./scripts/test-all.sh` exited 0 on Android 15 emulator-5554. Isolated APK build, NestJS probes, Firebase authentication, account switching, patient management, family switching, revocation, denied reads, runtime logs and cleanup passed (`PI_ACCESS_OK`). The test runner preserved the development installation.

- T1 passed. Family submission without CCCD remained pending and exposed no patient.
- T2 passed. A coded question, response and rejection produced the expected history without a grant.
- T3 passed. Missing evidence failed. Forced grant failure rolled back the approval, evidence clearing and events.
- T4 passed. Two guardians shared a child and one held two grants. Revocation blocked only one pair in the same session. Review history remained accessible.
- T5 passed. A second reviewer role could not override self-review denial. READ_PROFILE did not authorize BOOK. Restricted memberships, disabled accounts and archived patients were denied.

**Release checkpoint.** The v0.5.0 development APK opened at Vietnamese sign-in with no app-scoped exceptions. No live sign-in attempted. Local API PID 18238 and emulator-5554 were left running. No outstanding v0.5.0 failures. The release spans 42 files including the migration, backend, Flutter features, tests and documentation. Review and commit only this release. Stop before v0.6.0.

## [v0.6.0 Dental Service Management](docs/releases/v0.6.md)

- [x] v0.6-T1 · A · 1.5h — Add scoped service creation. Doctor and Admin created services. Patient, inactive, revoked, unassigned and outside identities were denied.
- [x] v0.6-T2 · A · 2h — Build catalog list and price form. Isolated HTTP tests created Trám răng, Cạo vôi, Nhổ răng and Tư vấn. Negative and fractional prices failed. Android created a group and service, searched, filtered, edited and reviewed history.
- [x] v0.6-T3 · A · 1.5h — Verify price changes against a synthetic snapshot. The original 100 VND copy stayed at 100 after the change to 120. Concurrent edits yielded one success and one conflict. Forced history and audit failures each rolled back the entire price change.

**Database and API checkpoint (2026-12-30).** Confirmed v0.5.0 and a clean tree before work. Applied additive migration `202612300003_service_catalog` to verified Neon development after isolated PostgreSQL checks. Status and database connectivity passed. No development fixtures. CatalogModule and OpenAPI add clinic-scoped category and service operations, transactional DV codes, bigint VND as decimal strings and versioned audit. Only Admin archives, restores and reads audit. Doctor and Admin can edit prices. Two-clinic authorization and isolation passed.

**Flutter checkpoint.** Added service models, repository, keyed screens, forms and protected routing. Corrected a loading indicator during price confirmation and snackbar overlap on cancellation. Both affected tests passed after fixes.

**Final verification.** `./scripts/test-all.sh` exited 0 with 23 backend and 45 Flutter tests, format, lint, type checks, builds, schema, contract, migration, Docker, Firebase Auth Emulator and disposable PostgreSQL checks. Android 15 emulator-5554 passed all previous workflows plus catalog A–E (`PI_SERVICES_OK`), including archive, restore, read-only actions, route denial and outside-clinic denial. Runtime logs and cleanup passed. Normal v0.6.0 debug APK opened at Vietnamese login without app exceptions. APK scan passed. Local API PID 23619 on port 8080 returned 200 ok, 200 ready and 401 for unauthenticated services. No live account interaction. No open release blockers. Review and commit only the release changes and stop before v0.7.0.

## [v0.7 Doctor Schedule](docs/releases/v0.7.md)

**v0.7.0 verified (2026-12-30)** Started clean at ee2f82f. Confirmed the direct migration and runtime connections target the same development Neon database. Applied additive 20261230000000_doctor_schedule and 20261230000100_schedule_timestamps. Prisma reports current. No development fixtures. Clean isolated migration passed too.

**API checkpoint** NestJS scheduling, Prisma and OpenAPI use membership IDs, local recurring minutes, UTC exception windows, a shared doctor version, clinic then role locks and transactional events. Three focused tests passed under America/New_York. Auth Emulator and isolated PostgreSQL passed two-clinic denials, concurrent template and exception edits, role removal, restoration and forced audit rollback.

**Flutter checkpoint** Five focused tests passed. Corrected route guard lint found by the first suite. Isolated Android workflows A–E passed in America/New_York and restored Asia/Ho_Chi_Minh. The normal debug APK showed Vietnamese connected login on emulator-5554 with clean app logs and artifact scan. Preserved existing PID 23619 on 8080. Development v0.7.0 PID 28335 on http://127.0.0.1:8081 returned 200 ok, 200 ready and 401 for anonymous doctor listing. The debug run overrides API_BASE_URL to http://10.0.2.2:8081. No manual Google interaction.

**Final verification** ./scripts/test-all.sh exited 0 with 26 backend and 50 Flutter tests, formatting, analysis, lint, type checking, schema, contract, builds, Docker, migrations, API scenarios, all prior Android workflows, PI_SCHEDULE_OK, runtime logs and cleanup. No credential findings after reviewing the existing ephemeral test URL. Working tree at review contained only release files. No unresolved release failures. Stop after local release commit. Schedule previews are provisional. Resolve existing booking conflicts before any separately authorized v0.8 work.

- [x] v0.7-T1 · A · 5h — Rejected zero, reversed, invalid and overlapping windows without partial writes.
- [x] v0.7-T2 · B · 2.5h — Monday leave preserved Tuesday hours. Verified gaps, alignment, elapsed starts and exact duration boundaries.
- [x] v0.7-T3 · B · 2.5h — Android saved and read back 08:00–12:00 and 13:00–18:00 in a different device zone. Verified leave, blocks, replacement, settings and role limits.

## [v0.8 Appointment Booking](docs/releases/v0.8.md)

**Recovery 2026-12-30** · Resumed on main at e7b90ab with unstaged and untracked release changes and an empty index. Recovered Prisma, NestJS, OpenAPI, Flutter, scripts, documentation and focused results. Development Neon already had 20261230080000_booking. All eight migrations finished, zero incomplete, Prisma diff empty and both interval and estimate checks validated. No development migration or data write needed.

- COMPLETED (implementation and prior focused evidence) 1 schema/migration, 2 personal grants, 3 staff authority, 4 catalog APIs, 5 availability, 6 horizon, 7 transaction, 8 overlaps, 9 concurrency, 10 schedule protection, 11 replay, 12 codes, 13 snapshots, 14 audit, 15 self, 16 family, 17 staff UI, 18 list/detail, 19 backend tests, 20 Flutter tests.
- PARTIALLY COMPLETED 21 Android runtime, 22 security and isolation, 23 documentation, 24 verification and commit. This classification describes recovery only.

**Corrections** · Updated the contract test for 12 appointment routes. Placed optional booking authority after required evidence and verified profile-only approval omits it. Added equal-duration staggered requests and a revoked self POST. Separated the late race from the rollback fixture. The full suite exposed HTTP 429 when reusing the rate-limited account. Dedicated synthetic booking-owner passed focused and full checks without changing limits.

**v0.8.0 verified** · Items 21–23 complete. Item 24 verification passed. ./scripts/test-all.sh exited 0 with 28 backend and 57 Flutter tests, formatting, lint, analysis, builds, OpenAPI, schema, Docker, isolated migrations, Firebase Auth Emulator, Android workflows, runtime logs and cleanup. Development API PID 37900 at http://127.0.0.1:8080 returned 200 ok and 200 ready. Normal debug APK on emulator-5554 showed connected Vietnamese login with clean app logs after cleanup. Asia/Ho_Chi_Minh restored. No manual sign-in, secret findings or unresolved failures. At review 42 release files on main. Commit locally and stop here.

- [x] v0.8-T1 · A · 5h — PostgreSQL races admitted one winner for 09:00–09:30 vs 09:15–09:45, unequal durations, identical starts and one patient across doctors. Unique codes, authorized replay, frozen estimates and forced audit rollback passed.
- [x] v0.8-T2 · B · 5h — PENDING blocked availability. Incompatible leave and step edits failed. Concurrent booking and day off produced one winner. Timezone and horizon passed.
- [x] v0.8-T3 · C · 2h — Adjacent reservations passed. Android PI_BOOKING_OK covered self, family, conflict refresh, Receptionist guest, history and detail. Four mobile reservations and zero guest grants.
- [x] v0.8-T4 · C · 3h — Time-only slots, revoked self creation, revoked family replay, forged patient, Doctor ownership, staff role and two-clinic denials passed.

## [v0.9 Appointment Management](docs/releases/v0.9.md)

### v0.9.0 checkpoint 1 · preflight
Clean baseline 88ce91b, v0.8 complete. Eight Neon migrations current. Firebase Android package matches emulator-5554 app configuration. Docker available. Auth Emulator and disposable PostgreSQL start in scripts/test-all.sh, currently idle. Reviewed clinic-first locking, blocking predicate, snapshot and submission digest, explicit grants, assigned reads and AppointmentEvent. No exclusion constraint. Scope recorded in docs/releases/v0.9.md. Walk-in storage clarification pending. Next extend events, grant approval and lifecycle policy. Only release spec and progress edited, no tests yet.

### v0.9.0 checkpoints 1–4 · backend implemented, verification pending
T3 approved separately, WAITING uniqueness per local day. Migration 20261230090000_lifecycle generated, not deployed. Extended grants with explicit appointmentManage, reused appointment events for versioned history and added transactional receipts including no-ops. Shared slot validation and clinic → sorted doctor roles → users → appointment locks. Added action, history, availability and walk-in controllers. TypeScript build passed. Working tree includes backend schema, migration, modules, version and docs only. Next run isolated races, add Android UI, tests, deployment checks and release gate.

### v0.9.0 checkpoints 5–6 · focused evidence
Vietnamese detail actions, timeline, filters, appointment moves, walk-in registration, list and void, explicit grant approval implemented. Baseline 7 booking widget tests passed, two Dart lint findings corrected. Backend lint/build and both transition tests passed. Isolated Auth Emulator plus PostgreSQL migrations, two-clinic fixtures, booking, doctor/patient move races, check-in vs cancellation, cancellation vs move, replay, failure rollback, personal redaction and walk-in races passed after fixing a fixed-clock tied test selection. Android workflow extended, not yet verified.
Neon read-only checks found matching runtime and migration targets, development mode, eight migrations and no v0.8 Prisma drift, zero bookings or creation events and zero invalid or overlapping bookings. Reviewed entire SQL. Initial write rejected by automatic approval review. Conditional user authorization received. Recovery verification still pending, no development schema change. Working tree unstaged, next run widget and Android scenarios and final regression.

### v0.9.0 checkpoint 7 · development migration and focused Android
User confirmed six-hour Neon history across all branches. Both connections verified development project gentle-band-38891252, branch br-quiet-recipe-br6bc6e1, neondb. All eight legacy checksums matched, no pre-migration drift, no competing active sessions. Recovery point 2026-12-30T04:39:30.313Z (database UTC). Only reviewed 20261230090000_lifecycle applied. All 21 legacy table counts and ordered row digests matched pre/post. Zero appointments and events before and after, zero invalid or overlapping intervals, six interval, estimate and ownership constraints verified. Event immutability, grant defaults, waiting index, runtime SELECT, Prisma status and diff passed within 6.2 seconds. No restore. Verify non-empty backfill separately in disposable PostgreSQL.
11 new Flutter tests and focused Android PI_BOOKING_OK passed on emulator-5554 with personal, family, staff, doctor, authorization, conflict and walk-in paths. Development installation unchanged. No staged changes. Next finish integrity regression, normal runtime, docs, final suite, Git review.

### v0.9.0 checkpoint 7 · regression running

Populated isolated v0.8 upgrade matched all 14 original synthetic bookings and creation events. Forced mutation audit failure rolled back version, status and receipt. Append-only protection rejected history edits. Same-day early and late policy checks, stale versions, concurrent state transitions, archived catalog restrictions and original estimate after service edits passed. Development db:check, liveness and readiness returned success. Restarted only the session-owned server after a final authorization and ordering review. OpenAPI route allowlist extended. Focused contract and management tests passed. Full unattended verification running. Release changes unstaged.

### v0.9.0 checkpoint 8 · verified 2026-12-30

- [x] v0.9-T1 · A · 5h — Confirm, check in, start, complete, reject, no-show and cancellation passed. Exact cutoff, reason validation, assigned ownership, revoked replay, personal redaction, slot release and terminal state checks passed.
- [x] v0.9-T2 · B · 2.5h — Database races admitted one conflicting writer. Android competing client took the target, original booking stayed reserved, second move succeeded and released the old slot. Snapshot, reassignment, history and rollback passed.
- [x] v0.9-T3 · B · 2.5h — Independent clinic arrivals, simultaneous registration, retry, duplicate prevention, scheduled redirection, void audit and Android registration and void passed.

Final ./scripts/test-all.sh exited 0 on the release code. 30 backend and 68 Flutter tests passed, plus lint, type checks, formatting, analysis, OpenAPI, builds, Docker, migration replay, 14 synthetic v0.8 backfills, two-clinic authenticated scenarios, rollback, real database races, isolated Android workflows, runtime logs and cleanup. Normal development debug app left connected on emulator-5554 (Asia/Ho_Chi_Minh). API PID 48744 at http://127.0.0.1:8080 returned 200 ok, 200 ready, anonymous walk-in 401, then two 200 app probes. App-scoped logs clean. No manual Google sign-in. Reviewed the ephemeral password expression in the existing runner and adjacent Google Sign-In SDK identifiers in the compiled string table. No credentials or test settings found in the release changes or normal APK. No unresolved release blockers. Only release changes on main at precommit review. Local commit authorized after review. Stop at v0.9.0.

## [v0.10 Daily Schedule](docs/releases/v0.10.md)

### v0.10.0 checkpoint 1 in progress
Clean main 513b2b1. Verified v0.9 T1–T3 evidence and release gate above, nine development migrations current. Docker available, emulator-5554 online, isolated services runner-owned and idle. No persistent writes or recovery verification. Next extend clinic-locked lifecycle and daily queries, then Android and isolated checks.

### v0.10.0 checkpoints 2–4 · initial backend
Added bounded repeatable-read daily projection and batched effective hours, filtered summary, stable queue and current IDs. Clinic row lock serializes check-in, registration, starts and completion. Versioned assignment events double as receipts, with no-op receipts hidden. Migration 20261230100000_daily_queue reviewed and replayed on isolated PostgreSQL 17, zero events. Backend lint and type check passed. Both Neon connections matched gentle-band-38891252 / br-quiet-recipe-br6bc6e1 / neondb, no bookings or arrivals. User verified six-hour History across branches, no write approved. Android package matches Firebase. Next capture preflight evidence and approval, add UI and tests. Main unstaged.

### v0.10.0 checkpoint 7 · development migration completed early
User explicitly approved only 20261230100000_daily_queue. Reviewed SQL SHA-256 d34cb8f3979e6fc0bed11dd06180390c37f1fc8488ae10d19415d3c5a6f29279. Both targets and development mode revalidated, nine legacy checksums exact and no drift. Recovery point 2026-12-30T06:11:14.935Z within owner-confirmed History. Immediately after deploy at 06:11:21.558Z, all ten checksums matched, 24 legacy table counts and ordered row digests plus 29 appointment constraints unchanged (combined SHA-256 b0e2408e96b4ecb1252db5920fe03fbd381871181021afbe7bbb3e3947f25346). Zero appointments, arrivals, new events, duplicate arrivals or active visits. Three history triggers enabled, runtime SELECT, migration status and schema diff passed. No restore. Do not reapply. Added docs/INFRASTRUCTURE.md, AGENTS.md preflight and database/security references. Focused isolated HTTP and PostgreSQL assignment, replay, history, guard, void/start and reassignment races passed, plus two Node unit cases. Continue Flutter and device verification. No commit.

### v0.10.0 checkpoint 5 · dashboard
Added schedule and queue models, list, timeline, filters, doctor picker, history and action confirmations in the existing appointment flow. Foreground refresh and key reuse implemented. Initial six Dart brace lint findings being corrected. Next run widget cases and device workflows, finish documentation and full gate. Working tree unstaged, no further migration required.

### v0.10.0 checkpoint 6 · focused verification
Sixteen focused Flutter tests passed after correcting lifecycle simulation and dialog loading. Isolated Android booking and queue workflow passed on emulator-5554, development install unchanged. Additional PostgreSQL races for duplicate check-in, two appointment starts, membership suspension and archival passed. Rollback test received a valid scheduled redirect, switched to a dedicated synthetic arrival fixture. Next confirm rollback and run the full gate on final code. All work on main unstaged.

### v0.10.0 checkpoint 7 · regression ongoing
Dedicated fixture fixed the forced walk-in event rollback and retry case. Focused verification passed. Initial release run stopped on the v0.9 route allowlist, now extended with seven explicit paths. Four API tests passed. Rerun passed 32 backend and 79 Flutter tests, format, static checks, OpenAPI, Docker, isolated PostgreSQL, Firebase and probes. Await full Android phases and cleanup, then normal development app verification. API PID 57944 on port 8080 returned ok, ready and anonymous dashboard 401. Release-only changes on main, no staging. Recheck Git, secret scan and documentation before committing.

### v0.10.0 checkpoint 8 · resumed 2026-12-30
Main 513b2b1, 26 modified and nine untracked release paths, nothing staged. Prior backend, Flutter, infrastructure and migration work present. Case B confirmed read-only on both inventory targets at 06:28:30–31 UTC. Migration finished 06:11:20.170 UTC, ten checksums exact, status and drift checks exit 0, three enabled history guards, zero bookings, arrivals or corresponding events as at deployment. No repeat migration. Prior digest comparison recorded above. Current management retention inaccessible locally, owner confirmation requested. Development API no longer listening. Interrupted runner left synthetic Auth/API PIDs 58366/58450, PostgreSQL 17 container 1ababa0f2d44 and automated package on emulator-5554. Next complete device coverage for unassignment and refresh, clean only these runner artifacts, rerun full gate and verify development startup before release review.

### v0.10.0 checkpoint 9 · device coverage and recovery policy
Owner reconfirmed inventory configuration on 2026-12-30. Live recovery availability not independently verified. No recovery-dependent operation pending. Updated AGENTS.md and docs/INFRASTRUCTURE.md to reuse configuration during routine work. Cleaned the interrupted runner’s verified test stack and isolated APK. Added actual API date-move checks and Android loading, invalid date response, retry, periodic refresh, unassignment and reassignment assertions. Full unattended suite started on emulator-5554. Next inspect results, verify normal development runtime and review diff. Main remains unstaged.

### v0.10.0 checkpoint 10 · gate in progress
At 06:32:10 UTC, read-only runtime inspection found 24 legacy tables, 29 validated appointment constraints including interval, estimate and scoped references, zero invalid reservation/arrival/event indexes, zero receipts and voids. Development API PID 60919 on http://127.0.0.1:8080 returned 200 ok, 200 ready and 401 for anonymous daily access. Backend 32, Flutter 79, formatting, lint, types, build, schema, OpenAPI, Docker, isolated migrations and authorization checks passed so far. Android probes and authentication reached emulator-5554. Aligned provisional permissions table with approved staff scope. Await remaining Android and transaction checks, app startup and secret scan before staging.

### v0.10.0 checkpoint 11 · isolated data and device phases
Android authentication, switch, patient, access, services and schedule passed. PostgreSQL authenticated races, midnight, carry-over, today-to-tomorrow move, assignment replay, duplicate check-in, simultaneous and cross-source starts, scoped revocation, immutable events, forced rollback and populated v0.8/v0.9 upgrade passed. Reviewed 35 changed files for secret patterns. Only match is the runner's generated disposable localhost URL. Await Android booking and cleanup, normal app verification and final Git review.

- [x] v0.10-T1 · A · 1.5h — Query the clinic day interval
- [x] v0.10-T2 · A · 2h — Render role-scoped daily lists
- [x] v0.10-T3 · A · 1.5h — Refresh after booking changes

### v0.10.0 checkpoint 12 · verified 2026-12-30
Final ./scripts/test-all.sh exited 0. Backend 32 and Flutter 79 passed plus format, lint, types, analysis, Prisma, OpenAPI, builds, Docker, isolated Firebase authentication, PostgreSQL and Android integration, runtime logs and cleanup. No skipped release checks.

- T1 passed local midnight, carry-over, elapsed waits, summary, working hours, queue ordering and authorization. Real concurrent transactions verified cross-source guards, booking reservations, replay, immutable history and audit rollback.
- T2 passed synthetic receptionist and assigned Doctor workflows on emulator-5554, date navigation, filters, mixed waiting queue, assignment, reassignment, unassignment, active conflict and both visit completions. Assistant, personal access, other clinic and revoked membership denials covered by API tests. Widget checks covered small screens and stale responses.
- T3 passed today's move to tomorrow, return refresh, retained data on a delayed invalid-date HTTP response, retry and actual foreground polling after an independent registration on Android. Widget tests covered backoff, suspended polling and logout.
- Development installation preserved by the gate. Normal debug startup then passed on emulator-5554 in Asia/Ho_Chi_Minh with Vietnamese connected state, two 200 probes, clean app logs and no backend credentials or isolated settings detected in the APK scan. API PID 60919 remains on port 8080. No manual Google interaction or provider changes.
- Migration already complete, no persistent writes this session. Live recovery availability not independently verified and no operation required it. No unresolved release blockers. Only v0.10.0 changes on main at final review. Next commit locally and stop. No deployment or push.

## [v0.11 Treatment Records](docs/releases/v0.11.md)

- [x] v0.11-T1 · A · 5h — Create encounters and record the responsible doctor
- [x] v0.11-T2 · B · 5h — Capture clinical fields, snapshots and versioned events
- [x] v0.11-T3 · C · 5h — Implement Doctor confirmation
- [x] v0.11-T5 · D · 2h — Test independent clinical authority and correction limits
- [x] v0.11-T4 · D · 3h — Provide responsible doctor reads and deny clinical publication

### v0.11.0 implementation checkpoint 1–2
2026-12-30 clean main 8c1d70a, v0.10 checkpoint 12 passed. Updated release specification before implementation. Existing emulator-5554 and port 8080 PID 60919. Both Neon connections report inventory branch and database with ten migrations. No management CLI, API key or MCP available. Recovery not independently verified. No write authorized. Next implement and rehearse 20261230110000_clinical_records.

Checkpoint 3 – Prisma schema and additive SQL generated and reviewed. Composite source FKs, exclusive unique sources, normalized children, immutable parent identity and child locking triggers. A single immutable author is creator, editor and signer. Next isolated replay.

Checkpoint 4 – Clean replay through clinical_records passed inside network-isolated postgres:17-alpine, container removed. Both Neon connections confirmed inventory project, branch and database, ten applied checksums match. Populated upgrade pending in suite. Next backend and lifecycle tests.

Checkpoint 5 – Nest clinical module, DTO validation, OpenAPI and both completion guards implemented. Build, lint and TypeScript passed during development. Added isolated HTTP races, SQL guard checks and populated upgrade to runner. Checkpoints 6–7 pending live recovery evidence and separate authorization. No persistent writes. Firebase package matched and settings ignored. Next Android UI and focused tests.

Checkpoint 8–9 – GoRouter doctor route, Riverpod repository, daily actions and clinical form, chart and signed additions implemented. Fixed initial inherited focus access. Five clinical Flutter tests passed. Three clinical Node and four API contract tests passed (loopback required outside sandbox). Added Android scenarios and snapshot and rollback cases. Next run full stack and verify development preflight. Main unstaged, no migration approval.

Checkpoint 6 preflight – Owner transcribed the Neon Backup & Restore page on 2026-12-30 for pi-dental-clinic. Single default and source branch named production is designated development. Six-hour rolling History and restore to any point in that window available. Displayed 13:55 Asia/Saigon = 06:55 UTC, not a verified latest boundary. No exact interval endpoints shown. No snapshots or schedule. See docs/INFRASTRUCTURE.md. Management access remains unavailable for independent verification. Both database targets matched inventory and preclinical schema diff showed no drift. SQL SHA-256 2be374c8a96a3bea909aea16de965be64951ec0b65f7b32c93cb412f2e75ac7a. No persistent write. Existing port 8080 listener exited. Started API PID 65228, 200 ok/ready, 401 anonymous. Suite passed 35 Node and 84 Flutter tests and reached Android. Next capture integrity baseline and populated rehearsal.

Checkpoint 6 awaiting approval – Both targets at database UTC 2026-12-30T07:00:00.238Z matched ten checksums. Ordered counts and digests of all 25 non-Prisma tables agreed, combined SHA-256 aaf3dc2e38f5b5b75e69edd8382d6a97157a5e419419f355773a682d8edfec7d. One account and identity, remaining tables empty. No invalid indexes or constraints, 29 appointment constraints, three enabled user triggers. Additional isolated populated PostgreSQL 17 rehearsal preserved synthetic visit and rejected absent source, wrong patient and duplicate. Zero invalid indexes. Requested explicit authorization for exact migration and inventory target. Owner's recent rolling-window evidence supports a fresh UTC point without asserting exact interval boundaries. Revalidate immediately before application.

Checkpoint 6 approved – Owner explicitly authorized only 20261230110000_clinical_records SHA-256 2be374c8a96a3bea909aea16de965be64951ec0b65f7b32c93cb412f2e75ac7a on gentle-band-38891252 / br-quiet-recipe-br6bc6e1 (production label, development use) / neondb. Stop on discrepancy. If interrupted inspect live state before any retry.

Checkpoint 7 verified – Applied only the approved SQL once. Do not reapply. No drift against v0.10 before migration. Both targets and environment, exact SHA, only pending file, ten checksums, digest and prior invariants revalidated. Migration connection UTC recovery point 2026-12-30T07:02:16.201Z, runtime 07:02:16.210Z, based on recent owner-confirmed rolling history and database clock. No independent management interval or exact endpoints asserted. Immediately at 07:02:19.846–848Z both targets confirmed 11 checksums, all 25 legacy counts and digests identical to checkpoint 6, six new tables empty, 29 appointment constraints unchanged, zero invalid indexes and unvalidated constraints. Nine enabled triggers including six clinical protections. Read-only verification matched both clinical function bodies and event masks to reviewed SQL, six checks and ten foreign keys. Prisma status current and schema diff clean. Behavioral write tests restricted to disposable PostgreSQL. No reset, restore, settings changes or snapshots.

Additional verification – Neon migration finished 2026-12-30T07:02:19.402Z. Read-only development checks showed zero duplicate active patients or doctors, zero encounters/events, readiness 200. Separate ephemeral PostgreSQL 17 service tests passed assigned-before-start rejection, concurrent opens, suspended/revoked membership, revoked doctor assignment, repeated nested saves, signed nested delete and direct diagnosis insert rejection, forced clinical audit rollback. Disposed that container. Automated Android probes, auth, switching, patients, access and catalog passed. No staged changes.

Checkpoint 9 suite evidence – Android schedule passed. Both clinical sources passed authenticated HTTP authorization, duplicate opening, save/sign/addendum races, draft completion guards, original preservation, transactional rollback, immutable child and event SQL attempts. Sequential patient history and renewed allergy confirmation passed. Appointment and queue races, reservation and populated upgrades passed including 14 legacy bookings. Await isolated Android booking phase, cleanup and normal development install.

Checkpoint 10 initial run failed – Isolated Android booking reached clinical examination but did not observe first save feedback at booking_test.dart line 444. Suite exited 1 and cleaned up. Reproduce with targeted synthetic Android flow, then rerun full unattended verification. No commit.

Checkpoint 10 focused recovery – The scheduled patient had an earlier signed KNOWN allergy. Selecting UNKNOWN without removing that substance correctly prevented saving. The device test now verifies carry-forward, requires renewed confirmation, and tests UNKNOWN separately on the walk-in. Two synthetic focused Android runs in a private runner copy passed save, reopen and sign with empty and prefilled histories. Development install unchanged. Expanded booking timeout to 480 seconds for both workflows, added denial/role checks and invalid input cases. Eighteen dashboard and role Flutter tests passed. Next rerun entire gate.

Checkpoint 10–11 verified – Final ./scripts/test-all.sh exited 0 with 35 backend and 86 Flutter tests. Format, TypeScript, lint, schema validation, generated OpenAPI, Docker, Flutter analysis and Android debug APK passed. Synthetic Auth Emulator and PostgreSQL 17 passed auth, RBAC, two-clinic boundaries, patients, family grants, services, scheduling, reservations, appointment and walk-in lifecycle, queue and history regression. Both clinical HTTP paths passed validation, denial, source uniqueness, signing and update races, addendum race, direct signed SQL and nested protections, actor checks and rollback. Upgrade preserved existing visits and created no encounters.

Android emulator-5554 passed startup, auth and switching, patient and grant workflows, catalog, schedule and final PI_BOOKING_OK. Receptionist checked in and assigned patients. Doctor opened both sources from queue, entered history, reconfirmed known or selected unknown allergy status, recorded complaint, tooth 18 finding and diagnosis, saved, reopened, signed and completed. Post-completion addition preserved original signed data. Receptionist and other doctor denied by API. App-scoped and API runtime log checks passed. Test package and services cleaned up. Next normal development launch and Git review.

Checkpoint 11 development verification – Normal debug Flutter launch succeeded on emulator-5554 in Asia/Ho_Chi_Minh with the documented development config. Vietnamese connected state, API 200 probes and app-scoped logs verified. Debug artifact scan found no backend credentials or isolated settings. Local API http://127.0.0.1:8080 PID 65228 and app PID 15020 left running. T1–T5 passed. No real Google chooser test required, no provider changes.

### Checkpoint 12 · local release

Local clinical release commit `ac5a9a5`. Reviewed 42 release paths on main and scanned for sensitive material. No unrelated changes, deployment, push or future release work. Stop at v0.11.0.

### Usage-aware checkpointing · v0.11.0

2026-12-30 maintenance follow-up on main, starting clean at ac5a9a5. No release restart. Rechecked both inventory targets read-only, 11 applied migrations and matching clinical checksum. No database changes or new approval required. Current recovery not independently verified. See [session handoff](docs/SESSION_HANDOFF.md) for runtime and next action.

Implemented the standard-library checker, fixture tests and [session policy](AGENTS.md#session-start-and-usage-checkpoints). All 15 fixture tests passed, including the recorded 39.66137770897833% context calculation. Live metadata at 07:34:21.966 UTC was 38.232392 seconds old when checked. Five-hour remaining 39%, weekly 91%, context and effective 35.800696594427244%, NORMAL. Resets were 2026-12-30 11:27:37 UTC and 2027-01-06 06:27:37 UTC. These are historical samples. Rerun the checker for current values.

Final follow-up verification passed Python compilation, the fixture suite and CLI fallback checks for absent and invalid thread identifiers. The existing green application gate remains valid because this follow-up touched only workflow documentation and separate Python tooling. No application, test runner, schema or migration changes. No outstanding implementation tasks.

## [v0.12 Treatment Procedures](docs/releases/v0.12.md)

- [x] v0.12-T1 · A · 5h — Save each procedure and its associations atomically
- [x] v0.12-T2 · B · 2.5h — Capture service identity and immutable clinical events
- [x] v0.12-T3 · B · 2.5h — Integrate procedure list and confirmation

Preflight 2026-12-30 – Clean main a794c13, v0.11 verified. Both inventory targets matched 11 applied migrations. No management access, fresh owner evidence requested. Updated scope and drafted Prisma schema. Emulator-5554 and port 8080 active. No approval or writes. Next review and rehearse SQL protections.

Migration preflight – Reviewed additive 20261230120000_dental_procedures SHA-256 ae6ec9ffafb366d8d1672b6be96df928956c0f6040246d5db9725910d06d8b6a. PostgreSQL 17 clean replay and populated signed encounter preservation and edit denial passed. No development drift. At 07:40:21 UTC both inventory connections matched 11 checksums, 31 legacy table digest a9964c6c9ca2c268abf079cdcb6949cc33907191dc600f6d505bd17d7b462ab6, nine triggers, 29 booking constraints, zero invalid indexes or constraints. Owner rechecked restore availability at approximately 07:39 UTC for the rolling six hours. Displayed point only, see infrastructure for limitations. SQL not yet applied. Next obtain exact approval, recheck preconditions and verify immediately after applying.

v0.12 preflight passed. Owner confirmed rolling six-hour restore availability at approximately 07:39 UTC. Authorization pending. Next revalidate targets and integrity after approval for 20261230120000_dental_procedures, then finish API and Android.

Owner explicitly approved only 20261230120000_dental_procedures SHA-256 ae6ec9ffafb366d8d1672b6be96df928956c0f6040246d5db9725910d06d8b6a on gentle-band-38891252 / br-quiet-recipe-br6bc6e1 (production label, development) / neondb. DTO work started. Next inspect actual status if interrupted, revalidate before applying, immediately verify.

Approved 20261230120000_dental_procedures applied and verified. Never reapply. Usage NORMAL 25.39% before and after. Both targets, sole pending file, approved SHA, rolling evidence, 11 checksums, clean schema and digest revalidated. UTC recovery point 2026-12-30T07:42:08.295Z. Finished 07:42:11.358Z. Both connections at 07:42:11.974–976Z matched all 12 checksums and unchanged 31-table digest. Four new tables empty, 11 checks, seven FKs, four PKs, zero invalid constraints/indexes or unresolved signed procedures. Verified resolution, lifecycle, link and snapshot trigger bodies and wiring, prior clinical protections, 14 triggers and 29 booking constraints. Prisma status current, no drift. Behavioral races reserved for isolated tests. Next finish procedure service, Android UI and tests.

Approved 20261230120000_dental_procedures applied and verified. Never reapply. Backend procedure mutation, event history and nested view implemented with encounter version guard. OpenAPI generated and build passed. Next add Flutter editor, API races and device tests.

Approved 20261230120000_dental_procedures applied and verified. Never reapply. Backend lint passed. Added Flutter procedure list and editor, catalog provider and addendum link. Next fix analysis findings and add tests.

Approved 20261230120000_dental_procedures applied and verified. Never reapply. CHECKPOINT_FREQUENT. Lifecycle matrix test passed. Added authenticated procedure fixture to appointment runner. Next verify isolated backend, integrate device scenario and fix three Dart lint items.

Approved 20261230120000_dental_procedures applied and verified. Never reapply. Android booking test expanded for service, tooth, diagnosis, completion, cancellation and signing. Next run focused Flutter tests, then complete gate.

Approved 20261230120000_dental_procedures applied and verified. Never reapply. Isolated first create failed P2022 due to guard_procedure referencing unmapped snapshot names. Corrective migration 20261230120100_procedure_snapshot_guard drafted, isolated create now passes. Next verify correction, obtain separate approval, apply and verify before release.

Initial migration applied. Correction 20261230120100_procedure_snapshot_guard SHA-256 97844a1ef6ac733a3e02bc1490f6a4ae3c111a37a5ef816bed5723e10d3663e3 pending separate approval. Clean and populated rehearsal passed. Isolated real API and PostgreSQL procedure lifecycle, associations, catalog snapshots, races, signing and security tests passed. Both development targets 12 matching checksums, unchanged digest and clean schema. Next verify correction approval and usage, run targeted Flutter tests.

Owner approved only 20261230120100_procedure_snapshot_guard SHA-256 97844a1ef6ac733a3e02bc1490f6a4ae3c111a37a5ef816bed5723e10d3663e3 for gentle-band-38891252 / br-quiet-recipe-br6bc6e1 (production label, development) / neondb. Original applied, do not repeat. Flutter analysis passed. Next revalidate usage and correction, verify immediately.

Both approved migrations applied. Do not reapply. The original guard used service_name and service_code instead of their snapshot column names. Exact byte comparison confirmed 20261230120100_procedure_snapshot_guard only replaces guard_procedure with corrected identifiers. Usage 11% pre/post. Inventory targets, rolling evidence, 12 checksums and unchanged data revalidated at 07:48:44.666 UTC. Finished 07:48:46.818 UTC. Both connections at 07:48:47 UTC confirmed 13 matching checksums, original preserved, current status, no drift, 31 prior digests unchanged and four procedure tables empty. Corrected function matched tested SQL. All 14 triggers and prior guards verified, 29 appointment constraints, 11 procedure checks and seven FKs, no invalid indexes or constraints. Reused identical isolated authenticated create, snapshot, immutability and signing race passes. Widget retry failed because setState(load) returned a Future. Next fix retry callback and rerun test/procedures_test.dart first.

Both approved migrations applied. Do not reapply. The original guard used service_name and service_code instead of their snapshot column names. Corrective migration verified, 13 matching checksums. Fixed catalog retry callback. Two focused procedure Flutter tests now pass. Added corrective SQL to populated rehearsal runner. HANDOFF_PREPARATION. Next record documentation and remaining gates without starting a large run.

Both approved migrations applied. Do not reapply. The original guard used service_name and service_code instead of their snapshot column names. Separately approved 20261230120100_procedure_snapshot_guard fixed the function. Both inventory targets verified at 13 migrations. No further database writes needed. Docs and version metadata updated. Main a794c13, release paths modified/untracked, nothing staged. Last observed emulator-5554 online and v0.11 API PID 65228 on port 8080. No v0.12 device result or commit. HANDOFF_PREPARATION at 9% five-hour remaining. Next when usage permits, verify Firebase applicationId and ignored config, run python3 -B scripts/test_check_codex_usage.py and ./scripts/test-all.sh on final code. Check PI_BOOKING_OK including service search, linked tooth, diagnosis, completion, cancellation, signing guard and signed review. Fix any failures, retest affected cases then obtain full green gate. Rebuild current backend locally and replace only verified task-owned old process, check health and ready, run normal debug on emulator-5554 with development config, verify Vietnamese connected state and logs. Finish T1–T3 evidence, changelog and roadmap, review diff, secrets and staging, commit locally only after PASS.

Resume on main a794c13, release edits unstaged. Both development connections matched inventory and all 13 completed checksums including both approved migrations and recorded finish times. No writes. Recovery not independently verified. Firebase package matched ignored config. Emulator-5554 online, port 8080 initially free. Usage NORMAL after initial fallback. Checker 15 passed, full suite running with 36 backend tests passed. Local API rebuild started. Next Check health, finish suite including Android booking, verify normal debug app and review release diff before local commit.

Main a794c13, v0.12 edits unstaged. Development API rebuilt and running as PID 76296 on 8080, health 200 ok and readiness 200 ready. Emulator-5554 booted. Docker build, isolated replay, Auth Emulator, RBAC, clinic isolation, scheduling races and rollback checks passed. Next Continue active suite through Flutter, procedure races and Android, then verify normal debug connectivity and finish release review.

Main a794c13, release changes unstaged. Local API PID 76296 healthy on 8080. Flutter formatting, analysis and 88 tests passed. Isolated emulator-5554 reached both API probes and authenticated. Next Finish active Android suite, check PI_BOOKING_OK, logs and cleanup, then launch development debug and complete release review.

Main a794c13, v0.12 edits unstaged. Development API PID 76296 on 8080. Emulator-5554 passed auth, switching, patients, family, catalog and scheduling. Isolated procedure authorization, duplicate requests, links, snapshots, immutable events, signing races, walk-in and appointment protections, rollback and populated upgrades passed. Next Check active booking device phase, logs and cleanup. Verify normal development debug app before release review and local commit.

First gate exited 1 at Android booking line 475. Search field and service row matched the same text. Scoped the finder to ListTile and verified the identical search in the focused widget regression, 2 passed. Main a794c13, unstaged edits. API PID 76296 on 8080, emulator-5554 online. Next Run the mandatory full suite on corrected tests, then verify development Android, finalize evidence and review before commit.

Corrected full rerun in progress on main a794c13, release edits unstaged. Backend 36, Docker, isolated security and rollback, Flutter 88, Android probes, authentication, switching, patients and family passed. Development API PID 76296 on 8080, emulator-5554 active. Next Monitor remaining Android and procedure gates, verify normal debug connectivity and review release changes before commit.

Final ./scripts/test-all.sh exited 0. Android catalog, schedule and PI_BOOKING_OK passed including service search, linked tooth, surface and diagnosis, signing denial, start, completion, cancellation and signed review. Procedure races, protections and populated upgrade passed. Runtime logs clean, test stack removed, development install unchanged. API PID 76296 on 8080, emulator-5554 online, main a794c13 release edits unstaged. Next Run normal debug with development config, check Vietnamese connectivity and logs then finalize release documentation and commit.

**Release verification · 2026-12-30.** T1–T3 passed. The final unattended run passed 36 backend and 88 Flutter tests, formatting, lint, analysis, schema and OpenAPI checks, Docker and Android builds, isolated security, concurrency, upgrade and device checks above. All 15 checker tests passed. Normal debug PID 21702 on emulator-5554 showed “Đã kết nối máy chủ và cơ sở dữ liệu.” Both app requests returned 200 with no app-scoped Flutter or fatal errors. Development API PID 76296 remains on 8080. Both approved migrations verified without writes. Current recovery not independently verified. See [inventory](docs/INFRASTRUCTURE.md). Only v0.12 changes selected for local commit. Stop after local release.

## [v0.13 Treatment Plans](docs/releases/v0.13.md)

- [x] v0.13-T1 · A · 5h — Create and list separate plans
- [x] v0.13-T2 · B · 2.5h — Track planned dates and item transitions
- [x] v0.13-T3 · B · 2.5h — Link actual care to planned work

### v0.13.0 preflight · 2026-12-30

Clean main c119c50 confirmed v0.12 complete. Both read-only connections matched [inventory](docs/INFRASTRUCTURE.md) and all 13 successful checksums including the snapshot guard. No management access found, recovery not independently verified. No new migration or approval. Emulator-5554 online, port 8080 listener not detected. Usage initially fallback then NORMAL. Only checkpoint edits unstaged. D-06 ownership requested because an own encounter does not grant longitudinal authority. Next test independent execution rules. All release gates pending.

D-06 owner-only policy approved by owner on 2026-12-30. Next implement scoped persistence.

Prisma format, additive schema diff and generation passed. Candidate 20261230130000_treatment_plans local only. No approval. Next add database guards and API. All release gates pending.

Candidate SQL now includes ownership, revision, allocation and append-only guards. Unstaged, no database writes. Next implement API and rehearse isolated migration.

Plan controller, scoped transactions and lifecycle compile after fixing include typing. Focused ESLint clean. Next verify isolated PostgreSQL and implement Android. Candidate remains local.

Backend build and OpenAPI generation succeeded. Four focused plan tests passed. Version metadata updated. Next exercise populated PostgreSQL with synthetic identities and build Android workflows. No persistent changes.

Isolated run exited 0. Clean replay, Prisma status and zero drift, repeated deploy, populated upgrade, synthetic role, clinical, procedure and plan allocation, revision, decision and race checks passed. Stack removed. Next Android workflows, extended security tests and release gates. Neon unchanged.

Vietnamese phase and item editor added. Focused analysis found two brace style notices to fix. Android Google Services file matches vn.pidental.pi_dental_clinic. Next connect list, detail, decisions and execution. No new runtime or persistent migration.

Connected plans from the authorized clinical screen, including pending versus active history, decisions, allocation and progress. Clinical Dart analysis clean after brace fixes. Next add Flutter tests and Android runtime scenario. Emulator last online, disposable stack removed, no persistent writes.

Second isolated run stopped at the synthetic role revocation fixture because revoked_by and revoked_at were missing. Corrected the fixture. Next rerun the focused database and isolated Android booking flow with plan checks. Stack cleaned. No Neon writes.

Updated migration a3b8f3f48f239be699b067ca2845be9456cc266b576fa2a3a7a2bde133f7a9bc passed isolated replay, drift, populated upgrade, ownership, suspension, revocation and cross-visit checks. Flutter focused 3 passed. Isolated Android in progress. Next verify Neon read-only baseline before seeking recovery evidence and approval.

Neon read-only 2026-12-30 08:38:47 UTC both endpoints matched inventory, 13 checksums, no Prisma drift. 35 existing tables, 2 rows, aggregate SHA256 13e510413ad88146297ececb2d73cd00e98060be2cddedb680127d864429d049 and 14 enabled triggers digest 66c710702a43118e49dac67f44dd4ad6f4ed5fe97acc1dfb7866a7b493186d6b. Requested fresh recovery and approval for exact candidate. Next check isolated device run. No persistent writes.

Owner approved only 20261230130000_treatment_plans SHA256 a3b8f3f48f239be699b067ca2845be9456cc266b576fa2a3a7a2bde133f7a9bc for gentle-band-38891252 / br-quiet-recipe-br6bc6e1 / neondb development. Console observation 08:39 UTC covers 08:38:47 UTC under six-hour window. No exact boundaries or restore test. Still at 13. Next revalidate and deploy only the approved migration then verify immediately. Android focused run active. Documentation and release edits unstaged.

Migration verified. NORMAL before migration with effective remaining 56.47987616099071%. At 08:41:01 UTC both targets and prior checksums, unchanged SQL, zero drift and 134-second baseline age confirmed. Only approved 20261230130000_treatment_plans finished 08:41:07.411 UTC, deploy and verification exit 0. Both endpoints matched all 14 checksums, prior digests unchanged, 10 empty new tables, all constraints validated, unique indexes, 13 new enabled triggers and eight exact function bodies. Status current and zero drift. Populated guard execution, owner checks, progress, signing and race evidence from isolated rehearsal of identical SQL. No synthetic Neon writes. Next finish Android and full gate.

Focused emulator-5554 PI_TREATMENT_PLANS_OK and PI_BOOKING_OK passed including deferral, allocation, replacement acceptance, completion, history and unauthorized access. Development install unchanged. Backend lint, compile and OpenAPI generation passed after adding withdrawal of pending replacements. Next verify extended signed-visit regressions then full unattended suite. No new migration.

Extended isolated HTTP and PostgreSQL tests passed including linking two signed visits across revisions, same-patient ownership, independent sibling statuses, pending withdrawal and concurrent completion versus cancellation. Next verify final Android handoff to procedure documentation, refusal and cancellation, then release suite. Neon current at 14.

Added editable consultation procedure prefill, device refusal and cancellation. Checker tests 15 passed. Corrected one Dart brace notice. Starting full unattended release gate on main c119c50, all release changes unstaged. Development API not yet started, emulator-5554 ready. Migration verified. Next monitor suite and verify normal debug runtime.

Full suite exited 1 at exact OpenAPI path inventory. Added all three plan paths without removing earlier assertions. Focused production contract regression passed. Development API PID 85808 on 8080 health 200 ok and readiness 200 ready. Emulator-5554 online. Next rerun scripts/test-all.sh on corrected tests and verify development debug connectivity.

Full rerun active. Backend 40, format, lint, build, schema, OpenAPI, Docker, isolated PostgreSQL setup, role and rollback checks passed. Updated testing, clinical decisions and database diagram. Emulator-5554, API PID 85808, test stack active. Next monitor Flutter and Android. Main c119c50 unstaged, migration verified.

Full rerun Flutter format and analysis clean, 91 tests passed. Android emulator-5554 ready. Development API PID 85808, isolated stack active. Next monitor isolated device phases and finish normal debug verification and Git review.

Android probes, automated authentication, account switching and patient workflows passed. Isolated test stack and emulator-5554 active, development PID 85808. Next monitor family, services, schedule and booking including plan checks. Main c119c50 unstaged. No new database work.

Android family and service catalog passed. Schedule active. API PID 85808 and emulator-5554 online, disposable stack active, release edits unstaged. Next finish schedule, signed plans, booking, runtime logs and normal debug connectivity.

Full rerun schedule, lifecycle, daily queue, clinical, procedure snapshot and signing checks passed. Owner, suspension, cross-patient access, concurrent revisions, allocation, signed visits and completion races passed. Rollback and populated upgrade passed. Next monitor PI_BOOKING_OK and final logs, verify normal debug state. API 85808, emulator-5554 and disposable stack active.

Full rerun observed PI_TREATMENT_PLANS_OK on emulator-5554, including prefilled procedure documentation, two completed items, revision history, refusal and cancellation. Await final booking and unauthorized checks, log scan and cleanup, then normal debug app. Development API PID 85808. Changes unstaged.

scripts/test-all.sh exited 0. Backend 40 and Flutter 91 passed, lint, formatting, analysis, build, Docker, schema, OpenAPI, all isolated database and Android checks including PI_BOOKING_OK, role denials, runtime logs and cleanup passed. Development install unchanged, API PID 85808, emulator-5554 online. Next verify normal debug app then Git review.

### v0.13.0 final verification · 2026-12-30

- T1 passed. Independent patient plans created during qualifying consultations, owner scope maintained across visits, forbidden roles and suspended or revoked grants denied. Both development connections verified through the approved migration above.
- T2 passed. Ordered phases, dated items, explicit patient decisions and execution transitions tested. A completed item, a cancelled sibling and a future planned sibling retained distinct statuses and a 1/2 actionable ratio.
- T3 passed. Two completed procedures from two signed visits fulfilled one logical item across revisions. Both signed records stayed unchanged. Incompatible and duplicate allocations failed. Concurrency and snapshot checks passed.
- Final unattended gate exited 0. 40 backend and 91 Flutter tests passed along with format, lint, analysis, schema, OpenAPI, Docker, Android build, isolated authorization, rollback, upgrade, races, signing and runtime log checks. All 15 usage checker tests passed.
- Emulator-5554 passed automatic authentication, account switching, patients, family, catalog, schedules and booking. PI_TREATMENT_PLANS_OK included two phases, service, tooth, surface and diagnosis selection, acceptance, deferral, two actual procedures, quantity confirmations, replacement activation, completion, decision history, refusal and cancellation. PI_BOOKING_OK included receptionist and other doctor denials. Test stack removed.
- Development API PID 85808 on 8080 returned 200 ok and 200 ready. Normal debug PID 27312 showed “Đã kết nối máy chủ và cơ sở dữ liệu.” Both app requests returned 200 with no app-scoped Flutter or fatal errors. Left running for manual review.
- Main c119c50 before local release commit. Only v0.13 changes selected. [Operational limits](docs/releases/v0.13.md#operational-limits) apply. Stop after commit. No push or deployment.

## [v0.14 Patient Treatment History](docs/releases/v0.14.md)

- [x] v0.14-T1 — Authorize patient history independently per encounter and owned plan
- [x] v0.14-T2 — Provide bounded overview, timeline, snapshots, source links, search, date, status, service and FDI filters
- [x] v0.14-T3 — Connect Vietnamese Doctor workflow, reset sensitive state and verify on Android

### Release evidence · 2026-12-31

- Started on clean main 506a676 after confirming all v0.13 gates. Both development connections matched [inventory](docs/INFRASTRUCTURE.md) and reported 14 successful migrations. Recovery not independently verified. No new migration, approval, database synchronization, restore or settings change. Prior checksums and migration files untouched.
- Approved release scope supersedes the earlier Assistant scenario. The original active Doctor membership and user must own each source. Independent synthetic records for another Doctor on the same patient did not change results. Tests exercised denied roles, foreign clinic, suspended and revoked memberships with an existing cursor, related records and clinical source digests before and after reads.
- [Query fixture and limits](docs/DATABASE.md#history-query--v0140) measured 15.189 ms execution across 3,800 candidates in PostgreSQL 17 with copied indexes. No clinical history table. See [reading rules](docs/releases/v0.14.md).
- Fixed the initial patient relation lookup. Targeted Node validation, contract, Flutter provider, widget and isolated API checks passed. A focused helper needed the SDK path. Android replay exposed inconsistent widget key types. The first full gate stopped at a tooth finding beyond page one. Explicit String keys and paging to the original finding passed focused replays. No test removed.
- Final scripts/test-all.sh exited 0. All 42 backend and 94 Flutter tests passed. Format, lint, static analysis, schema, OpenAPI, Docker and APK builds passed. Isolated PostgreSQL replay, populated upgrades, authorization, rollback, races, clinical immutability, plan continuity, snapshots, service archive, date boundaries and deterministic paging passed. All 15 usage checker tests passed.
- Emulator-5554 passed probes, automated authentication and switching, patients, family, services, schedules, appointment lifecycle, walk-ins, queue, signed visits, procedures and plan revisions. PI_HISTORY_OK and PI_BOOKING_OK covered the multi-visit overview, two timeline pages, combined date range, snapshots, signed read-only chart, diagnoses, completed/cancelled services, tooth 18 across pages, effective and superseded revisions, two decisions, reused 2/2 progress, other Doctor and Receptionist denial and no stale visible history. Runtime log checks passed. Disposable stack removed.
- Normal debug run exited 0 on emulator-5554, app PID 7873 showed “Đã kết nối máy chủ và cơ sở dữ liệu.” API PID 94658 on 8080 returned 200 ok and ready, both app requests 200, no app-scoped Flutter or fatal errors. Left running. No real sign-in change.
- Only v0.14 release files selected for local commit. Stop after commit. No push, tag or deployment.

## [v0.15 Billing](docs/releases/v0.15.md)

- [x] v0.15-T1 · A · 5h — Build server total and discount validation
- [x] v0.15-T2 · B · 5h — Issue and persist immutable lines
- [x] v0.15-T3 · C · 2h — Display itemized invoice and patient history
- [x] v0.15-T4 · C · 3h — Protect invoice retries and procedure billing limits

### v0.15 verification log

v0.15.0 incomplete on fd8a358 (v0.14.0 complete). Owner approved [D-07 BILL-01–20](BUSINESS_RULES.md#d-07--internal-invoices) and [D-03 billing](PERMISSIONS.md). Both [inventory](INFRASTRUCTURE.md) targets matched 14 finished checksums at 01:18 UTC. Management recovery not independently verified. No new migration, approval or application. Emulator-5554 connected, API listener unconfirmed. No services started. Unstaged documentation only. Usage fallback. Next implement T1 exact arithmetic, then schema, API, isolated rehearsals, migration gate, Flutter, Android and full verification.

T1 arithmetic implemented, four focused Node tests passed. Usage resumed NORMAL. Unstaged only. Next generate schema and guards. No migration applied.

Prisma generated for candidate 20261231090000_internal_invoices. SQL guards drafted, unreviewed and unapplied. Next implement scoped REST commands and isolated populated tests. No staging or runtime changes.

REST module compiled, focused lint and OpenAPI generation successful. Next run synthetic HTTP and populated upgrade checks. No persistent actions.

Isolated clean replay, zero drift, legacy populated upgrade and prior HTTP domain fixtures passed. First harness exited before new billing checks (test module still being written). Rerun with completed module. No persistent execution.

Initial populated billing API and guard checks passed including concurrent reservations and issue. Hardened candidate for event authority, same-transaction audit and sequence enforcement. Repeat rehearsal on final SQL before approval. No persistent writes.

2026-12-31 01:25:23 UTC baseline both inventory connections, 14 finished matching checksums, no v0.14 drift, 45 tables / 2 rows aggregate SHA-256 ea4c0fbdf4d5644bdcb0842b842650170f86f3276a3509c89f13c079b68aea3a, 27 trigger definitions and functions 740858d4f50fa384fc8ddc1eae6647313c0fd219a2ab28535285fa78db0c7383.

20261231090000_internal_invoices SHA-256 f55f33f4711e9dd5eb2d375bffb381fd4777a91444dce8fc67654f84a3600008 passed clean isolated PostgreSQL replay, zero drift, populated prior visit upgrade, HTTP regressions and scripts/billing_checks.py including audit, cancellation, concurrent issuance, reservation and numbering. Stack removed. Explicit approval and recovery coverage for 08:25:23 ICT requested together, pending. Recheck before applying. Next Flutter and Android tests. All changes unstaged.

Flutter home, patient route, list, item and financial actions implemented. Nine analyzer style findings corrected. Focused analysis clean. Next add tests and run isolated Android. Approval still pending. No staging or persistent writes.

2026-12-31 · Owner explicitly authorized only 20261231090000_internal_invoices SHA-256 f55f33f4711e9dd5eb2d375bffb381fd4777a91444dce8fc67654f84a3600008 on Neon Development gentle-band-38891252 / br-quiet-recipe-br6bc6e1 / neondb. Refreshed Console for pi-dental-clinic production (default and source) at approximately 08:27 ICT displayed 08:27 Asia/Saigon (01:27 UTC), Restore from history available for six hours covering 01:25:23 UTC. Minute precision, exact endpoints unverified, no restore tested. Recheck before execution.

01:28:54 UTC both targets, 14 checksums, 45 table and 27 trigger digests unchanged, no drift. Approved SQL matches only pending migration. Recovery baseline covered. Check actual status if interrupted.

Authorized 20261231090000_internal_invoices applied once 2026-12-31 01:29:13.304 UTC at 19% usage. Both inventory connections verified 15 checksums, Prisma current and zero drift, prior 45 tables and 27 clinical and other trigger digests unchanged, four empty billing tables, 63 validated constraints, seven enabled triggers, six matching function bodies, unique reservation, replacement and clinic number indexes. Populated lifecycle, immutability and concurrency tested on identical isolated SQL only. No restore, setting change or corrective migration. Never reapply.

v0.15.0+17 Android and 0.15.0 API metadata and OpenAPI generated. Six focused Flutter tests passed, changed files analyze clean. Synthetic device scenario added to booking_test.dart. Firebase application ID verified. Next full suite including device marker. No commit. Migration verified.

Usage checker 15/15 passed. First unattended run failed exact OpenAPI path assertion. Added four invoice paths to expected contract. Focused production health/OpenAPI case passed. Rerun scripts/test-all.sh. No staged changes.

API, database and changelog updated. Second full run backend lint, format, schema, build, OpenAPI and 46 tests passed. Await Android and full result.

Docker build, isolated backend fixtures, Flutter format, analysis and 100 tests passed. Emulator-5554 ready. Development API started PID 7440 port 8080, 200 ok and ready. Prior debug app PID 7873. Wait for runner cleanup before updating normal debug app.

Actual Android isolated probes, authentication, identity switching and patient checks passed. Billing marker and final cleanup pending.

Android access, catalog and schedule passed. Legacy populated upgrade and all isolated HTTP regressions including billing authorization, calculation, audit, procedure and issue races passed. Booking device workflow active. Check PI_HISTORY_OK and PI_BILLING_OK, then final exit.

HANDOFF_PREPARATION at 9% five-hour remaining. Full run 2 exited 1. Backend lint/build/format/OpenAPI/schema, 46 Node tests, Docker build, isolated migrations, regressions and billing HTTP races, Flutter format/analysis and 100 tests passed. Checker 15/15. Android emulator-5554 passed probes, authentication, switching, patient, access, catalog, schedule and PI_HISTORY_OK. During billing after quantity edit booking_test.dart:848 read items from a summary. Fixed latest() near line 826 to GET detail by id. Reformat and targeted analysis passed. Device fix unverified. No PI_BILLING_OK, PI_BOOKING_OK or final log pass. Disposable stack and automated package removed. Normal package remains installed. Development API PID 7440 on port 8080 returned 200 ok/ready.

Next after usage permits large runs: check actual state, run scripts/test-all.sh from root for the corrected booking scenario (depends on preceding disposable fixtures). Require both device markers and clean exit. Check outstanding acceptance including broader price, discount, cancellation and replacement race coverage, D-06 reference authorization, sensitive state clearing and clinical privacy. Verify normal debug build on emulator-5554 with config/development.example.json after runner cleanup. Finalize docs, review diff, secrets and staging, check usage and commit locally only after green gates. No staging, no release commit, no push or deployment.

Resume 08:58 ICT. Both development targets matched 15 successful migration checksums. No migration reapplied. Recovery not independently verified. Prior API no longer listening. Emulator-5554 connected, Firebase package matched. Runner uses ordered single-device fixtures. Added isolated price, discount, cancellation, replacement, retry, link denial and repricing checks. Next run full suite, then normal debug verification. Changes unstaged.

Run 3 passed backend 46, Docker, disposable migrations, Flutter analysis, format and 100 tests. Development API restarted PID 11082 with HTTP 200 ok and ready. Continue isolated device suite on emulator-5554. No staging or persistent database changes.

Run 3 Android probes, authentication, account switching, patients and access passed. Await catalog, schedule, populated upgrade, expanded HTTP checks and booking markers. Development API PID 11082, same device and database state.

Run 3 exited 1 after passing Android through scheduling and populated upgrades. New fixture attempted Receptionist addition after Admin override. Corrected to assert 403 and use Admin for the addition. Rerun scripts/test-all.sh with dependent fixtures. No persistent change or staging.

Focused corrected HTTP billing fixture passed with isolated dependencies, including admin-only addition, concurrent edits, issue retry, immutable repricing, allocation, cancellation and replacement. Begin complete run 4 on emulator-5554. API PID 11082. Unstaged.

Run 4 passed backend 46, Docker, isolated migration and API checks, Flutter 100 and Android through access. Continue listening for catalog, schedule, HTTP billing, history, billing, booking and runtime log completion. No staging or development changes.

Run 4 Android catalog and scheduling, populated upgrade and isolated HTTP checks including expanded billing passed. Waiting for booking device workflow and runtime logs. No staging. Development migration remains applied once.

Run 4 scripts/test-all.sh exited 0. PI_HISTORY_OK, PI_BILLING_OK, PI_BOOKING_OK, unchanged development installation, runtime logs and stack removal passed. Next normal debug verification then review, stage and commit.

### Final v0.15.0 acceptance · 2026-12-31

- T1 passed. Exact 100000 + 200000 less 30000 returned 270000 VND. Excess discount rejected. Bounds and half-up calculations passed.
- T2 passed. Invalid procedure returned 400 with identical before and after digests for all four isolated billing tables. A two-line issued invoice remained identical after catalog repricing. No payment state or receipt created.
- T3 passed. Real Android Admin and Receptionist workflows verified itemization, discounts, locked issuance, reopening, cancellation, replacement, zero total and Doctor isolation.
- T4 passed. Concurrent identical issue requests returned the same invoice. Competing procedure reservations and stale edits were rejected. Release and rebilling passed.
- Full run 4 exited 0 with 46 backend and 100 Flutter tests, formatting, lint, analysis, OpenAPI, schema, builds, isolated upgrades, Android markers, log checks and cleanup. Reused 15 checker tests. Normal debug app PID 18366 on ARM64 emulator-5554 showed Vietnamese connected state, no app-scoped runtime exceptions. Development API PID 11082 returned HTTP 200 ok and ready. Left running for manual review.
- Both [inventory](docs/INFRASTRUCTURE.md) connections matched all 15 checksums. No persistent operation on resume. Release files only for local commit. Stop here, no push or deployment.

## v0.15.1 — Adaptive Parallel Android Test Infrastructure

- [x] Baseline 91551c9 clean. Both [inventory](docs/INFRASTRUCTURE.md) targets matched with 15 completed migrations. No persistent operation or new SQL. Recovery not independently verified. Development API was not listening on 8080. User PiDentalGoogle running on emulator-5554. macOS 15.8.1, M3 Pro, 11 CPUs, 18 GiB, Hypervisor.Framework. Initial memory indicator 38%, swap 11701 MiB.
- [x] Managed AVD provisioning, serial targeting, dependency barriers, package isolation, ownership across batches, resume, fail-closed coverage and [runner policy](docs/TESTING.md#adaptive-android). No application behavior or device assertions changed.
- [x] [Benchmark and failures](docs/releases/v0.15.1.md). Initial network probe timed out before tests, fixed input lifetime. Cold creation b9b8332 triggered paging fallback, both groups passed serially. Comparison correctly exited nonzero. After deferring launch and checking stable paging, matching 57640fd4 arms a943934 and a1f3653 passed both groups in 241.00 and 258.76 s. Execution 171.91 and 138.63 s. Prefer two, effective one. Benchmark finished before owner-directed lifecycle update.
- [x] Final VERIFY_ANDROID_LIFECYCLE=true ./scripts/test-all.sh exited 0 on 2026-12-31. Run ddd2f8b, fingerprint 23fa4392, 1048.38 s total. 15 usage, 22 orchestration, 46 backend and 100 Flutter checks green, formatting, analysis, lint, OpenAPI, schema, Docker and debug builds passed. Disposable upgrades, authorization, clinical and financial integrity checks green.
- [x] All seven Android groups passed on emulator-5554. Backend 6.44 s, auth restart and switch 44.72 s, patient 68.94 s, access 43.01 s, services 80.03 s, schedule 86.31 s, booking 453.63 s including history and billing. Zero failed, skipped or missing. Managed PiDental_API35_1 restarted on emulator-5556 for lifecycle check, reloaded ownership and verified both devices without reinstalling. User device and development installation preserved. Owned emulator stopped, ownership empty, disposable services, automated package, APKs and database removed. Both AVD definitions retained.
- [x] Local release only. Only release files selected. No push, deployment or v0.16 work.

## [v0.16 Payments and Outstanding Balances](docs/releases/v0.16.md)

- [x] v0.16-T1 · A · 2h — Record cash and bank receipts with safe retries
- [x] v0.16-T2 · A · 3h — Show receipt history and unapplied deposits
- [x] v0.16-T3 · B · 5h — Allocate credit transactionally
- [x] v0.16-T4 · C · 2h — Reconcile partial payments and balances
- [x] v0.16-T5 · C · 3h — Verify allocation retry behavior

## [v0.17 Daily Report](docs/releases/v0.17.md)

- [x] v0.17-T1 · A · 5h — Count appointments and clinical activity
- [x] v0.17-T2 · B · 2.5h — Reconcile service value, receipts and balances
- [x] v0.17-T3 · B · 2.5h — Present daily totals and verify permissions

## [v0.18 Share Zalo](docs/releases/v0.18.md)

- [ ] v0.18-T1 · A · 1.5h — Format Vietnamese report text
- [ ] v0.18-T2 · A · 2h — Add preview and Android share adapter
- [ ] v0.18-T3 · A · 1.5h — Check cancellation and missing target

## [v0.19 Notification](docs/releases/v0.19.md)

- [x] v0.19-T1 · A · 5h — Register test devices and configure offsets
- [x] v0.19-T2 · B · 5h — Schedule default and custom reminders
- [x] v0.19-T3 · C · 5h — Invalidate stale jobs and emit change events
- [x] v0.19-T4 · D · 2h — Dispatch current jobs through FCM
- [x] v0.19-T5 · D · 3h — Protect account changes and retry delivery

## [v0.20 Security and QA](docs/releases/v0.20.md)

- [ ] v0.20-T1 · A · 5h — Run two-clinic role and revocation matrix
- [ ] v0.20-T5 · B · 5h — Verify permission changes across existing sessions
- [ ] v0.20-T2 · C · 5h — Exercise rollback, concurrency and audit trails
- [ ] v0.20-T3 · D · 2h — Rehearse backup and restore in isolation
- [ ] v0.20-T4 · D · 3h — Run Android regression and artifact privacy checks

## [v1.0 Android Release](docs/releases/v1.0.md)

- [ ] v1.0-T1 · A · 5h — Prepare versioned Android candidate and build record
- [ ] v1.0-T2 · B · 2.5h — Smoke-test end-to-end synthetic clinic workflows
- [ ] v1.0-T3 · B · 2.5h — Review final artifact and handoff checklist

## v0.16.0 Payments and outstanding balances

Clean 8b79d61 after 91551c9. Both [inventory](docs/INFRASTRUCTURE.md) connections matched with 15 finished migrations. No current recovery proof. No migration authorized or applied. Docker available, user emulator-5554, no 8080 listener. Approved [decisions and design](docs/releases/v0.16.md) recorded. All implementation and release gates pending. Unstaged only.

Draft 20261231110000_payments and Prisma model. Clean network-disabled disposable PostgreSQL 17 replay exit 0, container removed. Populated execution, API, UI and release gates pending. Neon unchanged.

Backend build and OpenAPI generation completed. Disposable backend/verification/payments.mjs initially attempted issued cancellation before the new guard existed. Changed pre-upgrade fixture to cancelled draft. Rerun exit 0 with unchanged populated snapshots, settlement, compensation, replacement, authority, concurrency and immutability assertions. Container removed. Procedure-backed upgrade, REST coverage, UI and release gates still required. No persistent change.

Vietnamese staff panel integrated in the existing GoRouter billing workspace with Riverpod client and Android retry token storage. DTO/numbering tests 3 passed. API contract tests 4 passed with loopback access. Initial Flutter lint fixed. Double-tap after immediate network error reproduced for both roles and fixed by rejecting stale confirm callbacks. Focused Flutter run 3 passed. Ignored Google config matched application ID. Full adaptive run 0df0caf started with target two. 15 checker and 22 runner tests green. Await remaining gates. SQL SHA-256 d4df320c56c3029fa500dbdb0a0f58ba987ed58d4bc20e1a8a2b6205400a4d79. No Neon write, recovery unverified. No staged files.

Run 0df0caf passed backend lint, schema, build, contract, format and 49 tests, Docker build, isolated payment upgrade and races. Neon read-only 2026-12-31 03:29:43.973 UTC runtime and 03:29:46.221 UTC migration connection matched inventory, all 15 prior checksums and 49-table integrity digest fcb1fc72271fe4ee780573d9ec4c86ff702782a611fb7a6f3f22bb18f6ed60b8 with zero rows in all four invoice tables. Prisma diff to prior schema exit 0. No recovery verification or permission to apply.

0df0caf stopped at Flutter analysis for missing braces in test/payments_test.dart. Corrected and file analysis passed. Expanded direct invalid write, atomic rollback, role union, correction and cash validations green on disposable PostgreSQL. Fresh full target-two run 90d53a7 in progress. No stage, no approval, no database write to development.

90d53a7 fingerprint e1a37c51 passed 49 backend and 103 Flutter tests, analyzer, lint, format, schema, contract, Docker and standalone upgrade and races. Auth Emulator and synthetic fixtures ready. Android health passed. Device checks pending.

90d53a7 stopped during synthetic procedure upgrade clone before Android payment steps. Six device groups passed, including overlap on emulator-5554 (schedule 99.41 s) and emulator-5556 (services 95.51 s), target/effective two. Isolated REST financial checks passed. Reproduced pg_restore duplicate public schema and trigger dependency in a separate network-disabled PostgreSQL 17 instance. Fixed clone-only empty schema removal and trigger ordering. Focused restore and migration replay exit 0. Persistent target unchanged. No staging.

90d53a7 cleanup passed. Fresh adaptive gate 4eccab5 after clone fix, target two. 49 backend and 103 Flutter tests plus isolated financial races and Android health green. Await booking and populated procedure clone.

4eccab5 passed financial HTTP denials and zero status, populated procedure-backed upgrade, preserved invoice items and events, both scheduling and services, clinical and billing regressions. Ordered Android booking scenarios still running. SQL digest unchanged, usage NORMAL 26%. Await fresh Console evidence for baseline 2026-12-31 03:29:46.221 UTC and separate exact approval. No persistent change.

Owner authorized 20261231110000_payments only, SHA-256 d4df320c56c3029fa500dbdb0a0f58ba987ed58d4bc20e1a8a2b6205400a4d79, once on inventory development target. See [recovery evidence](docs/INFRASTRUCTURE.md). 03:49 UTC observation covers baseline. Rechecking all gates before execution, usage 24% NORMAL.
Immediate preflight 03:51:30–32 UTC matches both connections, 15 checksums and 49 digests, prior 34 guards a4439e8b4b3ca0d5033c8a2ccf0fbb04eeb649588641dd94f72d92c5b8089d37. Zero drift. Recovery observation remains fresh. Applying once now.

20261231110000_payments applied once 03:51:54.780 UTC at 23% after exact owner approval. Immediate both-connection verification 03:51:55–57 UTC exit 0, all 16 checksums, prior digest and guards unchanged. 26 validated constraints, four FKs, seven indexes, six matching function bodies and enabled insert/update/delete and cancellation guards. Empty ledger and billing tables. No live procedure invoice to exercise. Populated synthetic replay passed. Prisma status and drift exit 0. No other persistent operation. See [inventory](docs/INFRASTRUCTURE.md).

Full TARGET_EMULATORS=2 ./scripts/test-all.sh 4eccab5 fingerprint 717ef8be exit 0 in 970.60 s. 15 usage, 22 runner, 49 backend and 103 Flutter tests green. All seven actual Android groups passed, no skips or fallback. Emulator-5554 health 5.23 s, auth 43.63 s, patient 72.02 s, access 41.92 s, schedule 96.46 s and booking 516.87 s including PI_HISTORY_OK, PI_BILLING_OK and PI_PAYMENTS_OK. Emulator-5556 catalog 90.82 s started within 1 ms of schedule. Both requested and effective two. Runtime logs passed, development installations preserved at cleanup, stack removed. No runner-owned devices started in this run. Next release metadata and normal development runtime.
Version-only updates to API 0.16.0 and Flutter 0.16.0+19. Backend release metadata build, OpenAPI generation and test compile exit 0. Usage 20%, frequent checkpoints.
Final source fingerprint changed for package versions. Adaptive release verification e3e0a37 in progress. Normal API PID 38576 on 8080 returned HTTP 200 ok and ready. No staging. No further migration.
Versioned backend, Docker, financial verification and Flutter gates green. Device workflow in progress.
e3e0a37 six Android groups, clinical and billing checks, financial REST and procedure clone green.
Final versioned gate e3e0a37 exit 0. Android PI_HISTORY_OK, PI_BILLING_OK, PI_PAYMENTS_OK, PI_BOOKING_OK. All seven groups green, debug installations preserved, runtime logs green and stack removed.

Final e3e0a37 fingerprint c67487c4, 1014.04 s, target two and effective two. Catalog 88.14 s on emulator-5556 and schedule 95.40 s on emulator-5554 overlapped from 04:03:32 UTC. Booking 510 s. No failures, skips or fallback. Cleanup passed. Empty ownership registry and --finish-release completed. Both non-owned devices preserved. Debug emulator-5554 version 0.16.0 PID 7175 Vietnamese ready state, no app-scoped exceptions, normal API 38576 HTTP 200 ok and ready. No further migration. No staged files.

Supplemental T5 on disposable fixture with 800000 available and two concurrent identical 300000 allocations returned the same result, one persisted entry and 500000 remaining. Changed amount with reused key conflicted. Exit 0. Final review covers only v0.16.0. All release gates passed. No push, deployment or subsequent release work.
Reviewed staged release set of 36 paths and migration SHA-256. No unrelated changes or temporary artifacts.

## v0.17.0 Daily Report and release tracking

2026-12-31 · Started 04:24:55.433751 UTC at 344fda4. [Execution report](docs/releases/v0.17.0-execution-report.md). Usage initially unknown, then NORMAL. Both [inventory](docs/INFRASTRUCTURE.md) connections matched read-only. Recovery not independently verified. No migration approved or applied for this release. API 38576 listening and existing emulator-5554/5556 online. Tracker 4, usage 15 and runner 22 tests passed. D-06 and D-09 resolved. Working tree unstaged. Next verify T1 then T2/T3 and release gates.

T1 initial compile failed on contextual Prisma groupBy inference. Fixed and passed two focused cases. Recovered R01–R40 and [permissions](docs/PERMISSIONS.md#reporting-access). Gap review found original T1 lacked encounter eligibility, patient deduplication, range and personal scope. Add those, Admin-only finance, paginated doctor and service aggregates, audited endpoint and role-specific Android states. No new schema needed.

Expanded implementation · Four report tests passed including dates and large integer ledger values. Targeted build, OpenAPI generation and ESLint passed. Flutter analysis initially reported two brace issues, fixed and rechecked clean. Five role widget cases passed. Android Firebase package matches. Unattended gate 24c474bd started with target two, no development database writes. Active report, runner, tests and docs unstaged.

Release gate 24c474bd failed route inventory (52/53). Updated the route list, failing OpenAPI case passed alone. Additional focused report suite 5/5 including earlier invoice payment. Next preflight found a runner instrumentation indentation error, fixed and ran 22/22. Gate c6f2c975 started with tracker, checker and runner 41/41 and backend 54/54 including contract. No migration or staged changes. Existing API 38576 on 8080 belongs to previous session. Preserve it and validate the updated build separately.

Gate c6f2c975 passed isolated stack, integration and concurrency then failed Flutter analysis on missing braces in the new test fake. Fixed and checked the affected file. Gate 86acaa1d passed 41 infrastructure, 54 backend and 108 Flutter tests, format, lint, schema, OpenAPI, Docker build, isolated replay, financial concurrency, REST regressions and rollback. Android running. Development v0.17.0 built on 8081 PID 47094 to preserve 8080 PID 38576. Both health and ready HTTP 200, new OpenAPI route and version confirmed.

Supplemental checkpoint · [gap matrix](docs/releases/v0.17-compliance.md). Original gate still running against its private copy. Patient and family device flows passed. Schedule and services runtime starts observed on separate devices. Both existing AVDs visible, zero headless. At 04:46 UTC PID 38576 was no longer present and 8080 no longer responded. No command stopped or restarted it. Preserve port 8080 untouched. API 47094 remains on 8081. No migration.

Gate 86acaa1d · first Android attempt passed 7/7 in 926.152 s, requested/effective 2/2 on reused 5554 and 5556 (zero headless), build 121.613 s, checks 4.661 s, runtime overlap 96.352 s, no fallback. No interrupted tasks. Stack removed. Supplemental code changed during private-copy verification and invalidates that gate for final acceptance.

Supplemental work · Management, debt and filtered reports, trends, signed corrections, methods, metadata and actual device scenarios added. Focused analysis clear after null-aware fix, six Flutter cases passed. PostgreSQL B/C and concurrent snapshot passed. Historical fixture failed twice on enum namespace, corrected using source-derived fixture enums. A–G passed. Fixed Prisma author relation compile error and passed six backend cases, lint, build and contract generation. Isolated PostgreSQL repeat passed including separate attribution, pagination and two plans. Next full gate on updated copy. No persistent migration. Unstaged. Preserve port 8080. Development 8081 needs refreshed build after final gate.

Gate 9104bc47 · 41 infrastructure, 55 backend and 109 Flutter passed. Docker, isolated migrations and financial A–G checks, rollback and integration passed. Android attempt 2 active. Updated only our 8081 service after source changes, PID 53318. HTTP 200 ok and ready and management contract verified. No 8080 intervention. Working tree unstaged. Next verify report REST/device evidence and runner cleanup, development build, final review and commit.

9104bc47 Android attempt 2 · Auth, patient, access, catalog and schedule passed. Isolated REST report projections, audit, permissions, period limits, grouped filters and billing reconciliation passed. Serial booking workflow in progress. No change in ownership, staging or migration status.

Final gate 9104bc47 completed 05:13 UTC. 7/7 Android groups, PI_HISTORY_OK, PI_BILLING_OK, PI_PAYMENTS_OK, PI_REPORTS_OK and PI_BOOKING_OK. Android attempt 2 took 907.034 s on two reused devices, zero headless, 83.442 s runtime overlap, no fallback. Isolated services and automated APK removed. --finish-release returned 0. T1–T3 verified against [evidence matrix](docs/releases/v0.17-compliance.md). Updated debug APK on emulator-5554 PID 15010 shows Vietnamese connected state with public 8081 origin, API GET 200, no app-scoped exceptions. Both existing devices preserved. API 53318 running. No persistent migration, settings change, push or deployment. Local completion record in .release-tracking/v0.17.0-final.md after commit.

Post-release analysis · [Android parallelism](docs/releases/v0.17.0-execution-report.md#l-android-parallelism-review-after-release) appended to both execution snapshots. Reused closed journal and runner results only. Both waves reached two devices, 96.352 s and 83.442 s overlap. No code changes, tests, benchmarks, service changes or migrations. HEAD 96c14bd, unstaged report and checkpoint documentation only.

## v0.17.1 Android test isolation and parallel execution

Start 2026-12-31 06:15:17.512919 UTC, session 8b96b9ec, HEAD 96c14bd verified. Matched both [inventory](docs/INFRASTRUCTURE.md) targets read-only. Recovery not independently verified. No persistent migration needed or authorized. Existing API PID 53318 on 8081, no listener observed on 8080, emulator-5554 and emulator-5556 online and not owned. No runner resources started.

Documentation checkpoint · a15da08 preserved the v0.17.0 report pair including Section L and historical notes. Sensitive pattern scan and cached diff checks clean. Only final Markdown tracked in .release-tracking. Active pointer, lock and journals ignored. Both historical attempts confirmed from original closed intervals (wall / runtime union / overlap in seconds 926.152 / 765.035 / 96.352 and 907.034 / 759.035 / 83.442, 7/7 each, no fallback). No historical test repeated. Next persist two-stage release policy and inventory assertions before changing the runner.

Policy checkpoint · AGENTS.md, TESTING, ROADMAP, v0.17.1 plan, progress and handoff unstaged. No staged files. Stage A must include the execution report, Stage B the sanitized final Markdown only. Measure Stage B outside the closed journal if needed. New Android workflows require explicit dependency and ownership metadata. git diff --check passed. No v0.17.1 implementation, tests or benchmark yet. Next inventory each original assertion by source line at 96c14bd.

HANDOFF_PREPARATION at 9.833978328173375% context. Partial inventory only. Lines matching expect/expectLater in original integration tests: backend 2, auth_emulator 7, patient 15, access 8, services 9, schedule 13, booking 160. These are locators, not coverage proof. No attempts or runner-owned resources. Original baseline Section L and journal preserved. No migration. Resume with the same tracker. First complete source-to-scenario assertion inventory including wait helpers and markers. Then map exclusive resources, decompose booking while retaining a clinic end-to-end path, implement isolation and scheduler, test and benchmark before the two commits. No changes to production or v0.18.

Resume · Both development targets matched read-only after correcting the migration variable name. Recovery not independently verified. API 53318 ready, 8080 free, existing 5554 and 5556 online, no ownership changes. [Coverage map](docs/releases/v0.17.1-coverage.md) partitions all seven unchanged baseline sources with assertion, helper and marker locations. No migrations, tests, staging or commits. Next isolate the no-grant branch and retain the linked journey.

Extraction checkpoint · Baseline booking 1156–1164 now independently dispatched as no_grant. Shared report denial retained for owner. Both markers required on the new launch. Initially serial. Dart format passed after SDK cache access retry. Unstaged integration tests, scripts and docs. No device run or resource changes. Next verify the split and design isolated lanes.

Focused checks · Dart analysis clean for both entries. 22 runner tests passed plus new mocked marker regression (both positive cases and four missing-marker failures). No Android runtime evidence yet. Next reset automated sessions per group while preserving auth relaunch.

Session isolation · Automated package cleared after verified install once per group. Auth relaunch preserves state. Runner module 24/24 passed including reset failure and marker omission cases (mocked, no device claims). git diff --check clean. No staged changes, ownership changes, persistent migrations or Android attempts. Next isolate booking database, API, authentication and clock before expanding overlap. Performance, full gates and both commits remain open.

HANDOFF_PREPARATION · Five-hour remaining 10%, weekly 70%, context 78.38583591331269%. No new large work. Preserve all unstaged changes, no staged files. Resume from docs/SESSION_HANDOFF.md. The current stack still uses a single private clock file written at 06:00, advanced through appointment checks and left at noon. Keep booking serial until independent state is proven. No runner-owned devices or services, no migration, benchmark or release commits this session.

Resume at NORMAL · Existing journal resumed, both Neon SQL targets matched, management recovery not independently verified. Earlier 8081 API absent, 8080 free, both non-owned AVDs booted. Android configuration matches. No persistent migration. Added a second disposable auth_test instance restored from the post-rollback seed, loopback API 18081 and dedicated read-only 06:00 clock. Booking owns 18080 and all clock advances. Reviewed the [coverage comparison](docs/releases/v0.17.1-coverage.md#after-extraction). Focused serial no_grant in progress, no staging. Next schedule dependency chains and verify concurrent isolation.

Scheduler checkpoint · Selected serial no_grant passed including both markers, API log and clone guards, unchanged development package and temporary cleanup. Implemented conflict components, historical longest-first assignment, two-device default with pressure fallback, three-endpoint readiness and APK owner/digest checks. First revised planning test misclassified the serial lane. Corrected its expectation and passed the case, then 25/25 runner tests. Full release attempt running with explicit two-device target and lifecycle probe. No staged files or persistent writes.

Owner supplement during full Android run · Keep active work and original journal uninterrupted. Every release must persist the complete console summary as sanitized Vietnamese A–Q Markdown under .release-tracking, plus the technical report. See [contract](docs/RELEASE_REPORTING.md). Reconstruct v0.17.0 from verified evidence in a separate documentation commit retaining a15da08, Section L and all measurements. Validate with lightweight checks. No historical replay. Current authentication relaunch passed, Booking and Patient overlap.

Historical reporting · 19eae5b added a self-contained reconstructed Vietnamese v0.17.0 report and retained the original a15da08 file byte-for-byte as an appendix. Local origin/main moved externally to a15da08 at 13:26:47 ICT, no push by this agent. Initial historical render failed on a null group label. Fixed, validated and committed only historical Markdown. Added owner generation using release_report ledger and validation of sections, Git, timing, events and sanitization. Tracker 6/6 and historical check passed. Full run still active with authentication, patient, access, services and schedule passed. No release commit yet.

Full gate · 994668a2 passed with TARGET_EMULATORS=2 and VERIFY_ANDROID_LIFECYCLE=true. Infrastructure 4+15+25, backend 55, Flutter 109. Format, lint, analysis, OpenAPI, Nest build, Docker, Android debug builds, isolated replay, status, upgrade, concurrency, rollback, financial A–G, REST and clinical gates passed. Android 8/8, 0 failed or skipped, no fallback or reused evidence. Both non-owned AVDs rechecked, development packages unchanged, test services and APKs removed. Runtime logs, frozen clock and SQL isolation passed. No persistent migration, push by agent or deployment.

Android #2 · 725.498 s wall, 571.098 s runtime union, 341.104 s overlap (59.728%), 124.147 s builds. Historical #2 wall 907.034 s, reduction 181.536 s (20.01%). Missed the aspirational 12-minute upper bound by 5.498 seconds. Full regression 796.592 s. See [technical evidence](docs/releases/v0.17.1-execution-report.md) and [canonical report](.release-tracking/v0.17.1-final.md). After the reporting supplement, affected tracker tests passed 6/6 and historical validation passed. Finalization uses Stage A for verified implementation and Stage B solely for the reviewed canonical report after owned-device cleanup. No next release authorized.

## v0.18.0 Report Sharing & Export
First observation 06:53:57 UTC 2026-12-31, tracker init 06:54:00.926429 UTC. Clean main 515a1ba. A01 verified 8cf2af4 + 515a1ba, technical acceptance and canonical report, 8/8. Both [inventory](docs/INFRASTRUCTURE.md) targets matched read-only, recovery not independently verified. No migration required, authorized or applied. Sandbox ADB denied, host discovery confirmed existing 5554/5556, Docker available, no 8080 listener. Seven projections authorized in Reports controller. Next implement client, verification and two stages.

Canonical typed summary and destination drafted. No tests yet. Next PNG, inline preview and authorization recheck. Same environment.

Dedicated canvas and inline preview drafted. Login continuation and refreshed membership selection use existing providers and GoRouter. Next Android bridge and focused tests. No stage or environment change.

Android bridge uses FileProvider, age cleanup and one VIEW handler. Focused analysis flagged 15 lint findings, applied targeted fixes. Next verify lint and test sharing. Existing emulators untouched.

Focused analysis passed after two test lint fixes. 11/11 focused tests passed including actual PNG decode. Next register sharing fixture and exercise actual intents. No migration or staged files.

Roadmap and S01–S36 recorded. Sharing Android 495836b7 on existing 5554 failed after authenticated restore and text chooser cancellation at sharing_test.dart:75 waiting for second preview. Added explicit resume barrier. Synthetic stack removed. Next focused retry, full release and Stage A/B. No persistent operations.

Two extra tests passed (compact dark layout, duplicates, logout, latest intent). Android d2b0ff45 got through login, failed date assertion on restored launch before sharing. Added typed target assertions and wait for stable loaded results. Next rerun sharing.

Android 0b769128 confirmed restored target, text cancellation, image widget. Failed caption finder below lazy ListView at line 84. Mounted full bounded preview in one scroll view. Next sharing retry.

Focused a8f051b7 passed 1/1 on existing 5554. Real Android VIEW, login, restored cold, both MIME and PNG content URI checks, aged and unrelated file checks, chooser cancellations, warm, six invalid, cross-clinic, receptionist, doctor own and clinic denial, revoked. Development package unchanged, stack removed. No third-party delivery tests. Next full regression.

Full f89dc366 started on final source. Tracker 6, usage 15, runner 25, backend 55, Flutter 116 passed. Lint/build/schema/OpenAPI/Docker, disposable upgrade, concurrency, integration, format and analysis passed. Android builds in progress, full run pending. Tree unstaged. No development database writes.

Full f89dc366 failed 8/9, sharing and both native checks passed. Booking timed out at booking_test.dart:773 waiting for first row after applying dates. Exact cause not observed. Center and hit-test the button and assert the actual date GET without cursor, keep row assertion. No clinical production code change. Stack removed, existing devices preserved. Next focused Booking then full rerun. No staging.

Targeted a7672613 Booking passed after added input and request checks. PI_HISTORY_OK, PI_BILLING_OK, PI_PAYMENTS_OK, PI_BOOKING_OK and runtime logs. Test stack removed, existing 5554 unchanged. Next full rerun on final tests.

Final release run 90f94284 passed, 774.565 s regression. Passed tracker 6/6, usage 15/15, runner 25/25, Nest 55/55, Flutter 116/116 and Android 9/9. Format, analysis, lint, schema, OpenAPI, Docker build, isolated replay, upgrades, integrity, rollback, access, ledger and report checks passed. Android 702.209 s with 550.203 s runtime union and 394.662 s concurrent on existing 5554 and 5556. No fallback or infrastructure retry. Both development packages unchanged, stack and automated packages removed, owned cleanup passed. No migration, push or deployment. Technical gates passed. See [execution report](docs/releases/v0.18.0-execution-report.md) and [owner summary](.release-tracking/v0.18.0-final.md). Commit verified scope, run finish-release and commit validated canonical Markdown separately. No next release authorized.

## v0.19.0 Notifications

Session 1 tracker 2026-12-31 07:51:26.160670 UTC, main 9d699d4 clean on entry. A01 verified e7455cc and canonical-only 9d699d4, both files tracked, clean status resolves A45/A47 after green v0.18 regression 90f94284. [Contract](docs/releases/v0.19.md#execution-contract) persisted with decisions, permissions and roadmap. N18 conflicts with NTF-01, owner asked. Both inventory targets and 16 checksums matched read-only. No Neon CLI or environment API key, recovery not independently verified. No migration or authorization. Sandbox blocked adb and Docker discovery, elevated retry showed existing 5554/5556 and unrelated containers, no 8080 listener observed. Android application ID and development Firebase Admin credential project match. IAM and FCM not tested. No staged changes. Next schema and isolated tests, remaining A02–55 open.
Schema checkpoint. Prisma format and schema diff succeeded for inbox, devices, preferences and delivery outbox. Draft 20261231150000_notifications only, no execution. Next transactional generation.
Owner resolved N18 in favor of NTF-01 and personal offsets. See contract. Test both defaults and replacements.
Draft includes transactional audience resolution, device fan-out and live schedule. Isolated pi19-check PostgreSQL 17 startup raced readiness, retry after pg_isready passed all 17 SQL files. Next synthetic populated upgrade and scheduling checks. No Neon writes.
Populated SQL upgrade on local PostgreSQL 17 passed synthetic appointment preservation, patient 1440/180, doctor 15, replacement 120/30 and 5 minutes, late catch-up, dedup, move and cancellation. Wrapper transaction warnings from older SQL boundaries. Next backend API and worker. pi19-check still owned.
Authenticated inbox, scope, destination, preference and installation endpoints drafted. Nest build ee10c336 passed. No endpoint behavior tests yet. Next bounded delivery worker.
Worker and FCM adapter draft compiled. Local job defaults to reminders only. Next exercise real Prisma API and worker with disposable synthetic PostgreSQL. No external send.
Two focused Node tests passed for fixed content, routing payload and retry outcomes. Next scripts/notifications/verify.sh.
scripts/notifications/verify.sh passed isolated populated upgrade plus Prisma controller and concurrent worker checks including temporary retry and invalid-token cleanup. Disposable containers removed. Next lint and review lease limits.
Focused ESLint passed. Fixed final abandoned lease cap, rebuilt and generated OpenAPI. Updated verify.sh passed abandoned lease recovery and five-attempt limit.
Wired private-copy notification fixture into release runner, documented backend, updated changelog. Python parse and git diff --check passed. Runner invocation pending.

Session 1 handoff preparation at 10% five-hour remaining. Draft 20261231150000_notifications SHA-256 c4bbb65f30995e09ffdab7a63247b418ca70cd73dae27c5cc3bd385846604be6. Only isolated SQL executed. No approval requested, no persistent changes. Recovery not independently verified. A01 closed. A02–55 remain release gates, partial evidence above only. No Flutter changes, Android workflows, real FCM, final regression, Stage A or B. No push or deployment. Tracked and untracked v0.19 files only, index empty. No owned containers or app services remain. Existing 5554/5556 untouched.

Next resume the same tracker. Extend scripts/notifications/check.sql with rollback, cross-tenant constraints, queue and link transitions, revocation and multi-role deduplication. Expand integration.mjs with pagination, suppression and device refresh. Recheck mobile clock versus schedule inputs and delayed stale reminders. Review audience eligibility and device race handling before persistent approval. Implement Flutter and native lifecycle plus A–L under the contract. Verify IAM and synthetic FCM separately. Finish release gates, migration preflight and separate approval, full suite, reports and two local commits per AGENTS.md.
Additional small SQL checks passed via verify.sh for assigned walk-in, rollback, tenant FK denial, suspension, dual-role reviewer deduplication and rejection. Next integration.mjs pagination, refresh, suppression and revocation.

Session 2 resumed original tracker on 9d699d4. Sandbox discovery and DNS denied, authorized read-only retry confirmed both inventory targets and 16 checksums at 08:06:45 UTC. Recovery not independently verified. No Neon approval or writes. Existing 5554/5556, no owned services or staged files. Extended disposable integration failed an incorrect suppression counter expectation, then passed after checking inbox creation with zero queued deliveries. Cursor ties, foreign cursors, token refresh, logout and revoked destination passed. Next Flutter.
Flutter inbox, scoped navigation and preferences drafted. Fixed 11 analyzer suggestions. Three focused Dart tests passed. Next native bridge.
Native Android messaging draft and debug APK build passed. Ignored Firebase configuration matches applicationId. No device evidence yet.
Adaptive d0027b36 failed on read-state semantics lookup line 99. Focused Dart analysis clean. Development IAM confirms cloudmessaging.messages.create. Next check read icon plus server state.
Adaptive d7b5a438 passed both notifications launches on 5554, synthetic FCM adapter, native warm PendingIntent and simulated cold extras across sign-in, Android grant/revocation and read state. Stack removed, existing devices preserved. Firebase Development list showed no .automated app registration, live acceptance, receipt and tap blocked. Prior Prisma drift exit 0. 08:15:53.798–08:15:54.435 UTC both connections matched inventory, 16 checksums, 50 table counts/digests and 36 triggers. Aggregate baseline ignored locally. Requested exact separate approval and fresh recovery evidence for unchanged draft. No Neon write.
Additional controller and worker integration passed with real 15-second provider timeout, pending retry suppression after revocation and 20 stale deliveries suppressed. Four Flutter tests passed including 320×480 loading, error, retry and empty state. Expanded Android assertions cover scoped appointment GET, badge, individual read, account and clinic isolation. b8ba2bfc reached the read-only detail dialog with an active progress animation. Fixed by ending busy state before showing detail.
b8ba2bfc ended PI_NOTICE_LOGIN_OK timeout. Targeted analysis clean. Retrying after progress fix and strict GoRouter query rejection.
da4e1857 selected adaptive passed both expanded launches after busy fix. Development npm start PID 88601 returned 200 ok and 200 ready then stopped. Stack removed. Next full suite.
Release suite stopped at Planning.test_coverage. Test assumed all mobile groups share role writes. Preserved original ordered groups and checked notifications has independent writes and parallel eligibility. Focused test passed.
Full attempt 38dc73c5 passed 6 tracker, 15 usage and 25 runner checks. Backend API path allowlist failed. Updated exact OpenAPI paths and tested all nine notification operations without authentication. Focused production contract passed with 401 for all. Added mandatory stopped-activity synthetic presentation check before cold restore. No live provider send.
f750c9ff passed all three notification markers including stopped activity, active notification with access channel and PendingIntent, and cold extras after restart. Isolated stack removed. A–Q owner notes drafted. No persistent approval received.
7badc2a5 release retry reached Prettier, controller formatting failed. No SQL changes. Debug archive excludes test probe, credentials and database settings. New diffs passed targeted secret scan.
Owner explicitly approved 20261231150000_notifications SHA-256 c4bbb65f30995e09ffdab7a63247b418ca70cd73dae27c5cc3bd385846604be6 once on gentle-band-38891252 / br-quiet-recipe-br6bc6e1 / neondb, subject to safety checks. See inventory for 08:25 UTC owner recovery evidence covering required 08:15:54 UTC. Revalidate both, stop on discrepancy. Not yet executed.
08:27:24 UTC preflight PASS on both authenticated connections. Exact project, branch, database, 16 histories and digests of 50 tables and 36 triggers match. Prisma pre-schema drift zero, only authorized SQL pending, hash rechecked. Recovery baseline 08:15:54 UTC inside reported six hours, about 12 minutes old. Controller Prettier focused fix passed.
Neon rechecked 08:27:43.838 and 08:27:44.355 UTC. Applied only approved 20261231150000_notifications at 08:27:47.715 UTC. Initial post-check failed a verifier count assumption and stopped. Read-only classification found exactly 20 additional NOT NULL entries. Both targets at 08:28:02 verified 17 checksums, unchanged 50 table counts and digests, 36 unchanged triggers, four additional enabled triggers, four empty tables, 35 validated constraints (20 NOT NULL, eight FK, four PK, three checks), 11 valid indexes, four matching functions and successful schedule reads. Prisma current, drift exit 0. No further database writes. Approval consumed, never retry. See inventory.
Owner separately approved one Firebase Android registration. Verified examplegcm123 active and existing client. Created PiDental FCM Test for vn.pidental.pi_dental_clinic.automated once. Operation-name check stopped. Read-only inventory confirmed unique active match, verified private config without replacing development file. See inventory for permanent reuse. Live test pending.
Supplemental isolated fcm workflow registered for a serial Play emulator. Owns private test package, fixture clinic, synthetic guardian, device and January 2035 clock after disposable mobile snapshot. Estimated 120 seconds. Shares no targets with other active tests. Real FCM default app, named demo Firebase Auth connected to local emulator only, approved development credential confined to host. Only the generated test device registration and fixture references can be used. Require independent acceptance, receipt, Android shade and protected tap evidence for foreground, background and process absent.
Full 924535ff passed backend 57, build, Docker, populated upgrades, mobile stack and Flutter analysis. Flutter test runner timed out after 300s with five long-lived widget workers. No interruption. Next isolate logout channel.
Android-only adapter now avoids a non-returning desktop method channel. Targeted logout and 52 affected widget tests passed. Original pre-fix focused widget attempt awaiting framework timeout. Live b1fedfdb provider accepted and emulator receipt logged, native notify call returned. Exact shade text not located, no verified presentation or tap yet. Retry with scoped shade selector.
283a71ed confirmed provider acceptance and device service callbacks. adb shell did not provide a hierarchy. Read-only comparison found exec-out returned a hierarchy. Retrying with this transport.
Signed-out app 5556 process 17518 offline passed. Docker 404ce0fdec92 startup connection closed before probe. Bounded retry on 50c9c1b8afa7 passed both 200 probes, Vietnamese connected state after retry, four 200 statuses and app-scoped checks. Containers stopped. Live 4fb93466 real FCM foreground and background accepted, received, shade verified, protected taps passed.
Live adaptive 4fb934665cf240bda06191dd217bbdfd PASS. Cold process absence confirmed, FCM accepted, device service received, native shade showed unique approved application, title and body. Actual shade tap restored synthetic session and opened protected personal screen. All three lifecycle states verified. Test package removed, original installation unchanged. Next final suite.
Full 0c0485fe passed 57 Node and 120 Flutter tests, Docker, auth, upgrades and analysis. Android dispatch pending. Owner report fix keeps non-device intervals in ledger only. Six tracker tests and actual journal reconstruction passed. Removed ignored temporary Firebase config. No staged files.
d53d0de1 pre-fix isolated logout timed out at its ten-minute framework limit without interruption. Superseded by same focused case, 52 affected and full 120 passed after adapter fix.
20% CHECKPOINT_FREQUENT. 0c0485fe 6 groups passed. sharing failed at sharing_test.dart:69 on finance target. Booking active, no interruption. Investigating.
Sharing reached dashboard but lost expected finance target. GoRouter drops nonserializable extras. Preserve the already validated report URI string and parse it again at destination. No expansion of authorization.
Seven sharing widget tests passed. Booking still running.
0c0485fe finished with 7/10 groups passed including PI_BOOKING_OK, sharing failed PI_SHARE_LOGIN_OK, notifications and backend not run. Stack removed. Next isolated sharing retry.
1b1b9286 adaptive sharing passed login, native text and PNG chooser cancellation, all malformed, foreign, restricted, self, peer and revoked scenarios and restored session. Stack cleaned. Next full suite.
Final code full batch 541ab86031a04fc79dbc70c81b4c4afa started. Preserve tracker and existing attempts. No staged files. Owner notes require final evidence, timing table K and A/M/O/Q status updates. Prior failures preserved.
541ab860 progressed through tracker 6, usage 15, runner 25, backend and Flutter 120. Android in progress. Do not interrupt.
541ab860 both emulators active, clinical and financial checks and auth switch passed. No new implementation.
541ab860 patients, access, services passed. Still running.

Session 2 handoff · 2026-12-31 09:12 UTC. Full scripts/test-all.sh 541ab86031a04fc79dbc70c81b4c4afa passed 6 tracker, 15 usage, 25 runner, 57 Node, 120 Flutter tests, backend and Flutter build/format/analysis, Docker, fixture upgrades and all 10 registered Android groups on two emulators. Sharing and all notification markers passed. At 8% the runner checkpoint in scripts/android_runner.py after dispatch raised KeyboardInterrupt via scripts/test_all.py. Overall INTERRUPTED exit 1 with 10 passed, 0 failed and 0 unexecuted. Final runtime_logs and success gate did not run. No green full release assertion. Disposable stack removed. Owned device cleanup and explicit --finish-release passed. Existing 5554/5556 preserved, no owned API or containers. Signed-out app installed on 5556. git diff --check clean, main 9d699d4, release files only unstaged and untracked, index empty. No commits, push or deployment.
At 7% HANDOFF_PREPARATION start no new large task. Next resume tracker and recheck inventory read-only. When usage permits run RELEASE_REASON=resume TARGET_EMULATORS=2 ./scripts/test-all.sh on final code for the required complete green release gate. The previous stack and its transient logs no longer exist. No separate replay of passed focused tests, FCM or persistent database actions. Complete owner notes A/K/M/O/Q with final comparison to v0.18, changelog, checklists and two-stage finalization after green. Original attempts, usage interruptions and full details preserved in technical report.
Session 3 resumed 10:14 UTC. Both Neon targets matched. Migration role confirmed 17 checksums, no unresolved migration. Current recovery not independently verified. One active Firebase registration and config matched. Reuse live 4fb93466. Existing devices 5554/5556. Full verification next.
889fe18f running. Tracker 6, usage 15, runner 25, backend 57, Docker build and payment upgrade passed. Owner notes updated for session continuity.
889fe18f passed notification SQL upgrade and delivery, RBAC, rollback, isolation, 120 Flutter tests and Android auth, patient and access markers. Two devices, no fallback so far. Await dispatch and runtime logs.
889fe18f exit 1. Booking timed out at booking_test.dart:752 waiting for addendum confirmation. No conclusive cause from sanitized markers. Notifications including login, background and restart passed. Retry isolated booking without changing assertions.
0524f312 failed during disposable booking setup, HTTP 500 expected 201 after daily schedule checks. Device case not reached. Clean retry needed. Wall clock exceeded measured duration, no reconstructed time.
503c5bb3 setup passed, booking settle failed at line 352 with 142.77s excess UTC in runtime. Preserved measurements and excluded forward-gap spans from unions, 7 tracker tests passed. Bounded idle sleep prevention active, retry booking.
3614d9e0 passed history then payment review tap missed, confirmation absent. Center and assert hit testing on two submissions after text input. No app, ledger or assertion relaxation.
a3c9f30b build stopped by duplicate local submit name. Renamed helper and rechecked analyzer.
dec2bda6 focused booking passed history, billing, payments, booking, runtime logs and installation protection. Stack removed. Full gate required.
Full 93a6a3a6 started on corrected code. Preserve attempts and both clocks. No pending persistent activity.
93a6a3a6 passed tracker 7, usage 15, runner 25, backend and Flutter gates through 120 tests. Both emulators in dispatch. Reviewed tracker deltas and ignored config boundaries.

Final gate 93a6a3a61a2142e9840472524127c640 exited 0. 7 tracker, 15 usage, 25 runner, 57 backend and 120 Flutter tests passed, including formatting, analysis, builds, Docker, populated upgrades, database checks, all ten adaptive groups and runtime logs. 815.884s full, Android attempt 21 took 726.521s on 5554 and 5556 with no retries or fallback. Development installations unchanged, stack removed, idle sleep prevention ended. [T1–5 evidence](docs/releases/v0.19.md#verification-record). [Technical snapshot](docs/releases/v0.19.0-execution-report.md) and [canonical report](.release-tracking/v0.19.0-final.md). Local two-stage finalization only. No push, deployment or next release.

## v0.19.1 · Local verification

Started from clean e8c8e67 following 91c0f21. FCM three-state verification already closed. Both read-only targets matched [inventory](docs/INFRASTRUCTURE.md), 17 finished migrations, one user and one expected project mapping. Current recovery not independently verified. Firebase Management listed both Android apps active and no Web app. No persistent changes or migration approval. Existing 5554 and 5556, port 8080 idle. [Architecture decision](docs/releases/v0.19.1.md). A01–A80 pending final classification.
Firebase c2286b30 consumed one Web creation approval. Verified singleton PiDental Admin DEV and both Android apps unchanged. Reuse only. Client file ignored.
Draft 20261231193000_staff_identity, Prisma generation and first TypeScript check succeeded. Pending activation, Argon2id, encrypted factors and operator bootstrap under development. No persistent SQL. No staged changes.
Isolated 18-migration replay and seeded user + Firebase binding preserved. Targeted staff.mjs passed synthetic HTTP onboarding, duplicate bootstrap race, roles, pause/resume, MFA policies, replay and recovery consumption. No actual Android or provider evidence yet.

Chrome targeted workflow passed using isolated provider substitution. Android targeted 779d15eb passed PI_STAFF_OK and runtime logs, isolated stack removed. Older payment fixture exposed early policy-column dependency. Switched to separate local_policies and reran financial upgrade successfully. Preserved invoice OpenAPI schema by naming StaffCommand separately. New schema requires full regression. Operator recovery forces owner proof and MFA policy re-evaluation.
2026-12-31 12:17:09–10 UTC both SQL targets matched, 17 checksums, zero prior Prisma drift. 54 tables, one user and one expected Firebase mapping, other tables empty. Digest 378e9e1d3e7507ccbb439dc70cc7a77398c51adeb1350bd7d6b5c8ffc71c3642. Owner 19:18 ICT evidence in [inventory](docs/INFRASTRUCTURE.md) covers 19:17:10 conditionally. Not migration approval.

Tracker 4a2f1998 recorded owner evidence. At 12:22:46 UTC both read-only connections still matched the baseline, 17 checksums and zero drift. Final migration 20261231193000_staff_identity SHA-256 b419a5a503deca0f1e9cb319798907e03891309d59876e35c6aea08aa9a1df3c requested, pending explicit authorization. PostgreSQL 17 isolated replay, zero schema drift, six empty tables, 20 constraints, 15 indexes, audit trigger and function passed. Verified seeded appointment, family grant, device, inbox, user and mapping preserved, bootstrap and link races, financial and report fixture digests. HTTP 429 during repeated enrollment and recovery tests led to separate budgets by proof type. Three focused tests passed after Buffer typing fix. Recheck immediately before applying. No staged changes.
Full b27dbca7 underway. Tracker 7, usage 15, runner 25, backend 60, lint, OpenAPI, Docker, populated upgrades, Chrome and notification integration passed. Final Android and Flutter evidence pending. No persistent action pending execution without explicit approval.
b27dbca7 Flutter formatting, analysis and 120 tests passed. Real Development Google popup reached the provider and returned cancellation in a fresh Chrome context. No account selected and no successful real provider assertion.

Owner explicitly authorized one execution of 20261231193000_staff_identity SHA-256 b419a5a503deca0f1e9cb319798907e03891309d59876e35c6aea08aa9a1df3c on gentle-band-38891252 / br-quiet-recipe-br6bc6e1 / neondb only. Accepted 19:18 ICT source production (Default) six-hour evidence for 19:17:10 ICT subject to continuity and observation time. Before execution verify both identities, all checksums, prior drift, 54-table baseline and freshness. After interruption inspect actual history first. No bootstrap, accounts, other SQL or infrastructure approval.

Migration approval consumed. Both targets, prior drift, history, digest and recovery age checked 12:33:57 UTC. Applied once 12:34:00.879 UTC. Both verified at 12:34:01–02 UTC. Original 54-table digest unchanged, 40 prior trigger/function digest 85d8682e529c9dc7fe87feae8d8d2696d2a522e6bc658e2c9eeddca2298d8098 unchanged, 18 checksums, six empty tables, 20 validated constraints, 15 indexes, audit protections, Prisma status and zero drift passed. No additional action authorized. Never reapply.
Development runtime check group 31791 started and removed. Health 200 ok, readiness 200 ready. Deployment command 2.571s, immediate integrity 1.434s, status 1.471s, diff 2.603s. Source review found only the existing synthetic dynamic SQL URL construction in test_all.py, no static credential. No staging yet.

Full b27dbca7a1cf48f4a704f3672988f5d0 exited 0. 897.643s regression, 741.491s Android, 11/11 with no skips, no retries, both existing devices, 437.299s simultaneous of 567.974s union. Installation preserved, runtime logs checked and disposable stack removed. No implementation change after full gate. Supplemental isolated HTTP assertions passed for cross-clinic policy combination, reset denial, same-owner password reset, absolute expiration, duplicate linking and direct access. Web build 1.684s and Playwright 8.015s in full run. Google popup cancellation 7.670s, no genuine Google login claimed. Awaiting owner UAT disposition. No staged changes.

Owner approved a v0.19.1-only section 39 exception for local finalization. Successful real Google provider authentication **NOT RUN — deferred to mandatory UAT**. The real window and cancellation succeeded. Success requires an account holder. All [ten v0.21.0 checks](docs/releases/v0.21.md) remain required before production. No permanent policy change. All mandatory local implementation gates passed. [Technical evidence](docs/releases/v0.19.1-execution-report.md) and [canonical report](.release-tracking/v0.19.1-final.md). Finalize in two stages and confirm with local history. No push, deployment or future implementation.

## Web campaign handoff

2026-12-31 · MASTER PRE-FLIGHT APPROVAL AUDIT complete. Operator approved all DEC-01–14 including the supplemental permanent impact-based policy. Documentation only. **Waiting for separate MASTER ALL-IN implementation prompt.** No campaign release started, no journal initialized, no tests of v0.20.x executed. All six releases remain pending. No unresolved approval conflict.

- [Verified preflight and conditional blockers](docs/releases/v0.20-campaign.md#preflight-evidence) · [complete approval record](docs/releases/v0.20-campaign.md#approved-decisions) · [authorized operations and exclusions](docs/releases/v0.20-campaign.md#operational-boundaries).
- [Scope, API inventory and acceptance](docs/releases/v0.20-campaign.md#feature-inventory-and-gates) · [roadmap](docs/ROADMAP.md#approved-sequence-from-v0190) · [permanent impact selection](docs/TESTING.md#permanent-impact-based-testing) · [mandatory v0.23.0 UAT](docs/releases/v0.20-campaign.md#mandatory-uat) · [tracking and resume](docs/releases/v0.20-campaign.md#execution-and-continuity).
- Git main tracking origin/main, clean before this documentation task. Stage A 5167142 and Stage B c982509 completed v0.19.1 locally. [Technical](docs/releases/v0.19.1-execution-report.md) and [canonical](.release-tracking/v0.19.1-final.md) evidence supersede earlier pending notes. Full b27dbca7 passed. Real Google success NOT RUN. Stack removed, pre-existing 5554/5556 preserved. No services started here.
- Audit verified both Development targets and 18 SQL checksums. 20261231193000_staff_identity already applied once. Registration and migration approvals consumed. No pending migration, no bootstrap. Recovery currently unverified. See [inventory](docs/INFRASTRUCTURE.md). No operational changes in this handoff.
- The operator authorized one local handoff documentation commit outside release tracking. It counts toward neither Stage A nor Stage B. Usage checkpoint 86% five-hour, 56% weekly, 63.35255417956656% context, effective 56% NORMAL. Recheck on resume.
- Next action before launch is to wait. After explicit MASTER ALL-IN, initialize or resume v0.20.0 per tracker workflow, verify baseline and current preflight, then begin the foundation and permanent impact-based tooling. Do not resume v0.19.1 finalization.

## Campaign execution

MASTER ALL-IN launched 2026-12-31T16:14:27.870390Z on main 8e0efd2. [DEC-01–14](docs/releases/v0.20-campaign.md) active. v0.20.0 in progress, .1–.5 pending sequential A/B. Baseline 5167142 / c982509 and b27dbca7 reused for historical completion only. Real provider and physical UAT due v0.23.0.

- Session 6dfaa570. Clean initial tree. M3 Pro 11 cores, 18 GiB, 234 GiB available disk, 9210 MiB swap used, load 3.11, Chrome and one existing QEMU, no Node observed. Prefer serial. No owned runtime. Hardened ignored backend/.env 0644 to 0600. Both read-only Development targets matched inventory and all 18 checksums through 20261231193000_staff_identity. No new migration or pending approval. Recovery not independently verified, persistent TOTP key unavailable. Disposable testing only.
- Roadmap sequence confirmed and launch recorded. Permanent DEC-11 activated. Anticipated BACKEND_WEB_ADDITIVE and TEST_INFRASTRUCTURE with sensitive session authorization, escalate to full regression pending final diff. No acceptance runs or commits. Usage 79/55/84.51044891640866 NORMAL.
- Tracker categories and Web timing section extended. Tracker tests 7 passed. Installed pinned Playwright WebKit and Chromium locally. Serial isolated identity workflows passed desktop Chrome 1440, touch Chromium 360, WebKit 390/768 and desktop security navigation overflow checks across eight sizes plus landscape. Target 2, effective/observed 1 per exclusive Origin. Preliminary evidence only, rerun after workspace changes. Usage effective 54 NORMAL. No service left by completed harness. Next home-clinic adapter.
- Added session-only POST workspace adapter with validated domain DTOs, canonical actor and home scope. Targeted backend compilation and workspace ESLint passed. No schema changes. Runtime authorization and complete acceptance pending. Usage effective 54 NORMAL.
- Responsive React workspace built and type-checked. Desktop Chrome and mobile Chromium/WebKit preliminary workflows passed patient create/update/read, empty grants, catalog creation and price history, directory and review queue, assistant navigation and prior identity flows. OpenAPI comparison against HEAD found 39 additions and no changed prior paths/schemas. Tablet business, deeper role and consent cases, runner hardening, final regression and both stages open. Usage 64/53/60.78947368421053 NORMAL. No owned services.
- Backend direct authorization batch first failed because role assignment invalidates the original session. Added required 401 assertion and fresh login, retry passed including cross-clinic denial, stale edit, doctor projection, MFA and suspension. Tablet WebKit 768 passed expanded synthetic family approval, consent, revocation and direct assistant denial. OpenAPI regenerated with existing paths and schemas unchanged. Effective 52 NORMAL. Next Web static/unit and impact orchestration, then expanded final verification.
- Web lint, type checking, 3 unit tests and expanded tracker 8/8 passed in development. Desktop fixture summary and retained patient edits at eight widths plus landscape passed. Added lifecycle timers, restored-page revalidation, account changes, popup feedback, service group filter. API contract targeted test blocked by sandbox EPERM on listen, then all 4 passed with loopback permission. Verified ignored Android Firebase file and application ID. Web-only release selection rejects milestone and non-Web changes. No owned services. Usage effective 46.0483746130031 NORMAL.
- Final selection vs 8e0efd2 includes Web React components, server-local session status and guarded POST workspace routes, existing transactional RBAC services, generated contract and fixture/runner changes. BACKEND_WEB_ADDITIVE + TEST_INFRASTRUCTURE. No changes to bearer endpoints, Flutter, dependencies, schema or financial/clinical calculations. Escalating to full unattended verification for sensitive identity and membership boundary plus shared runner changes, including staff Android, adaptive target one. No impact-based platform omissions. Current gate INCOMPLETE.
- Full release run 16c5c7f9 started. Tracker 8, usage 15, runner 25, backend 60, Docker, payment upgrade/concurrency, staff upgrade, Web lint/type/unit/build and all four serial browser profiles passed. Chrome 1440×900, touch Chromium 360×800, WebKit 390×844 and 768×1024 each exercised staff login/MFA, patient mutation, catalog, member list, consent-based family review, revocation and direct assistant denial. Desktop viewport resizing covered eight sizes plus landscape with unsaved form checks and reachable save action. No claim of real-device Safari. Development npm start returned 200 ok and 200 ready on loopback, owned API stopped. Android and remaining verification pending. Effective usage 42.54256965944273 NORMAL.
- Full 16c5c7f9 also passed notification upgrade/delivery, Auth Emulator, isolated PostgreSQL migration and concurrency, two-clinic RBAC, patient, link, catalog, scheduling and rollback checks, Flutter format/analyze and 120 tests. Adaptive target 1 in progress. Contract review during Android found Swagger Page and Search name collisions in new Web request documentation. Applied ApiSchema metadata to membership DTOs, regenerated OpenAPI, verified distinct property sets by regression assertion. 39 added routes, 7 added schemas, all prior paths and definitions identical. Affected backend build, test compilation, 4/4 API tests, ESLint, type checking and formatting passed. Only generated docs metadata and contract test changed after suite snapshot. Reuse runtime and unrelated checks per DEC-11, no changed deserialization, routes, guards or business behavior. Usage effective 37 NORMAL.
- Release verification complete. Full 16c5c7f9 exit 0 in 1311.276 s, 11/11 Android groups on emulator-5554 in 1135.299 s, 0 retries/skips, 921.516 s runtime union, no overlap. Booking 510.614 s. Staff cross-platform, notifications, sharing, history, billing, payments, integrity, development installation unchanged and runtime logs passed. Stack removed, operator device preserved. Final impact remains additive backend Web and test infrastructure with full regression. Swagger-only correction verified separately above. No outstanding automated failure. No migration, bootstrap, deployment or production readiness. Real UAT U01–24 remains mandatory. Usage effective 31 NORMAL. Stage A and Stage B next, then v0.20.1.
- Review corrected Stage A report endpoint to last journal event, avoiding calendar undercount after a final finish. Reporting-only follow-up 9/9 tracker tests passed. Application and runner inputs unchanged. Final checks and commit next.

### v0.20.1 execution

- v0.20.0 complete on main. Stage A d4f213c, Stage B a016fd6 (0.045 s), clean after both, 38m10s observed through 16:52:38 UTC. [Canonical](.release-tracking/v0.20.0-final.md) · [technical](docs/releases/v0.20.0-execution-report.md). Baseline 16c5c7f9 full PASS. No deployment. Web matrix target 2, observed 1, one operator emulator preserved.
- Tracker v0.20.1 started 16:52:49.537961 UTC at a016fd6, session 9e3361f8. Remaining .2–.5 pending. 41% memory indicator, swap 10501 MiB used, 232 GiB disk free, Chrome and one QEMU, no existing Node observed. Both read-only Development targets matched 18 checksums. Recovery unverified. No migration, stable TOTP key or pending approval. No owned service. UAT U01–24 unchanged. Usage 22 NORMAL. Initial BACKEND_WEB_ADDITIVE, reuse HomeGuard and existing scheduling and appointment services, check for shared effects before final verification. All gates pending.
- Added explicit staff/workspace/schedule and appointments controllers with 38 POST routes using v0.20.0 HomeGuard and existing Scheduling, Appointments and BookingClock. Build and OpenAPI generation passed. Relative to a016fd6, 38 paths and 8 schemas added, no preceding path or schema definition changed. Usage 20/46/29.70123839009288 CHECKPOINT_FREQUENT. Unstaged backend only plus checkpoints. Next API allowlist and direct checks, then Web.
- Contract allowlist expanded to all 77 workspace routes. Targeted API tests 4/4 and isolated staff integration passed. Verified admin settings, typed filters, origin and actor rejection, doctor own weekly write, stale version conflict, preview, day closure/removal and audit denial. Docker fixture removed. Usage effective 18 CHECKPOINT_FREQUENT. Next schedule editor.
- Added Vietnamese responsive schedule panel with paged doctors, 7-day schedule, weekly edits, exceptions, slot preview, settings and audit through server DTOs. Type checking passed. No application processes started. Pending browser interaction and lint/unit/build verification before appointment UI.
- Web lint and 3 unit checks passed. Added isolated invitation, doctor schedule and admin audit browser assertions. Usage 16 CHECKPOINT_FREQUENT.
- Mobile WebKit failed at doctor option assertion line 217. Added explicit accessible name and combobox selector. Retrying only this profile. Effective 14.
- Targeted WebKit 390 retry passed after explicit combobox name and role lookup. Isolated doctor invite, own schedule, weekly edit, closure, removal, preview, admin history and assistant regression passed (scheduling 2.371 s). Backend lint + typecheck and Web build passed. Usage 12/45/24.573529411764707 CHECKPOINT_FREQUENT. Next bounded verification of desktop, mobile Chromium and tablet. No active fixture.
- Remaining profiles passed desktop Chrome 1440×900 (schedule 2.366 s), touch Chromium 360×800 (2.703 s) and WebKit tablet 768×1024 (2.452 s). No active fixture. Effective 11, weekly 44, context 24.03676470588235. Partial verification only. Next check schedule adapter contract and preserve active release handoff. No v0.20.1 acceptance or local commit yet.
- HANDOFF_PREPARATION effective 10, weekly 44, context 23.901315789473685. All v0.20.1 changes unstaged on main a016fd6 ahead two. No pending integrity checks, no owned processes. First unfinished large task is appointments day/week Web list, creation and lifecycle, then walk-ins and daily queue. Do not reinitialize this release. Reuse verified scheduling evidence where inputs remain valid.
- Compared all existing OpenAPI paths and schemas with Stage B baseline, identical. Verified 8 new DTOs and extended regression to pin their field sets. Changed file formatting and diff checks passed. Effective 9 HANDOFF_PREPARATION.
- Final targeted contract review passed 4/4 including the eight new request schemas and 77 protected workspace routes. Updated roadmap completion through v0.20.0 and clarified historical authorization scope. No new runtime work during handoff. Effective 7 HANDOFF_PREPARATION.

### Campaign totals through first local release

| Release | Stage A / Stage B | Verification and impact |
| --- | --- | --- |
| v0.20.0 | d4f213c / a016fd6 | BACKEND_WEB_ADDITIVE + TEST_INFRASTRUCTURE, full escalation, 16c5c7f9 PASS, 11 Android groups, four Web profiles |
| v0.20.1 | Open / pending | BACKEND_WEB_ADDITIVE provisional. Doctor scheduling targeted evidence above. Appointment and daily workflows incomplete |
| v0.20.2–5 | Pending | No execution. Full parity matrix and cross-platform milestone due at .5 |

v0.20.0 session 6dfaa570 measured 2218.925 s active, 58.510 s unclassified through tracker completion. Exclusive implementation 183.394 s Web and 85.943 s backend. Verification labels 83.749 s backend, 116.087 s browser. Android dispatch wall 1135.299 s, one device. Cross-platform staff assertions included, no separate end-to-end total. No approval wait measured. No platform omitted. Timing detail, failed attempts, role inventory and UAT links remain in the per-release records. Do not sum nested durations. v0.20.1 timings provisional until closure.
- SAFE_STOP 2027-01-01 00:00 ICT. Five-hour remaining 5%, weekly 43%, context 21.53328173374613%. Closed all spans and interrupted v0.20.1 for usage. [Open technical snapshot](docs/releases/v0.20.1-execution-report.md) generated. Main ahead two, v0.20.1 unstaged only. No owned test resources or database work outstanding. On resume verify usage, resume journal, then implement Web appointment day/week and booking per handoff.

#### v0.20.1 resumed 2026-12-31 17:07 UTC
- Resumed original tracker at a016fd6. Both read-only targets matched inventory. Recovery not independently verified. No migration, no Android changes, no staged files. Added appointments panel and browser scenario. Typecheck and lint passed. Desktop attempt failed at service selection (fixture omitted duration). Set 30 minutes and use a future Monday within the 30-day horizon. Next retry desktop then matrix and final impact gates. Usage NORMAL.
- Desktop retry passed. Added daily totals, combined-role view and consistent pagination/filter refresh. Final Web lint, typecheck, unit (3), production bundle (376.92 kB JS), browser matrix (4/4), usage (15) and tracker (9) PASS. Local health and readiness 200 ok/ready, process stopped. Serial Origin fallback from target 2. No remaining owned services. No persistent changes. Technical timings in [report](docs/releases/v0.20.1-execution-report.md).
- Final impact BACKEND_WEB_ADDITIVE + TEST_INFRASTRUCTURE. 162 prior paths, 123 prior definitions identical at a016fd6. New local-session module only, existing guard and decorator exported unchanged. No change to shared services, database, bearer paths, dependency locks, Flutter or runtime settings. Reused earlier v0.20.1 backend lint, build, typecheck, API 4/4 and staff integration. Prior 16c5c7f9 scheduling, booking, daily, clinical, conflict, notification and Android coverage valid. No new APK, device or full regression required. Cross-platform behavior unchanged. Browser tests add disposable staff scenarios, timing and missing-step enforcement.
- Acceptance A01–04 schedule, A05–09/A14–15 booking and lifecycle, A10–13 walk-ins and queue PASS by route contract, existing service tests and four responsive workflows. Selected interactions, not every transition clicked. Detailed matrix in [owner notes](docs/releases/v0.20.1-owner.md). U01–24 deferred to mandatory v0.23.0 UAT. Stage A then cleanup and Stage B, then .2.

### v0.20.2 execution
- v0.20.1 finalized 46a37d5 / 2e3a246. Stage B 0.034 s, elapsed about 21m59s. Clean ahead four. Implementation 269.400 s, verification/build union 229.720 s. [Canonical](.release-tracking/v0.20.1-final.md). No owned services or runner devices. v0.20.2 initialized 2026-12-31 17:14:48.358868 UTC. Reusing both just-verified inventory targets. Recovery unverified. No migration. C01–09 pending. Provisional additive home-clinic adapter impact.
- Clinical workspace adds 12 local-session POST routes. Build, OpenAPI and backend lint/types passed. 200 paths and 131 definitions unchanged, 2 new schemas. API attempt from root missed relative spec, backend cwd retry 4/4. Isolated staff integration passed admin clinical denial and actor injection rejection. No shared guard or service edits. Clinical, FDI, procedures, plans, history connected to doctor visits. Web lint, typecheck, unit and bundle passed before browser adjustments.
- Desktop attempt 1 failed at allergy selector. Explicit accessible names and role selectors fixed it. Attempt 2 reached completion but expected revision status to become COMPLETED. Plan status is independent. Clarified revision label, assert completed plan and 1/1 unit. Retry pending. No staged changes, no migration, no approval. Usage NORMAL.
- Final v0.20.2 C01–09 acceptance detailed in [matrix](docs/releases/v0.20.2-owner.md). Desktop retry passed, clinical 3.304 s. Mobile Chromium 3.818 s, WebKit 3.426 s, tablet WebKit 3.190 s. All profiles passed through appointment completion, security and cleanup, target 2 effective 1 due to exclusive Origin. Final lint/typecheck, 5 Web tests, bundle, usage 15, local health and readiness 200 passed. No owned process. No migration or staged changes. UAT U01–24 deferred as approved.
- Final BACKEND_WEB_ADDITIVE + TEST_INFRASTRUCTURE. Only new module registration, local-session routes and new Web consumers. No shared guard, service, DTO, lockfile, schema, bearer, Flutter or configuration change. Reuse 16c5c7f9 original clinical, procedures, plans, history, concurrency and cross-platform checks. Android NOT REQUIRED — NO IMPACT. No unbounded impact. Timing parser now requires clinical metric. Both failure and complete browser paths exercised. Next two commits and v0.20.3.

### v0.20.3 execution
- v0.20.2 finalized 6fc653b / 5d76e8c in 9m06s observed, Stage B 0.034 s, clean ahead six. Implementation 294.057 s, verification union 127.887 s. [Canonical](.release-tracking/v0.20.2-final.md). v0.20.3 initialized 17:23:54 UTC. No owned services, no migration, no staged changes. Reuse verified inventory targets. Recovery unverified. B01–12 pending, BILL and P01–36 unchanged.
- Added 16 billing routes and 3 schemas. No changes to 212 existing routes or 133 definitions. First OpenAPI generation failed resolving bearer guard in Web module. Removed redundant controller provider. Explicit calls now use only server-derived home context and existing transaction checks. Build, spec, API 4/4, staff integration with doctor denial, isolated payments upgrade, concurrency, revocation replay, immutability, balances and reports passed. Health 200 ok and readiness 200 ready, API stopped.
- Added Thu ngân, admin controls, ledger and 30 s retry with in-memory request identity. Fixed invoice React key after type failure. Backend lint/types and Web checks passed before label adjustment. First desktop attempt stopped at ambiguous discount button. Separated line and invoice labels and tightened balance assertion. Next desktop retry and touch matrix. No persistent changes or staged files. Usage NORMAL.
- B01–12 final [matrix](docs/releases/v0.20.3-owner.md). Web lint, typecheck, six tests, bundle and usage 15 passed. Desktop retry 1.703 s billing, mobile Chromium 2.076 s, mobile WebKit 1.686 s, tablet WebKit 1.643 s all PASS including dropped response after successful payment, replay, deposit, allocation, reversal and audit. Worker target 2 effective 1 due to exclusive Origin. Temporary resources removed.
- BACKEND_WEB_ADDITIVE + TEST_INFRASTRUCTURE. Shared financial query class export only. No change to bearer handling, service behavior, shared guards, DTO validation, database, dependency versions, runtime, Flutter or Android. New Web request signal optional, existing callers tested. Reuse 16c5c7f9 cross-platform and Android tests. No new APK or emulator required. U01–24 deferred to mandatory v0.23.0 UAT. Next both commits then .4.

### v0.20.4 execution
- v0.20.3 finalized 9721403 / d7d2c09, Stage B 0.040 s, elapsed 6m54s, clean ahead eight. Implementation 175.034 s, verification union 112.817 s. [Canonical](.release-tracking/v0.20.3-final.md). v0.20.4 started 17:30:48 UTC. No owned services, migrations, staged files or approvals. Both inventory targets verified in this session, recovery unverified. R01–07, N01–06 pending.
- v0.20.4 additive module adds six paths and two schemas with 228 routes and 136 schemas preserved. API 4/4, initial staff integration, notification verification and report 6/6 passed. Web group privacy test fixed sentinel matching UUID, 7/7 passed. Desktop corrected expected moved and two assignment events, opened newest and marked remaining doctor notifications read. Admin review unavailable before activation. Desktop passed including synthetic Web Share and PNG. Additional dual-role test had duplicate variable fixed. Unstaged only, no migration, disposable integration active. Next Check dual-role test, then mobile, tablet, final checks and two commits.
- Dual-role assertions passed but extra fixture invalidated later unchanged-history comparison. Moved new fixture after both original assertions, preserving them. Next Retry isolated staff then run three touch profiles.
- Staff integration PASS including direct dual-role personal rejection notification excluded and unchanged after mark-all. Touch matrix active. Next Verify local readiness and remaining Web checks.
- Local health 200 ok and ready, process stopped. No owned device, migration or staged files. Next Verify Web lint and bundle, collect matrix, close gates.
- Web lint and production bundle passed. Earlier typecheck and backend lint valid. Usage 15 passed. Next Finish impact and browser review while touch tests run.
- R01–07 and N01–06 [acceptance](docs/releases/v0.20.4-owner.md). Dashboard PASS desktop 1.605 s, mobile Chromium 2.299 s, WebKit 1.760 s, tablet 1.708 s with simulated share. All stacks removed. UAT U01–24 mandatory v0.23.0. Final BACKEND_WEB_ADDITIVE and TEST_INFRASTRUCTURE. Existing reports class and query export only. Staff-only query reuses database audience and excludes personal recipients. No schema, shared auth, rules, sender, platform, lockfile or bearer change. Reuse 16c5c7f9 Android coverage and v0.20.3 reports fixtures. No new APK/emulator. No staged files or owned processes. Finalization next.

### v0.20.5 execution
- v0.20.4 finalized 5888dc3 / 1307046, Stage B 0.035 s. Observed 8m31s. Implementation 209.553 s, verification union 164.654 s. [Canonical](.release-tracking/v0.20.4-final.md). Clean main ahead ten. v0.20.5 initiated 17:39:19 UTC. Original campaign stop applies after .5. No owned stacks, devices or migration. Recovery unverified. Effective context 17.56, frequent checkpoints. Mandatory comprehensive shared fixture and full regression pending.
- Registered parity group with exclusive clinic, accounts, Origin and barriers. Provisional 120s. Android reads patient booking, switches to doctor for START and desk for ledger reconciliation. Unverified runner and Android edits. No stack launched. Next Implement verification/parity.mjs browser peer, test runner and format before full suite.
- Browser and Nest fixture peers added for PARITY clinic. Node syntax passed. Web uses desktop patient registration, review, mobile booking and barriers, mobile chart, tablet procedure, desktop signature and mobile collection. Unverified integration. No active resource. Next Review generated fixture, format and run isolated runner unit tests. Do not start full suite during handoff preparation.
- HANDOFF_PREPARATION at five-hour 10%, context 11.206656346749226%, weekly 42%. Session 03dca736. Runner unit f61185ae PASS 25/25. No emulator or stack started. New files admin-web/tests/parity.mjs, backend/verification/parity.mjs, integration_test/parity_test.dart plus runner scripts unstaged. No final verification yet. Next Resume original v0.20.5 at 1307046. After capacity returns run parity via TARGET_WEB_WORKERS=2 TARGET_EMULATORS=2 ./scripts/test-all.sh with adaptive fallback. Inspect barriers BOOKED, READ, STARTED, SETTLED. Finish matrix, all regression and both local stages. Never continue beyond .5.
- Dart formatting first blocked by SDK cache sandbox. Environment retry passed. No changes to application runtime. Next Check focused Dart analysis, parity browser lint and preserve open execution evidence.
- Web lint and focused dart analyze integration_test/parity_test.dart PASS. No runtime evidence for shared scenario. Next Save prior acceptance evidence versus pending milestone matrix. Full run requires a fresh session with capacity.
- Draft parity matrix docs/releases/v0.20.5-parity.md recorded prior evidence only. All .5 runtime gates NOT RUN, no Stage A or B. git diff --check clean. Next On resume inspect mobile snapshot and PARITY credentials lifecycle, test class registration, clock, real Android profile payloads and barrier behavior in isolated runner. Update matrix from actual results.
- Runner finish-release cleanup succeeded. No owned emulator, API, container or unresolved database work. Operator resources preserved. Main ahead ten, unstaged PROGRESS.md, docs/SESSION_HANDOFF.md, scripts/android_runner.py, scripts/test_all.py, new admin-web/tests/parity.mjs, backend/verification/parity.mjs, integration_test/parity_test.dart, docs/releases/v0.20.5-parity.md. No staged files. Tracker open snapshot [technical](docs/releases/v0.20.5-execution-report.md). Do not reuse prior gate results as milestone acceptance.
- SAFE_STOP at 5% five-hour remaining, 41% weekly and 9.176857585139318% context. v0.20.5 interrupted for usage. Resume from shared fixture review per handoff. No outstanding cleanup.
- Resumed original tracker 23:40 UTC. Both read-only Neon targets matched inventory, recovery not independently verified. Firebase application ID matched. Docker available, existing device preserved. No migration, staged changes or owned resources at resume. Next full milestone regression.
- Full regression stopped at dashboard.ts formatting. Formatting-only fix, file and backend Prettier PASS. Targeted runner now copies parity peer and reports sanitized source positions. Next focused parity then full rerun.
- Focused parity 4dfe637e failed at activation. Emulator proof preceded server link challenge. Fetch at account selection, preserve freshness. Isolated stack removed, retain lease for retries. Next focused rerun.
- 415b9f06 activated admin and desk, then ambiguous second invitation button. Scoped locator to navigation. Added desktop keyboard traversal and CSS zoom to cumulative browser checks. Next focused parity.
- 4b7e093c failed link submission. Provision synthetic account via auth/me and seed request through PatientAccessService in PARITY process because shared mobile API accepts primary only. Preserve real reviewer and primary API tests. Desktop WebKit added. Next focused rerun.
- 25680c51 reached BOOKED. Android denied me/appointments at parity_test.dart line 65 as expected for default no rights. Explicitly select read/create without management. Correct Web labels to describe actual permissions, default remains none. Next retry.
- c6340f78 focused parity PASS 1/1, PI_PARITY_OK and settlement, development installation unchanged, logs clean and stack removed. Cumulative owner draft in progress. No migration or staging. Next mandatory full rerun including desktop WebKit.
- 4047797e full run passed 60 backend tests and desktop Chrome. Desktop WebKit failed focus at browser.mjs line 104. Isolated two-input Tab passed. Login fieldset disabled until status returns. Use actionability-aware click to focus before Tab. Next targeted WebKit.
- Focused desktop WebKit PASS including Tab, Shift+Tab, zoom and all business workflows. Next full rerun.
- feddfe23 passed backend 60, Docker and payment, Web build and five profiles, notification upgrade, isolation, rollback, Flutter 120 and analysis. Android batch in progress, target two. No persistent changes or staged files.
- feddfe23 booking fixture failed after lifecycle. Two assigned arrivals, zero at fixed 06:00. Separate Nest BookingClock providers for staff and bearer. Test server now overrides each provider. Targeted TypeScript test compilation and Prettier PASS. Other lane active, no interruption. Next isolated booking fixture then full suite.
- feddfe23 ended 11/12, failed Wait preserved. Isolated stack removed. Focused fresh fixture with both clocks passed queue wait, appointment races, upgrades, signed clinical history, billing and reports, exit 0. Next complete release run.
- Final milestone bd037a60 / f859d9e2 PASS 990.740 s. Tracker 9, usage 15, runner 25, backend 60, Docker, clean and populated disposable database gates, Web lint/type/unit/build and five browser profiles, Flutter analysis and 120 tests, Android 12/12 with two devices. Shared lifecycle 86232ef5 32.998 s. Logs clean, development installations unchanged, stack and owned devices cleaned. API health and readiness 200 ok/ready, probe server stopped. [Matrix](docs/releases/v0.20.5-parity.md), [owner evidence](docs/releases/v0.20.5-owner.md). No persistent migration. Recovery unverified. DEC-01–14 preserved. Local two-stage finalization only, stop after v0.20.5. U01–24 mandatory at v0.23.0.
