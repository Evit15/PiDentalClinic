# Dental Clinic Management System

## Session start and usage checkpoints

These rules apply from v0.11.0 onward, including maintenance and resumes. At the start of every session read AGENTS.md, [progress](PROGRESS.md), [the current handoff](docs/SESSION_HANDOFF.md) and [the infrastructure inventory](docs/INFRASTRUCTURE.md). Run `python3 -B scripts/check_codex_usage.py` from the repository root. Check `git status -sb`, `git log -1 --oneline` and any relevant active work against the handoff. Follow the preflight below. Resume at the first unfinished authorized task. Preserve unrelated changes and investigate discrepancies before relying on prior state. If the release is complete, wait for explicit scope.

Run the same checker automatically after every implementation milestone and completed test batch, before and after each long operation and each migration, before final release verification and immediately before the final commit. During active work, also check about every ten minutes when practical, including at safe polling points. One check can cover coincident boundaries. No daemon is needed. Keep the operation's exit status separate. Never let a usage check delay required integrity verification.

Apply the most restrictive matching row to the lowest valid remaining percentage. Use the JSON mode without rounding. Missing individual values are unknown. If coverage is partial, keep continuous milestone checkpoints alongside any stricter mode.

| Remaining | Mode | Required action |
| --- | --- | --- |
| Above 20% | NORMAL | Continue with milestone checkpoints. |
| At most 20% | CHECKPOINT_FREQUENT | Update progress and handoff after every meaningful task. Minimize context and output. |
| At most 10% | HANDOFF_PREPARATION | Also save evidence and exact continuation steps now. Start no large tasks or persistent migrations. |
| At most 5% | SAFE_STOP | Start no new implementation. Prioritize completing database integrity verification. Preserve valid changes, persist progress and handoff, then stop safely. |
| Stale or no valid metrics | MILESTONE_FALLBACK | Continue checkpointing at each meaningful milestone. Never infer available headroom. |


**Permanent early stop from v0.22.1.** Above 5% and at or below 10% remaining, complete only small, safe tasks. If all remaining work requires substantial implementation, builds or regression, immediately finalize the checkpoint and handoff, preserve tracker history and return control to the operator. Report outstanding tasks, current usage and the expected reset time if known. Do not spend usage to reach 5%, stay in Working state waiting for a reset or repeatedly poll while idle. At or below 5%, mandatory SAFE_STOP takes precedence. All existing thresholds and required integrity checks remain unchanged.

At each checkpoint keep PROGRESS.md as the evidence record and docs/SESSION_HANDOFF.md as the short resume pointer. Capture completed scope, current acceptance gates, results and blockers, working tree and staged changes, service and emulator state, migration ID, approval and actual database status, and the exact next action. Link to docs/INFRASTRUCTURE.md for configuration. Maintain these rules and the inventory when policy or confirmed infrastructure changes. Never store credentials, patient data, raw session content or logs. Metadata may lag and a hard limit can arrive before a final save. Checkpoint proactively, including before risky work.

Reuse valid evidence. Do not repeat completed work, applied migrations or passed tests unless inputs or environment changed, evidence is incomplete, or final release verification requires it. After any migration interruption inspect actual state before deciding what remains. Run `python3 -B scripts/test_check_codex_usage.py` when changing the checker and during future release verification. See [usage accounting](docs/TESTING.md#codex-usage-checks).

## Permanent operator-assisted external console access

Never automatically open, control or inspect Chrome or any personal browser. Never use macOS Accessibility, AppleScript, browser automation, remote debugging, existing browser sessions or cookies to access authenticated external management portals. Do not retry personal browser access or request browser automation permissions. This applies to Firebase, Neon, Google Cloud and every other authenticated external console.

Use already authorized CLI, API or MCP tools within their approved scope. Automated Playwright tests against isolated PiDental test environments remain permitted. Keep those tests separate from personal browser profiles and external management portals.

When console information is needed, consolidate related checks. Explain what is missing and why, provide direct console URLs and precise navigation, list fields to inspect and specify the minimum safe reply or sanitized screenshot. Warn against sharing secrets, credentials, personal or patient information. Wait for the operator's response before dependent work. Continue safe independent tasks. For any approved manual change, guide the operator step by step, identify the exact target and verification steps, and leave all console interaction to the operator. Evidence never implies authorization. Preserve separate approval boundaries for external changes, migration, initialization, signing and deployment.

## Release and resume preflight

At the beginning of every release and resume session read [the infrastructure inventory](docs/INFRASTRUCTURE.md). Follow its target, recovery and migration checks. Automatically verify both connections and use authenticated read-only Neon API, CLI or MCP when available. Reuse the documented configuration for routine development, inspection, testing and release continuation. If management access is unavailable, record recovery as not independently verified and continue non-destructive work without asking again. Require fresh recovery evidence only for operations that depend on recovery, including persistent migrations and database recovery. Ask only for missing required evidence, discrepancies or required authorization. Historical retention is never current recovery proof. Each new persistent migration requires separate explicit approval.

## Neon role credentials

Follow [Neon credential binding](docs/INFRASTRUCTURE.md#neon-credential-binding). Neon rejects pre-hashed role passwords at COMMIT, including client-generated SCRAM verifiers, MD5 and psql password hashing. Never supply these through any provisioning path. Require server-side SCRAM-SHA-256, verified TLS, hidden input, parameter binding, static client SQL, and a fresh logging, monitoring and provider visibility review before credentials enter SQL. Do not relax settings or clear logs or statistics. Never store or print secrets or verifier material. Test the provider contract separately from disposable PostgreSQL storage, transaction and login tests. Only live authorized Neon evidence can close provider acceptance. Preserve consumed approvals and require distinct explicit approval for each further Production write attempt.

## PostgreSQL major-version consistency

PostgreSQL 18 is approved. Use [the single PostgreSQL major standard](docs/INFRASTRUCTURE.md#postgresql-major-standard) for DEV, PROD, local Docker, integration, migration replay, integrity, concurrency, role acceptance and future CI. Check actual server_version_num alongside endpoint identity on every resume and before and after each persistent migration. Compare every database lane with the approved major. Record drift or unknowns, block persistent migrations, role writes and activation until resolved, and continue safe read-only and isolated work. Never silently adopt a server, image or provider default. An embedded engine of a different major is supplemental only.

Require explicit operator approval for changing the standard and separate approval for any persistent upgrade, replacement, transfer, cutover or retirement. Review driver, Prisma, extensions, roles, schema, trigger, constraint, backup and restoration compatibility, rollback and cost. Require same-major isolated replay, populated upgrades, integrity, concurrency, authorization, rollback and affected end-to-end regression. Record actual versions, recovery evidence and exceptions in the inventory and handoff. Preserve previous results as historical evidence only for their tested versions.

## Product

- Build clinic management software. It must not replace an official electronic medical record system.
- Support five roles — Admin, Doctor, Receptionist, Assistant, and Patient.

## Platform strategy

- Target Android first, Web second, and iOS last.
- Use Flutter and keep business logic platform-independent.
- Do not implement Web or iOS features until explicitly requested.

## Technology stack

- Use Flutter and Dart with Riverpod for state management and GoRouter for navigation.
- Keep Flutter at the repository root. Use one Docker-compatible NestJS TypeScript modular monolith under backend/ with REST and OpenAPI. Target Google Cloud Run later.
- Use Prisma ORM with portable PostgreSQL migrations. Use separate Neon PostgreSQL projects for Development and Production from v0.21.0. No Neon Auth, Neon Data API or provider-specific database features.
- Preserve the Android Google Services plugin, Firebase BoM and native Firebase initialization. Check for the ignored android/app/src/dev/google-services.json and matching applicationId before building. If missing, locate the file or report the prerequisite instead of removing Firebase.
- Use Firebase Authentication with Google first and phone OTP later. Verify Firebase ID tokens with the Firebase Admin SDK in NestJS. Use independent internal user UUIDs.
- Enforce RBAC, clinic isolation and resource permissions in the backend. Never trust client roles or clinic IDs. Flutter accesses business data only through REST.
- No Supabase dependencies in the target stack. No Redis or image upload.
- Defer Firebase Cloud Messaging, Firebase Crashlytics, Google Cloud Storage, Google Cloud Scheduler and Google Secret Manager to their approved phases. Do not provision paid infrastructure.

## Development rules

- Use a feature-first architecture. Keep implementations simple and maintainable.
- Use English for source code and Vietnamese for the initial UI.
- Store all database changes as version-controlled Prisma SQL migrations.
- Never expose database credentials, administrative credentials or backend secrets to Flutter.
- Never commit secrets or real patient data.
- Enforce authorization in NestJS on every protected operation.
- Ask for clarification when business requirements are ambiguous.
- Implement one release at a time. Target approximately five hours of development per independently testable session within a release.
- Do not implement future releases automatically.
- Run formatting, static analysis, and tests after implementation.
- Update CHANGELOG.md and PROGRESS.md after implementation.
- Do not deploy without explicit approval.

## Automatic local Git commits

Automatically create a local Git commit after successfully completing a release. No additional approval is required when all of the following conditions are met.

1. Confirm every release acceptance criterion is met. All required static analysis, unit tests, integration tests, build checks and runtime verification must pass.
2. Update `PROGRESS.md` and `CHANGELOG.md` before committing.
3. Review `git status` and `git diff`. Stage only changes related to the current release. Preserve unrelated user changes, including any already staged changes.
4. Review `git diff --cached` and confirm the intended commit contains only release changes. Exclude secrets, credentials, sensitive data, temporary files and build artifacts.
5. Use Conventional Commits and include the release version in the subject, for example `feat(auth): implement Firebase authentication (v0.2.0)`.

If any required verification fails or is blocked, do not commit. Fix issues within the current release scope and rerun verification. Report any unresolved blockers.

After committing, report the commit hash and message, verification results and remaining working tree status from `git status`. Keep the Android emulator and application running for manual verification when possible.

### Git restrictions

- Never run `git push` or force-push.
- Never amend an existing commit without explicit approval.
- Never create Git tags without explicit approval.
- Never merge branches without explicit approval.

## Permanent impact-based testing and approved Web campaign

Read the [approved decisions and execution boundaries](docs/releases/v0.20-campaign.md) and [permanent test selection policy](docs/TESTING.md#permanent-impact-based-testing). MASTER ALL-IN launched 2026-12-31. Resume the active tracker and latest handoff without another launch prompt. DEC-01–14 govern v0.20.0 through v0.20.5, including home-clinic Web business, restricted manual UAT deferral and sequential transitions only after both local stages. Stop at v0.20.5. Existing v0.19.1 limits describe the baseline until launch. Separate approvals remain mandatory.

DEC-11 permanently qualifies unconditional full-suite and platform instructions below. Require final impact evidence, all affected checks and escalation for uncertainty. Full milestone regression remains mandatory, including backend, Web, Android and cross-platform at v0.20.5. No Android builds, emulators or unrelated backend regression for proven Web-only work. Record reused and no-impact dispositions separately from executed passes. For v0.20.0–4 default to TARGET_EMULATORS=1 when required. At v0.20.5 target two if safe. Use TARGET_WEB_WORKERS=2 with serial fallback.

## Test selection and output

- During development, select changed test files or cases and affected dependencies. Start with the failing case after a fix. Expand to its module and any affected callers. Reuse passing results while their inputs and environment remain unchanged.
- Prefer `flutter test --reporter failures-only test/<file>_test.dart` and the focused Node commands in [testing](docs/TESTING.md). Never use filtered results as release evidence. Keep device tests in the isolated runner.
- Summarize counts, failures and blockers. Keep exit codes intact. Capture detailed diagnostics only when needed in ignored `.test-logs/`, inspect relevant lines and never retain credentials, real patient data or raw service logs.
- Once implementation is complete, run the full unattended suite once on final code. Its formatting, analysis, lint, build and test checks satisfy the equivalent commands below. Do not duplicate them. Also run any required checks outside the suite, including applicable development runtime, migration and provider checks. After a failure, fix and verify the failing case first. Rerun affected checks and obtain a complete green release run.

## Backend and Android runtime workflow

1. For backend or Android integration changes, check existing listeners and devices first. Keep backend/.env local and ignored. Never print connection strings, pass that file to Flutter, or include credentials in screenshots, logs or build arguments.
2. In backend/ use npm ci --ignore-scripts when dependencies need installation. Run npm run build, npm run lint and npm test. Start the API with PORT=8080 npm start. Verify GET /api/v1/health and GET /api/v1/health/ready on 127.0.0.1 with bounded requests. Expect 200 ok and 200 ready. A readiness 503 is a database failure, even if liveness passes. Use only read-only checks for runtime verification.
3. From the root use flutter pub get, dart format lib test integration_test, flutter analyze and flutter test --reporter failures-only. Use flutter emulators and flutter devices to select or boot an Android device. Wait for sys.boot_completed with a deadline. Use an explicit device ID.
4. For a standard Android emulator pass --flavor dev --dart-define-from-file=config/development.example.json to flutter run for development only. The only client setting is the public API_BASE_URL origin. Use http://10.0.2.2:8080 in debug only. Keep profile and release HTTPS-only and keep connectivity diagnostics out of those builds.
5. Verify the Vietnamese connected state against backend request statuses and app-scoped Android logs. For changes to networking or packaging, repeat against the local Docker image using runtime credentials only, check offline behavior with the test API stopped, then verify retry after restart. Inspect artifacts for unintended settings without printing secret values.
6. Track the PIDs, containers and emulators started for the task. Bound startup, builds and integration checks and use --no-resident for unattended Flutter runs. Leave the emulator and app running for manual verification when possible. Stop only processes you started that are no longer needed. Record actual results and blockers in PROGRESS.md and update CHANGELOG.md. Stop at the approved milestone.

## Unattended release verification

- Run `scripts/test-all.sh` for full regression. For bounded changes complete every applicable DEC-11 gate before Stage A. All routine checks must run unattended. See [testing](docs/TESTING.md).
- Prefer Firebase Auth Emulator and synthetic accounts for automated authentication. Run device tests only in the isolated test package. Never require manual Google account selection or emulator interaction during routine checks.
- Never bypass security checks or report skipped tests as passed. Fix failures, rerun and report any blockers before committing.
- Keep real Google Sign-In smoke testing separate. Require manual verification when authentication changes affect the real sign-in path, credentials or OAuth configuration. Ask for interaction only when genuinely necessary.

For v0.15.0 onward reuse owner-approved [billing decisions](docs/BUSINESS_RULES.md#d-07--internal-invoices) and [financial roles](docs/PERMISSIONS.md).

## Android verification from v0.16.0

Always use the adaptive runner through scripts/test-all.sh for mandatory Android verification. See [testing](docs/TESTING.md#adaptive-android). On Apple M3 Pro with 18 GB unified memory prefer TARGET_EMULATORS=2 with a default maximum of two. Routine local managed AVD provisioning, startup and dependency-aware sharding are authorized without reconfirmation. Require resource-aware serial fallback. Preserve user AVDs and all verification gates.

Keep runner-started emulators alive across active release batches and debugging iterations. Recheck identity and lightweight health before reuse. Reduce concurrency under resource pressure. Automatically clean up owned devices on release completion, cancellation, terminal failure or usage safe-stop. For a release ending outside the runner, run `./scripts/run_android_tests.sh --finish-release` before stopping. Preserve user-started emulators and reusable AVD definitions. Never interrupt an active batch to change lifecycle policy.

For v0.16 onward reuse [approved P01–P36](docs/BUSINESS_RULES.md#d-07--payments) and [payment roles](docs/PERMISSIONS.md#d-03--payments) without reconfirmation.

## Permanent execution tracking from v0.17.0

At the first command initialize or resume the same release via [tracking instructions](docs/TESTING.md#release-execution). Preserve the original UTC start, host, Git revision and pseudonymous session. Track every meaningful phase, command, test attempt, fix, retry, wait, migration, review, commit and cleanup. Use the existing usage checkpoints. At handoff close measured spans, interrupt and regenerate the report. Record unfinished work and exact next action. Never reconstruct missing time or store arguments, raw logs, identities, secrets or patient data. Preserve failures. Include the generated Markdown report with each release and present the chronological timing summary to the owner. No further confirmation required.

For v0.17.0 and later read and reuse [R01–R40 and reporting D-06/D-09](docs/BUSINESS_RULES.md#approved-reporting-policies--v0170), [access](docs/PERMISSIONS.md#reporting-access) and the [metric dictionary](docs/REPORT_METRICS.md) without reconfirmation.

### Permanent lightweight release planning

At release creation and existing checkpoints maintain the execution plan table in the same specification as the acceptance ledger. Follow [lightweight status](docs/TESTING.md#lightweight-status). Assign each remaining task a comparable tracker category and fallback planning range in minutes, or ? if unbounded. Group only genuinely concurrent tasks in the same wave. Include outstanding implementation, verification, remediation, acceptance review, backup, cleanup and both commits exactly once. Update the plan after completion, failure or scope change. Prefer observed comparable durations. Label planning estimates, confidence, known work and the number of unestimated tasks. Never invent historical data. Keep the command read-only, standard library only and compatible with Python 3.9.

### Permanent lightweight release status

Maintain the acceptance ledger in docs/releases/vX.Y.Z.md at existing milestones and checkpoints only. Use the Gate, Scope and Evidence table format in v0.22.1 with stable IDs and explicit PASS, Pending, FAIL or BLOCKED evidence. Record blockers and outstanding work there and in the handoff. Run `python3 -B scripts/release_status.py --release vX.Y.Z` for a read-only local snapshot. Interactive `--watch` redraws in place every five seconds until Ctrl+C, interruption or tracker completion. Redirected output is a single plain snapshot. No background agent, AI calls, extra tracking events or usage checks for status. Report the equal-weight task fraction (gates plus two commits), counts, remaining list, active elapsed times, last recorded usage, blockers and historical execution and ICT ETA ranges. Use UNKNOWN for unsupported estimates. This never replaces the live usage checker, safety stops, acceptance evidence or release authorization.

## Permanent two-stage finalization and Android registration

From v0.17.1 follow [release execution](docs/TESTING.md#release-execution) automatically. Commit the verified implementation and sanitized execution report first, then commit the sanitized final Markdown separately after cleanup. Never commit journals or operational state. No repeated approval. Follow [workflow registration](docs/TESTING.md#workflow-registration) for every Android scenario. Preserve independent fixtures and complete end-to-end coverage.

## Canonical owner report

Every PiDental release must preserve its complete substantive final console completion summary in the committed canonical file .release-tracking/vX.Y.Z-final.md. This is mandatory release documentation. Follow [the A–Q contract](docs/RELEASE_REPORTING.md) and [tracker workflow](docs/TESTING.md#release-execution) automatically. Maintain the separate technical report. Generate and validate the self-contained Vietnamese report from existing evidence after Stage A and cleanup. Commit only the reviewed Markdown in Stage B. Present the same substantive content in chat, adding only unavailable post-commit metadata. Never amend to include a report's own hash.

## Staff identity from v0.19.1

At v0.19.1 Web authorization covered staff administration and personal security only. From v0.20.0 apply [home-clinic Web permissions](docs/PERMISSIONS.md#home-clinic-web-workspace) and DEC-03–05 to each implemented business area. Keep server-side local sessions separate from Firebase bearer authorization. Never grant staff access on email match, role intent or first Google sign-in. Follow the [identity runbook](docs/releases/v0.19.1.md). Require separate operator authorization for persistent bootstrap and recovery. Reuse the registered Development Web app and both Android registrations per [inventory](docs/INFRASTRUCTURE.md). Keep client settings environment-specific and all server keys out of frontend builds. Include Web build, browser and adaptive staff tests and report their measured times.

## v0.21.0 release boundary

The campaign stop is superseded only for [v0.21.0](docs/releases/v0.21.0.md). Both phases passed, including B07 live restricted authentication. Never replay provisioning. After the two local release stages stop until explicit new scope. The PROD package vn.pidental.pi_dental_clinic.prod is approved. Use isolated checks until provider HTTPS endpoints exist. Custom domains are deferred. Use --flavor dev and android/app/src/dev/google-services.json for Development, preserving the original registration. B01–B08 are conditionally approved under the [provisioning record](docs/releases/v0.21.0.md#phase-b-provisioning-approval). Only reuse the existing Cloud project first-scarab-454506-e4 for Firebase PROD. Never create a Cloud project. Follow the [replacement inventory](docs/INFRASTRUCTURE.md#production-replacement-checkpoint--2027-01-01). The former PROD is frozen for read-only incident investigation. The replacement already exists. Require independent target and recovery verification before binding, separate authorization for new B07 provisioning and explicit approval before retirement or credential deletion. Never infer a branch ID from its label. Firebase integration and Blaze billing linkage are operator-confirmed for first-scarab-454506-e4 only. Preserve both existing projects and all DEV settings. Never repeat provisioning or seek renewed billing approval. Target USD 0 actual usage during provisioning. Verify remaining ownership, inventory and dependencies before changes. Stop on unexpected state. One PROD Upload Key has been generated under one-time approval. Never regenerate it or create an app signing key. Google Play will manage the latter after future enrollment. New IAM grants, private service-account key issuance, any additional signing key generation or replacement, migrations, schema initialization, first admin, paid services, DNS and deployment remain separately gated. No additional billing changes or billable workloads. Only the established local two-stage finalization is authorized. Preserve all U01–24.

Keep Azure DevOps integration planning-only until v0.22.0. Gradle signs Flutter PROD bundles with the Upload Key. Verify AAB with JAR tooling and APK with apksigner. Never reuse Evit15 assets. No deployment or Play enrollment before separately authorized v0.23.0 operations.

## Permanent recovery requirement

From v0.22.0 the operator approves standard ZIP without archive encryption or passphrase for essential credentials only in personal iCloud Drive at $HOME/Library/Mobile Documents/com~apple~CloudDocs/PiDentalClinic. This is cloud storage. Anyone who can read it can recover all included secrets. Never share this directory, export other Keychain entries, add credentials to arguments or logs, or commit archives. Source, Git and journals are managed separately by the operator. Report unpushed commits. Never push.

Every release must use release_tracker.py run commit so backup_credentials.py creates or verifies bk_credential_vX.Y.Z.zip before committing. Every separately authorized credential update must use release_tracker.py run credential-change with a reviewed local updater taking no secrets on its command line. The hook runs automatically even on updater failure. For manual provider changes immediately run python3 -B scripts/backup_credentials.py after updating custody. No background observation of unrelated Keychain items. Never overwrite or automatically delete backups. Verify CRC, isolated recovery and iCloud upload status. Apply [recovery](docs/MACHINE_RECOVERY.md) and update [inventory](docs/BACKUP_INVENTORY.md) at each configuration change. Rehearse quarterly. Permission for these scoped checks never grants rotation, provisioning, deployment or changes to IAM. No backup passphrase setup.

## v0.22.0 boundary

Only the approved recovered signing fixture may use the restored upload password. Verify APK and AAB independently. Follow [gates](docs/releases/v0.22.0.md). Same-origin Cloud Run Web approved for design only. Stop after the two local commits. Do not begin v0.22.1 automatically.

### Temporary iCloud synchronization exception · v0.22.1 onward

Check upload status once. When remote iCloud synchronization alone is unavailable, record **PENDING — OPERATOR WILL RESOLVE** and continue local finalization. Preserve the approved local ZIP and prior generations. Do not wait for sync, repeatedly retry, remove files or buy storage. Creation or verification by the approved hook, allowlist completeness, CRC and isolated restoration remain mandatory. Never report remote upload as successful without evidence.

## Permanent UI release audit from v0.22.1

For every UI release and affected maintenance change, follow [automated UI audit](docs/TESTING.md#automated-ui-audit) alongside DEC-11. Inventory all existing screens, nested views, roles, states and dialogs. Use synthetic isolated journeys, widget and DOM measurements and a private local filterable gallery. Review findings and fix actionable inconsistencies before acceptance. Report visited, verified, flagged, corrected, judgment required and unreachable counts with reasons and denominators. A screenshot alone never proves a pass. Preserve previous evidence separately. Never capture secrets, MFA, QR, real accounts, external consoles or patient data. Keep private screenshots and HTML out of Git.
