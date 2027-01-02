# PiDental verification

## Permanent impact-based testing

Approved DEC-10 and DEC-11 in the [campaign record](releases/v0.20-campaign.md#approved-decisions). Permanent across PiDental beyond the campaign. At resume compare the tracked revision, current diff and fixture environment with the last evidence before selecting remaining gates. The current scripts/test-all.sh still invokes Android unconditionally. Preserve full unattended capability and the existing adaptive Android runner. Apply the full-run instructions below when that scope is required.

Before selection and again on the final diff against the last verified release, inspect changed files including staged and relevant untracked work, direct/transitive dependencies, shared libraries, lockfiles, DTOs, API contracts, generated clients, schema, business rules, identity, permissions, clinical and financial integrity, notifications, Android callers, runtime and build configuration. Classify by evidence, never release title. Combine all applicable rows. Run the smallest failing case first, then affected callers and complete selected final gates. Reuse only identifiable current evidence with unchanged inputs and environment. Preserve all tests and security-sensitive assertions.

| Classification | Required selection |
|---|---|
| WEB_ONLY | Applicable Web lint, type-check, unit, build, desktop/mobile/tablet browser, responsive and accessibility tests. Reuse valid backend/Android evidence. No unrelated backend regression, APK, emulator, install or Android fixtures. |
| BACKEND_WEB_ADDITIVE | Web plus affected backend, authorization, contract comparison and backward compatibility. Omit Android only with demonstrated unchanged behavior and dependencies. Target Android if uncertain. |
| BACKEND_SHARED | Affected backend and Web regression and targeted Android dependencies. |
| DATABASE_SCHEMA | Isolated clean replay, populated upgrade, drift, integrity, transactions and affected backend/clients. Persistent approval rules unchanged. |
| AUTHENTICATION_SHARED | Identity, linking, MFA, session, backend, Web and affected Android regression. |
| AUTHORIZATION_SHARED | RBAC, direct resource, cross-clinic, suspension, revocation and affected clients. |
| ANDROID_ONLY | Affected Flutter and adaptive Android verification plus dependencies. |
| CROSS_PLATFORM | Integrated bidirectional E2E where behavior changes. For unchanged contracts document whether prior integration and Web E2E suffice. |
| TEST_INFRASTRUCTURE | Runner tests, isolation, failure handling, timing and affected end-to-end gates. |
| INFRASTRUCTURE | Runner, isolation, environment, build and affected runtime verification. |
| DOCUMENTATION_ONLY | Validate documentation and references without application regression. |

Escalate to full Android for broad, security-sensitive or unbounded impact, central guards/identity, widespread API/schema/build changes, unexpected regression or insufficient evidence to bound risk. Never omit applicable clinical, financial, notification, identity or authorization integrity tests. Preserve mandatory full milestone and operator-requested regressions. No automatic Android work just because Web changed.

| Release | Potential Web-only work | Potential shared impact and targeted tests |
|---|---|---|
| v0.20.0 | Shell, directory, forms, catalog | Session adapters, roles, staff, RBAC, patients, access, catalog and runner. Prove adapter isolation before omitting Android. |
| v0.20.1 | Calendar, agenda and queue | Range queries, booking, schedule, management, daily, conflict and version tests. Reuse if contracts unchanged. |
| v0.20.2 | Chart, clinical forms and workspace | Ownership, signing, procedures, plans, history. Reuse Android only for unchanged behavior. |
| v0.20.3 | Invoice and payment UI | Commands, allocation, rounding, reversal, concurrency and idempotency. Reuse Android for unchanged finance contracts. |
| v0.20.4 | Charts, sharing and inbox | Report projection, sharing, notification audience, recipient and destination checks. Assess shared queries. |
| v0.20.5 | Parity and responsive fixes | Mandatory full backend, Web, Android, desktop/mobile/tablet, responsive, comprehensive cross-platform E2E, authentication, authorization, clinical, financial and notification regression. No exemption. |

Track per release the classification, affected modules, dependencies, mandatory selection, actual executions and durations, prior evidence references and validity, exclusions with reasons, targeted scope and escalation decisions. Use distinct dispositions in tracker, acceptance matrix and canonical reports. PASS — EXECUTED, VALID PRIOR EVIDENCE — REUSED, NOT REQUIRED — NO IMPACT, NOT RUN, FAIL, BLOCKED, INCOMPLETE, DEFERRED TO MANDATORY UAT and NOT APPLICABLE. Separate execution results from dispositions. Never mark unexecuted tests as executed passes.

### Approved Web runner design

Use the [staff browser matrix](#staff-browser-matrix) with the existing isolated staff fixture. For documented WEB_ONLY releases run scripts/test-all.sh --web-only on the verified backend build with installed lockfile dependencies. This checks the active release baseline, refuses non-Web inputs and v0.20.5, and runs lint, type checking, unit tests, bundle and every browser profile. Explicitly review dependency impact before selection. Default scripts/test-all.sh retains full regression. Use existing release tracker. Measure Web implementation, build, lint/type-check, unit and browser attempts, engine, viewport, requested and actual concurrency, fixture/auth setup, workflow durations, responsive/device classes, cross-platform runs, failures, bounded infrastructure retries, debugging, fallback and resume. Preserve assertion failures. Sanitize structured results. Disable screenshots, traces and failure videos where credentials, codes, QR, sessions or protected data could appear. Never commit operational artifacts.

Desktop Chrome/Chromium full applicable regression for all roles and denials, mobile Chromium meaningful mutations in every module, mobile WebKit auth, navigation, dialogs and representative scheduling, clinical and finance, tablet workflows, desktop WebKit smoke. Optional Firefox/Edge where available. Layout checks at 320×568, 360×800, 390×844, 430×932, 768×1024, 1280×800, 1440×900, 1920×1080 CSS px plus relevant landscape. Do not repeat every E2E at every size. Distinguish viewport, emulation, engine, actual browser and physical device. WebKit does not prove iPhone Safari. Target supported stable Chrome, Edge, Safari, Android Chrome, iPhone Safari and tablet browsers.

Use disposable loopback PostgreSQL 18, Nest harness, Firebase Auth Emulator, isolated Android package, per-run/worker synthetic clinics, identities, ports, contexts and clocks. Only a dedicated cross-platform workflow shares its own fixture across barriers. No shared mutable resets, persistent Neon testing or production bypass. Recheck memory pressure, swap, CPU, disk and existing processes. TARGET_WEB_WORKERS=2 and TARGET_EMULATORS=2 are conditional targets. Start serial under pressure. Avoid simultaneous heavy workloads. Reuse healthy runner-owned emulators across active Android batches, release them before extended Web-only work with no Android scheduled, preserve operator resources. Record actual fallback and concurrency. Keep all coverage.

## v0.21.0 environment checks

Use [the approved PostgreSQL 18 standard](INFRASTRUCTURE.md#postgresql-major-standard). Each disposable database checks the live server major before use. Preserve historical PostgreSQL 17 results separately. No existing volume may be remounted or recreated by these tests. Future Azure service containers must use 18 and run the same major check.

Run the full suite from a clean shell without product settings. The stack sets APP_ENV=test and NODE_ENV=test, generates private disposable credentials and replaces the environment identity only inside the private automated Android copy. The dedicated package must match the demo registration. No device tests run in the installed DEV or PROD package. Web test mode uses an external browser harness and loopback proxy. Keep one effective worker for the exclusive Origin.

Run `python3 -B scripts/test_flavors.py` after the first DEV build. It needs cached Gradle dependencies. It checks the two release identities and schemes, rejects a wrong DEV project and requires refusal of absent PROD configuration. It builds no release artifact. Separately verify the real DEV APK, DEV Web build, absence of private settings and the expected failure of `npm run build:prod` before provisioning. These refusals are negative test results only. Repeat actual PROD verification after approval.

Additional v0.21.0 checks outside the suite:

- Run `node --test backend/verification/neon-binding.test.mjs backend/verification/neon-retry.test.mjs backend/verification/neon-outcome.test.mjs backend/verification/neon-reconcile.test.mjs` for the no-role-DDL B07 checks. Provider contract tests simulate the documented rejection and inspect client bindings. Local PG18 tests inspect bootstrap SCRAM storage, transaction outcomes and synthetic statement visibility. No test of local PostgreSQL proves Neon acceptance. Additional tests below create disposable fixture roles, including independent SCRAM login checks and server credential format assertions.
- Full isolated B07 verification uses `node --test --test-concurrency=2 --test-reporter=spec backend/verification/neon-*.test.mjs`. This includes temporary synthetic role DDL, server SCRAM storage, credential visibility, crossed-password rejection, rollback, duplicate refusal, controlled acknowledgement loss and a model of the observed provider catalog. PostgreSQL runs on loopback with temporary storage. The strict fixture exercises the provider checks without enabling the Production driver. Provider responses, identities and routing are simulated. Require separate live acceptance evidence.
- `python3 -B scripts/check_signing_fixture.py` requires the approved macOS signing environment, cached Gradle inputs and Android SDK 36. It signs disposable disabled fixtures offline. This is separate from product builds and the adaptive Android runner.
- `python3 -B scripts/check_backup.py` reports local readiness only. See [inventory and restoration requirements](BACKUP_INVENTORY.md).
- Use **DEFERRED TO MANDATORY PRODUCTION VERIFICATION** only with the [v0.23.0 gates](releases/v0.21.0.md#release-gate-alignment--2027-01-01). Missing B07 evidence, isolation defects and failing deterministic checks block v0.21.0.

## Focused development checks

Run the smallest relevant set first. Include affected callers when changing shared code. After a failure, rerun that case before expanding scope. Reuse passing results until code, dependencies or configuration affecting them change.

From the repository root, pass one or more test files. Add `--plain-name 'substring'` for a single case. Use `--no-pub` only with resolved, unchanged dependencies.

```sh
flutter test --reporter failures-only test/access_test.dart
```

In `backend/`, install missing dependencies with `npm ci --ignore-scripts`. Generate Prisma once after installation or schema changes. Compile after TypeScript changes. Select compiled spec files explicitly, adding `--test-name-pattern='pattern'` before the file for one case. Check the filter matches a real test.

```sh
npm run --silent generate
npm run --silent test:compile
node --test --test-reporter=dot dist/tests/test/access.spec.js
```

Use the spec reporter for targeted failure details. Keep database integration and Android tests in the isolated runner. For detailed diagnostics of a safe local command, create `.test-logs/` at the repository root and redirect both streams to a file. Preserve the command status before inspecting a short excerpt. Avoid logging credentials, service output or patient data. Delete local diagnostics when done.

## Full release checks

Run once against final code from the repository root on a trusted workstation. Do not repeat its successful checks separately. Complete any additional release-specific checks in [AGENTS.md](../AGENTS.md).

```sh
scripts/test-all.sh
```

Install Python 3.9+, a supported Node.js version (24.11+ LTS or 26), npm, Flutter, JDK 17, Android SDK with adb and emulator, and start Docker. Set ANDROID_HOME or ANDROID_SDK_ROOT outside the default macOS SDK location. See [adaptive Android](#adaptive-android) for emulator management and selection.

The runner generates Prisma once in the isolated backend and shares it across lint, build and tests. Standalone npm commands still generate their own client. Node's full counters remain captured to reject skipped or incomplete runs. Flutter resolves dependencies once per workspace and uses failures-only reporting with a checked success count. Each Android entry point still gets its own build. The second migration deploy checks repeatability.

The runner installs the locked Firebase CLI and backend packages in a private temporary directory. No firebase login, global CLI, Android Google account, development .env or service account is required. Dependency downloads and Docker may require internet access. Do not run concurrent suites on the same host.

| Environment | Android and Auth | NestJS and PostgreSQL |
| --- | --- | --- |
| Development | Normal package, real Google sign-in in development Firebase | Host 8080 and development Neon |
| Automated | Debug package ending in .automated, demo-pidental-test, 10.0.2.2 port 9099 | Hosts 18080 and 18081, separate disposable PostgreSQL 18 instances named auth_test |
| Production | Real Firebase, HTTPS API | Production Admin SDK credentials and isolated production database |

## How isolation works

- The CLI reads firebase.json in a temporary workspace. Reserve loopback ports 9099, 4400, 4500, 18080 and 18081. Startup fails on a conflict. Test services listen locally. Use a trusted emulator because emulator authentication tokens are unsigned.
- The runner creates a fresh Docker container with a random password and a loopback port. Only this instance receives migrations and synthetic writes. Database settings are removed before Flutter runs.
- The test-only Nest entry point in backend/test/server.ts requires NODE_ENV=test, FIREBASE_PROJECT_ID=demo-pidental-test, FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 and the local auth_test database. It is excluded from the production build. The normal server refuses emulator configuration. Never add these settings to a development or production .env.
- The runner signs in through the emulator's Google provider using synthetic claims. Each stable subject maps to an address under example.test. Initial sign-in grants nothing. Explicit test-only setup follows, with no patient records. Repeating sign-in within a run reuses the same profile. UUIDs are fresh on each isolated run.
- The Android build uses a temporary copy with synthetic Google Services metadata and a separate application ID. Integration tests require the demo project and debug API origin. Use the runner instead of invoking flutter test on the device directly. It builds integration APKs, verifies the actual package name with Android SDK aapt before each adb install, and compares the development installation path before and after cleanup. Only the chooser is substituted. Firebase issues the token, Nest verifies it, and the app retrieves the profile through its normal repository. ADB stops and restarts the test process without clearing storage, then the test signs out and switches identities. The runner checks app-scoped logs and backend status codes. It removes its own test APK and container and stops its own services. A pre-existing test package blocks the run.
- Commands, boot, service readiness and Android test phases have deadlines. A failure exits nonzero. Inspect the printed failing phase, check Docker, SDK paths, free ports and available disk space, then rerun. Do not publish raw SDK logs or tokens.

## Extending coverage

Add backend unit and HTTP cases to backend/test/*.spec.ts and Flutter unit or widget tests under test/. Register additional device workflows in scripts/android_runner.py and their checks in scripts/test_all.py. Keep test sign-in code under integration_test/. Never add test routes to the API. Use the [manual Google smoke test](../README.md#verify-authentication) separately for changes to OAuth configuration, native sign-in or real provider behavior. A passing emulator suite does not verify the real account chooser.

## v0.3.0 role fixtures

The runner provisions ten synthetic Google identities with the domain example.test. Local parts are admin, doctor, receptionist, assistant, patient, unassigned, multi, both, inactive and outside. The initial account checks run before grants. The primary clinic uses the setup command twice for idempotence. The isolated test runner creates Clinic B for outside. Multi has DOCTOR and PATIENT, both has a different role in each clinic, and inactive exercises suspension and revocation.

scripts/role_checks.py drives the guarded HTTP endpoints, including negative and concurrent cases. Android tests exercise all role homes, access denial, switching, member search and confirmed grant and revoke. Use scripts/test-all.sh. No account selection or external bootstrap is needed.

## v0.4.0 patient verification

Run `./scripts/test-all.sh` without a development database or live Google login. scripts/patient_checks.py exercises concurrent creation and conflicting edits, scope and role denials, projection limits, shared contacts, advisory duplicate detection, search, pagination, archive, restoration and audit. The runner checks account counts and per-result search audit records in its own temporary PostgreSQL container.

integration_test/patient_test.dart runs as the isolated debug package after role checks. It uses the synthetic receptionist to register, edit, search and confirm a second profile on one phone. Admin archives and restores, then checks history. Doctor and assistant receive read-only screens. Patient and unassigned identities test denied routes and API requests. The outside administrator verifies isolation both through search and direct identifiers. Widget tests also cover loading, retries, unsaved changes, role revocation, clinic switching and logout.

## v0.5.0 patient linking

Run `./scripts/test-all.sh`. The runner supplies a random server-only HMAC key to the isolated API. scripts/access_checks.py exercises restrictions, identity handling, duplicate suppression, concurrency, multi-profile grants, cross-clinic denials, suspension, withdrawal and audit against real HTTP and PostgreSQL. backend/test/access.integration.ts injects a grant constraint for one synthetic request in disposable auth_test and verifies rollback. The full Flutter suite includes `test/access_test.dart` for form, repository, routing, review and selection tests.

integration_test/access_test.dart uses a fresh synthetic family account, staff and an outside administrator. The isolated Android process drives submission, approval, rejection and revocation through the authenticated repository, opens and switches profiles through the Vietnamese UI, then checks denied reads and review attempts. The runner captures a temporary synthetic family PNG while the automated package is in front. Never use live patient data in tests or screenshots.

## Dental service catalog · v0.6.0

Use `flutter test --reporter failures-only test/services_test.dart` or the focused Node steps above with `dist/tests/test/catalog.spec.js`. Run `./scripts/test-all.sh` for the complete release. scripts/catalog_checks.py covers two clinics, denied scopes, duplicate submissions, concurrency, four synthetic services, price snapshots, category lifecycle and audit. backend/test/catalog.integration.ts forces price and audit failures only in disposable auth_test and checks rollback.

integration_test/services_test.dart uses the isolated Android package and existing Firebase Auth Emulator fixtures. Doctor creates and reprices, Admin archives and restores, Receptionist and Assistant filter and attempt denied writes, Patient tests direct routing and an outside Admin tests isolation. The runner captures a temporary synthetic catalog screenshot and checks process logs and cleanup. No manual Google selection or development fixtures are needed.

## Doctor schedule checks · v0.7.0

After generation and test compilation in backend, run `TZ=America/New_York node --test dist/tests/test/schedule.spec.js`. From the root use `flutter test --reporter failures-only test/schedule_test.dart`. Release evidence requires `./scripts/test-all.sh`. Its isolated Auth Emulator and PostgreSQL scenarios include two clinics, concurrent template and exception writes, role removal, exact slot counts and an injected audit failure. The isolated Android package runs schedule workflows after the catalog. If the emulator uses the clinic zone the runner temporarily selects America/New_York and restores the original zone in a finally block. Only synthetic accounts are used.

## Appointment checks · v0.8.0

After backend test compilation run `node --test dist/tests/test/appointment.spec.js` from backend. Run `flutter test --reporter failures-only test/booking_test.dart` from the root. Use `./scripts/test-all.sh` for release evidence. After schedule tests, scripts/appointment_checks.py uses real authenticated requests in two synthetic clinics and independent concurrent transactions. It races 09:00–09:30 against 09:15–09:45 and also races unequal durations at 16:00 and 16:15. Keep 15:00–15:45 free for the rollback test, which starts six hours after the first winning reservation. Additional cases cover patient conflicts across doctors, adjacency, schedule changes, scoped replay, grants, archival and estimates. The isolated appointment integration test forces audit failure and verifies atomic rollback and retry.

The runner installs integration_test/booking_test.dart only in the isolated Android package. HTTP and device booking tests share the synthetic booking-owner identity. Keep it separate from the unassigned account whose link quota is exhausted by the access tests. It checks self and child bookings, another client's competing reservation, refreshed times, receptionist guest booking, assigned Doctor reads, missing grants and denial of both catalog access and booking after self-access ends. The runner verifies exact mobile booking counts and absence of guest grants in auth_test. Screenshots are temporary synthetic captures. No development fixtures or provider interaction are needed.

## Appointment management · v0.9.0

For focused work run `flutter test --reporter failures-only test/management_test.dart test/booking_test.dart`. In backend run `npm run test:compile` after generation and `node --test dist/tests/test/lifecycle.spec.js dist/tests/test/api.e2e.spec.js`. Use `./scripts/test-all.sh` for release evidence.

The isolated server reads BookingClock from a private runner file. The runner advances the Vietnam day clock from 06:00 to noon to cover expired bookings without waiting. The production build includes no clock control. The disposable PostgreSQL stack verifies legacy populated upgrade, immutable events, forced audit rollback, private timelines, authenticated races and walk-in duplicates. PI_BOOKING_OK requires the existing booking flows plus a contested personal move, family cancellation, receptionist confirmation, check-in, rejection, no-show, walk-in and void, assigned doctor completion, history and access denials. The isolated package uses synthetic accounts only.

## Daily operations · v0.10.0

For focused development run `npm run test:compile && node --test dist/tests/test/daily.spec.js` in backend after Prisma generation. From the root run `flutter test --reporter failures-only test/daily_test.dart test/booking_test.dart`. Only `./scripts/test-all.sh` is release evidence. It provisions disposable PostgreSQL and Auth Emulator identities, exercises cross-source HTTP races in scripts/appointment_checks.py and checks immutable events and forced rollback in backend/test/appointment.integration.ts. The booking Android phase runs dashboard, mixed queue, assignment changes, unassignment, refresh, conflict and ownership checks under the isolated package and server clock. It sends one delayed invalid date to NestJS to verify loading, retained data and retry. A separate client registers an arrival while the dashboard is visible to verify the 30-second poll. Never point the integration fixtures at development. No production Google interaction is needed.

## Clinical checks

After Prisma generation use `npm run test:compile && node --test dist/tests/test/clinical.spec.js` in backend and `flutter test --reporter failures-only test/clinical_test.dart` from the root. The full runner invokes scripts/clinical_checks.py inside the synthetic appointment fixture. It exercises real concurrent HTTP requests, SQL protections, snapshot isolation, rollback and populated upgrade. The Android booking phase uses the separate test package for scheduled and walk-in records, reopening, signing, post-completion addition and access denials. Run only through ./scripts/test-all.sh.

## Codex usage checks

**Permanent early stop from v0.22.1.** Above 5% and at or below 10% remaining, complete only small, safe tasks. If all remaining work requires substantial implementation, builds or regression, immediately finalize the checkpoint and handoff, preserve tracker history and return control to the operator. Report outstanding tasks, current usage and the expected reset time if known. Do not spend usage to reach 5%, stay in Working state waiting for a reset or repeatedly poll while idle. At or below 5%, mandatory SAFE_STOP takes precedence. All existing thresholds and required integrity checks remain unchanged.

Run `python3 -B scripts/check_codex_usage.py` for one JSON snapshot. Run `python3 -B scripts/test_check_codex_usage.py` for standard-library tests in disposable directories. The checker has no network calls or writes. It reads the unique JSONL rollout matching CODEX_THREAD_ID under ~/.codex/sessions and selects the latest complete token_count event in file order. It never prints the thread ID, file path, raw events or token counts. Missing, ambiguous or unreadable rollouts produce null metrics. Timestamps are UTC. An event older than 900 seconds, or dated in the future, cannot drive thresholds. This local freshness policy allows a five-minute margin over the normal ten-minute check interval.

For the observed Codex CLI 0.180.0 format, primary and secondary used_percent are consumed percentages for 300 and 10,080 minutes respectively. Subtract valid values from 100. Ignore a window after its recorded reset until fresh metadata arrives. A missing reset is unknown.

Context is a separate snapshot. Validate latest input plus output against the latest total and the delta between distinct cumulative totals. For a single snapshot the cumulative total must equal that request. Repeated identical accounting snapshots can carry updated limits. Cached input and reasoning are subsets. Divide unused context by model_context_window and multiply by 100. Neither cumulative billing nor last_token_usage alone establishes context. Missing or inconsistent accounting yields null. This reports the last recorded request, not an exact live count of unsent material.

Use the minimum of all valid percentages. The [session policy](../AGENTS.md#session-start-and-usage-checkpoints) defines thresholds and fallback. A successful process exit means the JSON was produced. Always inspect checkpoint_mode.

## Procedure checks

Run `flutter test --reporter failures-only test/procedures_test.dart` and, after backend test compilation, `node --test dist/tests/test/procedures.spec.js` in backend. The unattended runner invokes scripts/procedure_checks.py inside isolated clinical encounters. Duplicate creation exercises the physical snapshot columns, then edits, archived catalog history, signing races and SQL mutation attempts exercise the guards. The Android booking phase includes linked procedure entry, unresolved signing denial, completion, cancellation and signed review. Check PROGRESS.md for actual execution status.

## Treatment plans · v0.13.0

Use the focused commands above with `dist/tests/test/plans.spec.js` and `test/plans_test.dart`. The full gate invokes `scripts/plan_checks.py` within the disposable appointment fixtures. It exercises real owner checks, suspension and revocation, protected SQL rows, concurrent decisions, allocation races, signed visits and completion. Synthetic role changes are confined to the disposable database.

The isolated booking APK opens the Doctor examination, edits two phases, selects chart and diagnosis references, records acceptance, defers and resumes care, documents procedures, allocates explicit units, replaces the active revision and checks historical decisions. Refusal, cancellation and denials run before the booking success marker. Do not use development patient records for these scenarios.

### Patient treatment history

Run `python3 -B scripts/history_benchmark.py` from the repository root with Docker for the disposable [query plan fixture](DATABASE.md#history-query--v0140). The unattended runner checks synthetic clinical table digests, same-patient isolation, access loss between pages and signed snapshots. The isolated booking scenario must emit PI_HISTORY_OK and PI_BOOKING_OK. The first covers the Doctor history workflow. The second includes the subsequent account switches and denial checks. No manual Google login is involved.

## Adaptive Android

Use `./scripts/test-all.sh` for a fresh release gate. This includes the usage and orchestration tests. The following commands share the isolated runner.

```sh
./scripts/run_android_tests.sh --inventory
TARGET_EMULATORS=2 ./scripts/run_android_tests.sh --dry-run
TARGET_EMULATORS=1 ./scripts/run_android_tests.sh
TARGET_EMULATORS=2 ./scripts/run_android_tests.sh --groups services schedule
./scripts/run_android_tests.sh --benchmark
./scripts/run_android_tests.sh --resume RUN_ID
```

A focused run reports selected-only. Use the same group list for resume. Never run concurrent stacks on this host. The optional benchmark runs the same reviewed SAFE selection serially and then with two requested workers on fresh local stacks with the same locks and shared tool caches. It refuses to calculate speedup after fallback or source mismatch.

### Devices and resources

The supported profile is Apple Silicon macOS with Hypervisor.Framework. The wrapper resolves ANDROID_HOME, ANDROID_SDK_ROOT, android/local.properties then the conventional macOS location. Install command-line tools, emulator, platform and build tools. The runner prefers installed API 35 Google Play or Google APIs ARM64 images. If missing, sdkmanager requests only that Play image under existing licenses. A license failure requires SDK setup. The runner never accepts licenses.

ADB discovery ignores physical devices. Offline or unauthorized emulators inhibit launches to avoid collisions. Devices must pass boot, package manager, Play services and on-device HTTP checks. The isolated APK uses 10.0.2.2 directly for all three ports so no reverse rules are needed. All installs, launches, logs, captures and removals target an explicit serial. The development installation must stay unchanged. A preinstalled automated package blocks installation.

Running compatible emulators take priority over stopped definitions. Managed AVDs use PiDental_API35_N and the Pixel 6 profile. Other stopped definitions launch read-only. The runner checks an available console and ADB port pair, disables snapshots and audio and runs additional devices headless by default. It keeps runner-owned emulators for the active release, preserves definitions and leaves user-started emulators running.

Environment defaults live in scripts/android_devices.py. Boolean overrides use true or false.

| Setting | Default | Meaning |
| --- | --- | --- |
| TARGET_EMULATORS / MAX_PARALLEL_EMULATORS | 2 / 2 | Requested count and cap, hard ceiling two |
| EMULATOR_RAM_MB / EMULATOR_CPU_CORES | 2048 / 2 | Managed launch configuration |
| AUTO_CREATE_EMULATORS / AUTO_START_EMULATORS | true / true | Provision and launch missing devices |
| AUTO_SHARD_TESTS / AUTO_FALLBACK_TO_SERIAL | true / true | Enable independent workers and reduce concurrency when necessary |
| HEADLESS_ADDITIONAL_EMULATORS / KEEP_EMULATORS | true / true | Additional window policy and release-wide reuse |
| BOOT_TIMEOUT | 240 | Launch deadline in seconds. Use --timeout SECONDS for an Android phase override |

Before adding a worker and before dispatch, inspect pressure level, memory free percentage, paging growth, CPU and disk. Sample process RSS during Android work. A warning with stable paging and sufficient headroom allows evaluation. Critical pressure, low memory, heavy paging, low disk or saturation suppress new parallel work. Finish bounded in-flight work. No automatic retry of test failures.

The default target is two subject to resource and dependency checks. TARGET_EMULATORS=1 requests serial execution. After a transient spike the runner waits up to 30 seconds for two stable five-second windows. It uses prior healthy timings to schedule longer groups first.

### Release lifecycle

Keep the default KEEP_EMULATORS=true across focused batches, benchmarks and debugging. Use --debug-batch when investigating a recoverable failure and planning another batch. Failures still return nonzero. A new stack, APK workspace, device package cleanup and fixture isolation apply to every batch. Only the emulator process survives.

The local ownership record in .test-logs/android/owned.json stores the serial, AVD, process ID and start time. A process lock prevents overlapping runs. Reuse checks process identity, console ownership, AVD, boot, package manager and all three HTTP endpoints. A cached readiness check avoids a second boot wait on healthy devices. Never infer ownership from the AVD name alone.

The full gate closes owned devices at completion. Cancellation, terminal failure and usage stop also trigger cleanup. To end an active release between batches, including cancellation or safe-stop, run `./scripts/run_android_tests.sh --finish-release`. Stale PID or port evidence never authorizes a kill. A forced host shutdown or SIGKILL cannot run signal handlers. Inspect surviving resources before recovery. Set VERIFY_ANDROID_LIFECYCLE=true for an optional post-suite smoke check of persisted ownership and readiness without reinstalling APKs.

### Dependency barriers

The manifest in scripts/android_runner.py lists eight groups. Each group clears the verified automated package once after install. The auth relaunch keeps the first launch’s state. Registration is checked against integration_test. New entries are serial unless explicitly reviewed and included in SAFE.

| Group | Prerequisites and ownership |
| --- | --- |
| backend | Read both mobile Nest probes on the verified seed |
| auth_emulator | Own role changes and retain the synthetic patient login across two launches |
| patient | Stable roles, registration and patient audit |
| access | Stable roles, ordered after registration when both run, family grants and link quota |
| services | Stable roles, catalog and price changes |
| schedule | Stable roles, doctor calendar and local timezone with restoration |
| no_grant | Stable roles, receptionist lookup and unlinked synthetic account |
| booking | Own the original seed, clock, owner, appointment rollback, clinical records, procedures, plans, history and billing |

After the REST and rollback gates, pg_dump and pg_restore copy the synthetic seed into a separate disposable container. Booking alone uses port 18080 and advances its private clock. All other groups use 18081, an independent HMAC key and a read-only 06:00 clock. Both APIs enforce the original loopback auth_test guard. Provider claims on 9099 are shared and stable. Local sessions, membership writes, quotas, grants, clinic data and audit records are isolated between stacks. No group deletes provider accounts or revokes provider tokens. Runtime checks cover both API logs, the second clock and absence of the Booking service in the copy.

The planner joins conflicting read/write sets in manifest order, then assigns the longest estimated component to the least loaded device. Full runs serialize the role-dependent groups on one device while the other runs Booking. In focused runs services and schedule can overlap without a role writer. The backend probe is independent. A successful non-reused group duration includes digest, install, setup and scenario time. Use the latest valid observation or manifest estimate. An unreviewed entry forces serial execution. The release requires a fresh pass for every registered group.

Build each Dart entrypoint once in a private workspace with serial Gradle invocations. Retain distinct APKs through installation, verify application ID with aapt and recheck SHA-256 before use. There is no cross-run APK cache. The normal debug build remains a release check. APKs, screenshots, synthetic service logs and database are temporary.

### Evidence and recovery

Read .test-logs/android/RUN_ID/result.json and the individual group JSON files. They contain timings, assignments, status, APK hashes and resource samples. Never copy raw device, auth or server output. Review failures before a fresh run. A failed group stays failed and a missing group prevents full success. Use Ctrl-C or TERM for graceful interruption. Resume only a cleanly interrupted run with the same inputs, toolchain and selection. A fresh stack recreates fixtures. Completed independent evidence can be reused, incomplete groups restart from the beginning. A release always runs fresh. After a hard kill inspect live devices, package ownership and service ports before restarting. Never remove an unidentified package, container or process.

## Payment checks

The full suite invokes backend/verification/payments.mjs after the API build. It provisions its own disposable PostgreSQL 18 instance, replays through invoices, populates records through the billing service, applies the payment migration, compares snapshots and exercises the real controllers and database concurrently. It does not accept an external database URL. The booking group checks REST denials and procedure-backed upgrades on a private copy of synthetic data. PI_PAYMENTS_OK is required in addition to PI_HISTORY_OK and PI_BILLING_OK. Never split dependent financial steps across workers. The Android scenario includes multiple staff sign-ins and has a 900-second deadline.

## Release execution

From the repository root use `python3 -B scripts/release_tracker.py` with the following arguments. The .release-tracking directory holds one locked, append-only UTC JSONL per release and a local active pointer. Preserve this directory on resume. Only reviewed versioned final Markdown is eligible for Git in that directory.

- Use `init vX.Y.Z` once, or `resume` on a new session, before preflight. Both invoke the usage checker. Use `checkpoint` or the normal checker at mandatory boundaries.
- Use `start repository` and `finish ID` with the returned ID. Choose from CATEGORIES in the script. Separate analysis, decisions, database design/schema/migration, backend and Flutter implementation, investigation, fixes, verification, documentation and review. Close work before starting approval, user or external waits. Finish unsuccessful phases with `--status FAIL` or INTERRUPTED.
- Use `run backend-tests --scope targeted --reason fix -- COMMAND ...` for focused commands. Use the proper category for each command including builds, migration, post-migration and commit. The wrapper streams output and retains numeric summaries only. Use `RELEASE_REASON=fix` (or retry, environment, regression, resume) on reruns. Test-all and the adaptive runner instrument their own steps. A resumed pass reuses evidence, not an APK. Runtime overlap counts distinct devices during actual scenario launches. Global stack setup and teardown appear separately from Android dispatch and pool cleanup.
- At limits record the unfinished step in progress and handoff, close measurable phases and use `interrupt --reason usage` (otherwise session). Each event is flushed immediately. Resume invalidates unmatched starts without crediting the gap. Never retry a migration without inspecting actual state.
- Stage A. Use `report` for checkpoints and after all acceptance gates pass. Inspect docs/releases/vX.Y.Z-execution-report.md, progress, changelog and the staged implementation. Scan for credentials, personal data and unnecessary host details. Verify ignore rules with git check-ignore --no-index. Time the local release commit via `run commit -- git commit ...` and record HEAD and completion UTC.
- Stage B. Time owned resource cleanup via `run cleanup -- ./scripts/run_android_tests.sh --finish-release`. Use `complete --migration none` or verified as applicable and then `report`. Review .release-tracking/vX.Y.Z-final.md for sanitization, implementation hash, timing, cleanup and limitations. Stage that file alone by exact path. Review cached diff and usage before the separate local docs(release) commit. Confirm both report paths tracked, status clean and raw journals, lock, pointer, logs and temporary files ignored. Report Stage B hash, actual finalization duration and full observed elapsed time after commit. Never embed a report's own commit hash or amend for timing. This policy applies without further approval.

### Lightweight status

Run `python3 -B scripts/release_status.py --release v0.22.1` with the desired release. The snapshot reads the named journal and release ledger, independent of the active pointer. Add `--watch` for an in-place five-second terminal refresh. Ctrl+C exits only the foreground status command. Redirected output stays a single snapshot. It exits at interruption or completion. After Stage B take a new snapshot. The canonical Markdown addition in local Git marks Stage B. No usage checker, external service or background process runs from this command.

Progress is the completed fraction of explicit evidence rows plus the two local commits, not a percentage of elapsed work. Use the exact three-column ledger format in v0.22.1. A missing or ambiguous ledger yields UNKNOWN. Usage is the last recorded sample, never a substitute for a fresh safety check. For a running full regression, the range uses the minimum and maximum of one last passing full duration per earlier completed release on the same host without recorded clock discrepancies. Subtract elapsed time, flooring at zero. The overall ETA uses the execution plan in the same specification. Use the five-column table in v0.22.1. Give each row a numeric wave, short title, tracker key, fallback planning minutes (low-high or ?), and state. Separate waves run sequentially. For each wave take the maximum lower and upper endpoints independently. Avoid listing constituent Android, Web or backup steps twice when a parent duration includes them.

Use regression for the full run, targeted for focused verification, commit for Stage A including backup, final for the interval from tracker completion through Stage B, and manual for other work. AUTO closes on comparable PASS, OPEN requires a milestone update to DONE. Reopen changed scope and add a new row for a newly required retry. Allow for failed-run cleanup, review, rechecks and report preparation. Stage A and B history predating mandatory backup is excluded. Same-host ranges require at least two completed releases. Final timestamps use the first addition of the local canonical file in Git. Manual ranges are planning estimates. No task is timed twice. Unmeasured waits, exhausted upper bounds or unspecified ranges prevent a complete ETA. The known range excludes those tasks. Confidence is LOW for fallback ranges, blockers or missing estimates, MEDIUM for fewer than five observations or historical spread over 50%, otherwise HIGH. The range is a planning aid, never release evidence. Run `python3 -B scripts/test_release_status.py` after status changes.

### Workflow registration

Register stable IDs, prerequisites, owned fixtures, accounts, clocks, shared reads, exclusive writes, estimated costs and concurrency eligibility before running new tests. Default unknown workflows to serial. Keep integrated assertions where real transitions matter. Prefer independent scenarios over extending booking. Preserve security, integrity and end-to-end checks. Use only successful comparable measurements for scheduling. Routine safe registration needs no owner approval.

### v0.17 report verification

The regular gate runs backend/test/report.spec.ts and backend/verification/payments.mjs, which invokes reports.mjs only in its disposable PostgreSQL instance. B splits 300,000 into 200,000 and 100,000 allocations before fully reversing the latter, as required by the ledger. C reverses an entire erroneous 300,000 posting. D and E check current balances on historical dates. G checks the day-one work cutoff, day-two issue and day-three receipt independently, then the cancellation and replacement. scripts/report_checks.py verifies real HTTP projections after the billing fixtures. Run the ordered booking group through the adaptive runner for clinical, invoice, compensation, dashboard and denied-role Android scenarios. Also run no_grant for the unlinked role. It must emit PI_REPORTS_OK and PI_NO_GRANT_OK. See the [coverage map](releases/v0.17.1-coverage.md).

### Canonical release summary

Every PiDental release must preserve its complete substantive final console completion summary in the committed canonical file .release-tracking/vX.Y.Z-final.md. Apply [the permanent A–Q contract](RELEASE_REPORTING.md) before both stages. Keep the detailed pre-commit technical report. Use reviewed owner notes and the same tracker events, validate the resulting report, then present its content with post-commit metadata. No new tracker or test replay for documentation.

### v0.18 report sharing

See [workflow and fixture ownership](releases/v0.18.md#native-lifecycle-and-verification). For focused development run `./scripts/run_android_tests.sh --debug-batch --groups sharing`. The first cold launch must emit PI_SHARE_LOGIN_OK. The restored process must pass both MIME and chooser checks, handle all package-scoped VIEW events, and emit PI_SHARING_OK. The native probe and sink are added only to the disposable project. Never select a recipient.

### Notification PostgreSQL checks

After the Nest build, run `bash scripts/notifications/verify.sh` at the repository root. The release runner uses its private copy. A disposable PostgreSQL 18 container on loopback receives migrations and an isolated synthetic fixture before the notification upgrade. SQL checks defaults, personal replacements and invalidation. The Node harness exercises Prisma, controller methods and concurrent processing with a deterministic provider. No real push or persistent database is involved.

Run `TARGET_EMULATORS=2 ./scripts/run_android_tests.sh --debug-batch --groups notifications` for targeted device checks. The runner seeds only its private mobile copy, authenticates separate synthetic users and installs a disposable probe. It substitutes a synthetic registration token, grants POST_NOTIFICATIONS for the first launch and revokes it for the next. PI_NOTICE_BACKGROUND_OK requires a stopped activity and an active notification with a content intent in the access channel. PI_NOTICE_LOGIN_OK verifies a warm PendingIntent. PI_NOTICES_OK covers a restarted app with test-supplied cold intent extras and an expired session. These checks do not establish live FCM receipt. Never reuse the development installation or any real account as a test recipient.

## Staff administration · v0.19.1

Install backend and admin-web dependencies with npm ci --ignore-scripts in each folder and build backend. From admin-web run npm run build and npm test with Docker and bundled Playwright Chromium and WebKit available. The external Playwright harness uses an isolated loopback Vite server, a Nest test module, an ephemeral database and separate browser contexts. Only the harness substitutes the Google result. It never uses Development credentials. Run node verification/staff.mjs from backend for transactional HTTP tests. Real provider testing follows the [manual procedure](releases/v0.19.1.md#genuine-google-uat).

The full suite includes Web build and isolated browsers before adaptive Android. The independent staff workflow owns STAFFTEST, cross-prefixed accounts, staff grants and Web sessions in the disposable mobile snapshot. It relies on the existing emulator and fixed scheduling clock. Authentication uses current token time. Web API fixtures verify canonical IDs before launch. Android switches synthetic accounts, checks active ADMIN, DOCTOR and RECEPTIONIST, pending and paused staff, first and returning Google identities. No shared resets. The initial scheduling weight is 38 seconds. Preserve the existing membership and notification flows. Never use the Web test harness against Neon.

For v0.19.1 local finalization alone, successful real Google authentication is **NOT RUN — deferred to mandatory UAT** by explicit owner decision under section 39. Account holder interaction is required. The Development popup and cancellation succeeded. Complete the [ten v0.21.0 provider checks](releases/v0.21.md) before production. All automated assertions and the permanent manual policy remain in force.

### Staff browser matrix

After building backend locally, run `python3 -B scripts/run_web_tests.py` or select `--device desktop|mobile|tablet` and/or `--engine chromium|webkit`. The full release runner uses a clean build in its private workspace. Workflow staff-{device}-{engine} owns a disposable PostgreSQL instance, random test credentials and MFA key, Vite and browser contexts. Each workflow replays the upgrade and writes identity, policy and session fixtures. Exclusive test Origin 127.0.0.1:5173 requires serial dispatch even with TARGET_WEB_WORKERS=2. Desktop and mobile use bundled Playwright Chromium and WebKit, tablet uses WebKit. Never select an installed personal browser. Physical verification remains outstanding.

## v0.22.0 supplemental gates

Use the active tracker wrapper on commands below. Never run them on a shared external database. Anonymous test container mounts are disposable. Check available memory and port 5173 before browser testing.

- Run node --test backend/verification/neon-*.test.mjs in the backend working directory with the path adjusted to verification/neon-*.test.mjs. No live provisioning. Run bash scripts/rehearse_grants.sh and bash scripts/container_probe.sh. Runtime-grants SQL is a fixture only. Use the existing release runner to exercise staff verification under the restricted role.
- Run python3 -B scripts/test_backup.py, node --test scripts/recovery.test.mjs and python3 -B scripts/restore_fixture.py. The last requires macOS encrypted disk image support. These gates cannot accept actual backup or restoration.
- Run python3 -B scripts/test_flavors.py. Check certificate fingerprints against inventory. Real signing recovery uses separately approved operator access only.
- Follow [scanner and Azure reproduction](releases/v0.22.0.md#supply-chain-reproduction). Keep generated inventories in ignored local evidence. Check current configuration with the production Web build in an isolated output directory. See [performance](FINOPS.md) for sampling.

### Credential automation

Test offline using python3 -B scripts/test_backup_credentials.py. Actual operator-authorized local releases use python3 -B scripts/release_tracker.py run commit -- git commit ... for Stage A. This ensures a versioned backup and rechecks it on retry. Never run this gate in PR jobs. For separately approved credential changes invoke the reviewed no-argument local updater through python3 -B scripts/release_tracker.py run credential-change -- PATH_TO_APPROVED_UPDATER. Supply no secrets in arguments or output. The hook checks custody even on failure. Reconcile before retry. Manual edits outside this wrapper require immediate backup. See MACHINE_RECOVERY.md for remote status and restoration.

## Automated UI audit

Use the permanent UI gate in [AGENTS.md](../AGENTS.md) on all UI changes. Run python3 -B scripts/test_ui_audit.py and inspect scripts/ui_audit/inventory.py against router loops, widget classes, state enums, React areas and variants, native dialogs and role rules. Add new conditional screens and probes when adding UI. Inventory counts unique registered routes, embedded functional views and individual dialog definitions. A shared panel is one entry across callers. Roles and states are dimensions, not extra screens. Review authorization separately against PERMISSIONS.md.

Set PI_UI_AUDIT=1 for the applicable isolated adaptive runner. For full coverage use PI_UI_AUDIT=1 TARGET_EMULATORS=2 TARGET_WEB_WORKERS=2 scripts/test-all.sh. The runner assigns PI_UI_BATCH from its fresh Android evidence ID. For a proven Web-only change use a new lowercase alphanumeric PI_UI_BATCH with PI_UI_AUDIT=1 and scripts/test-all.sh --web-only. Keep the release-specific emulator cap and actual serial Web fallback. No additional stacks in parallel. Within the existing synthetic workflows a disposable Flutter copy records controls, scroll containers, geometry, states and rendered frames. Only the debug automated package is eligible for extraction before cleanup. Web markers are injected by the isolated Vite fixture. Playwright inspects layout and computed style without persisting text or form values. Web security, credential, OTP and recovery surfaces are measurement-only. Native confirmations expose call site only. Do not enable trace/video or attach to personal browsers.

Generate python3 -B -m scripts.ui_audit.report BATCH_ID and open the ignored .test-logs/ui-audit/BATCH_ID/index.html locally. Use --comparisons only for the matching v0.22.1 gallery on the capture host. Retain a fresh directory per attempt. Inspect inventory.json for source exceptions and unmatched identifiers. Compare baseline and final screenshots of changed workflows, then test geometry, focus, field retention, target size, zoom, keyboard and bottom actions, pattern, contrast, clipping, scroll and disabled or read-only behavior. Record explicit corrections and rechecks.

PASS requires measurements and a screenshot from the same non-loading sample with controls. A modal sample never certifies the route underneath. Web also needs measured controls in all five profiles. Native Web confirmations remain outside the page layout even when an isolated journey verifies cancellation. Never use an authenticated browser to fill these gaps. FAIL indicates a direct violation. NEEDS REVIEW includes heuristic warnings, incomplete profiles, native dialogs, withheld frames and transitions. NOT VERIFIED means no matching sample. Report both visited and verified percentages over the full inventory, with source checks separate. Record unobserved roles, states and branches without guessing. Investigate all flags and fix reproducible defects at their source. Keep evidence, unresolved limitations and any release blocker in PROGRESS.md. Do not count isolated source matches or interrupted batches as passes.
