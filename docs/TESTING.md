# Unattended Android verification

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

Install Python 3.9+, a supported Node.js version (24.11+ LTS or 26), npm, Flutter, JDK 17, Android SDK with adb and emulator, and start Docker. Set ANDROID_HOME or ANDROID_SDK_ROOT outside the default macOS SDK location. Provide at least one existing Android virtual device. The script prefers a running emulator, otherwise launches PiDentalGoogle or another existing AVD with its window visible. It never creates or shuts down an AVD. Close conflicting test stacks yourself. The runner does not use a physical device.

The runner generates Prisma once in the isolated backend and shares it across lint, build and tests. Standalone npm commands still generate their own client. Node's full counters remain captured to reject skipped or incomplete runs. Flutter resolves dependencies once per workspace and uses failures-only reporting with a checked success count. Each Android entry point still gets its own build. The second migration deploy checks repeatability.

The runner installs the locked Firebase CLI and backend packages in a private temporary directory. No firebase login, global CLI, Android Google account, development .env or service account is required. Dependency downloads and Docker may require internet access. Do not run concurrent suites on the same host.

| Environment | Android and Auth | NestJS and PostgreSQL |
| --- | --- | --- |
| Development | Normal package, real Google sign-in in development Firebase | Host 8080 and development Neon |
| Automated | Debug package ending in .automated, demo-pidental-test, 10.0.2.2 port 9099 | Host 18080, disposable PostgreSQL 17 database auth_test |
| Production | Real Firebase, HTTPS API | Production Admin SDK credentials and isolated production database |

## How isolation works

- The CLI reads firebase.json in a temporary workspace. Reserve loopback ports 9099, 4400, 4500 and 18080. Startup fails on a conflict. Test services listen locally. Use a trusted emulator because emulator authentication tokens are unsigned.
- The runner creates a fresh Docker container with a random password and a loopback port. Only this instance receives migrations and synthetic writes. Database settings are removed before Flutter runs.
- The test-only Nest entry point in backend/test/server.ts requires NODE_ENV=test, FIREBASE_PROJECT_ID=demo-pidental-test, FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 and the local auth_test database. It is excluded from the production build. The normal server refuses emulator configuration. Never add these settings to a development or production .env.
- The runner signs in through the emulator's Google provider using synthetic claims. Each stable subject maps to an address under example.test. Initial sign-in grants nothing. Explicit test-only setup follows, with no patient records. Repeating sign-in within a run reuses the same profile. UUIDs are fresh on each isolated run.
- The Android build uses a temporary copy with synthetic Google Services metadata and a separate application ID. Integration tests require the demo project and debug API origin. Use the runner instead of invoking flutter test on the device directly. It builds integration APKs, verifies the actual package name with Android SDK aapt before each adb install, and compares the development installation path before and after cleanup. Only the chooser is substituted. Firebase issues the token, Nest verifies it, and the app retrieves the profile through its normal repository. ADB stops and restarts the test process without clearing storage, then the test signs out and switches identities. The runner checks app-scoped logs and backend status codes. It removes its own test APK and container and stops its own services. A pre-existing test package blocks the run.
- Commands, boot, service readiness and Android test phases have deadlines. A failure exits nonzero. Inspect the printed failing phase, check Docker, SDK paths, free ports and available disk space, then rerun. Do not publish raw SDK logs or tokens.

## Extending coverage

Add backend unit and HTTP cases to backend/test/*.spec.ts and Flutter unit or widget tests under test/. Register additional device workflows explicitly in scripts/test_all.py. Keep test sign-in code under integration_test/. Never add test routes to the API. Use the [manual Google smoke test](../README.md#verify-authentication) separately for changes to OAuth configuration, native sign-in or real provider behavior. A passing emulator suite does not verify the real account chooser.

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
