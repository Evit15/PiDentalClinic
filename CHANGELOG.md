# Changelog

## Unreleased

### v0.22.1 — PiDental identity and UI design system

- Applied the approved Nha khoa Pi identity, light palette, typography, focus and control styling across Android and responsive staff Web. Added official launcher, splash, favicon and login assets.
- Prioritized queue counts, chart selection, patient actions and invoice amounts while retaining clinical markers, financial states and role-specific operations.
- Standardized Android fields, actions and filters at 8 dp, records at 12 dp, sections, gutters and card padding at 16 dp. Added compact layout tests and consistent dropdown states over the official dental pattern.
- Restored the dental pattern around solid examination fields and tooth charts, kept draft and signing actions clear of the keyboard, and added the permanent synthetic cross-screen audit with an offline gallery. Corrected mobile WebKit select heights and Web spacing.
- Kept the 8 px gap during Web button presses. Expanded synthetic checks for Android pickers, modal isolation, staff histories and canceling native confirmations.
- Added a read-only release status command with historical ICT estimates, checkpoint usage and optional five-second terminal watch.
- Added double-scale Flutter semantics and contrast tests and isolated Web brand, focus and target checks. See [design and verification](docs/releases/v0.22.1.md).

### v0.21.0 — Development and Production isolation

- Separated Firebase projects, Android flavors, Web settings, report links, API sessions, runtime secrets and PostgreSQL targets. Added keyless ADC validation and restricted persistent database tooling.
- Standardized on PostgreSQL 18. Froze former Production for separate retirement review. Verified replacement targets and all three independent restricted logins on an empty database.
- Replaced unsupported Neon client-generated password verifiers with parameterized server-side SCRAM binding. Added logging safeguards, provider catalog checks, one-use authorization, transaction reconciliation and 51 passing isolated checks. Preserved failed attempts in the execution record.
- Verified the registered Upload certificate and isolated Gradle APK/AAB signatures. Documented custody, recovery and future readiness gates. Offline backup and restoration remain unverified. No deployment or distributable build.

### v0.20.5 — Web and Android parity

- Added a shared synthetic visit from Web registration and booking through Android check-in observation and consultation start, Web clinical documentation and collection, and Android balance reconciliation.
- Clarified that appointment access includes booking. The reviewer still defaults to no appointment rights.
- Extended browser coverage with desktop WebKit, keyboard navigation and 200% content zoom. No persistent migration or change to production authorization.

### v0.20.4 — Web Reports & Notifications

- Added seven scoped reports, ICT trends and paged groups, aggregate text and PNG previews, Web Share and confirmed clipboard fallback.
- Added home-clinic staff notifications with live audience checks and separate personal delivery state protection. No Web push or database migration.

### v0.20.3 — Web Billing & Payments

- Added responsive internal invoices, item and invoice discounts, price controls, issuance, cancellation, replacement and audit.
- Added patient balances, payments, deposits, allocation, refunds, reversals and same-request retry in the cashier workspace. Existing whole VND and role policies remain in force.

### v0.20.2 — Web Clinical & Treatment Management

- Added doctor-only encounter drafts, FDI findings, allergy confirmation, procedures, signing, addenda and authorized history in the daily queue.
- Added phased treatment plans with revision decisions and explicit procedure allocation. Reused existing transaction and ownership checks without a migration.

### v0.20.1 — Web Scheduling & Appointments

- Added home-clinic scheduling, appointment and walk-in session adapters. Existing Android paths and schema definitions remain unchanged.
- Added responsive doctor working hours, dated exceptions, previews, interval settings and schedule audit. Added day and week appointments, booking, history, walk-ins, assignment and daily queues. Real UAT remains mandatory at v0.23.0.

### v0.20.0 — Web Patient & Clinic Management

- Added responsive Vietnamese staff workflows for patient records, family access decisions, service categories, prices and clinic membership.
- Added home-clinic session adapters and retained the existing Android contracts. No database migration.
- Extended Playwright to touch Chromium and WebKit, responsive checks, isolated family fixtures and workflow timing. Added impact-based Web selection with mandatory full milestone regression.
- Real provider and physical checks remain [mandatory v0.23.0 UAT](docs/releases/v0.20-campaign.md#mandatory-uat).

### v0.19.1 — Unified Identity, Web Administration, Google Sign-In & MFA

- Added staff-only React administration in Vietnamese, server-side sessions, mandatory password replacement, Firebase Google proof and clinic-scoped activation.
- Added operator bootstrap and administrator recovery, optional or enforced TOTP, recovery codes, staff role changes, session revocation and immutable security events.
- Kept Android Google authentication and canonical UUIDs. Added isolated PostgreSQL upgrades, Playwright and Web-to-Android tests.
- Applied the approved additive identity migration once and verified 18 checksums and zero drift on Neon Development. No bootstrap or persistent local accounts created.
- Real Google popup and cancellation passed. Successful provider authentication remains [mandatory pre-production UAT](docs/releases/v0.21.md).
- Registered the authorized Development Web app once. See the [runbook](docs/releases/v0.19.1.md) and [inventory](docs/INFRASTRUCTURE.md).

### v0.19.0 — Notifications

- Added the authenticated inbox, device and push preference APIs and transactional PostgreSQL fan-out.
- Added an invocable reminder and FCM worker with personal offsets and synthetic PostgreSQL checks. Applied the approved notifications migration once on Neon Development and verified integrity.
- Added a Vietnamese inbox, unread badge, read actions, appointment detail checks and personal notification settings.
- Added Android permission handling, generic notifications, protected tap continuation, device registration and an isolated adaptive test workflow. Verified live FCM acceptance, receipt, presentation and protected taps on the registered isolated Android package in three lifecycle states.

- Preserved measured outcomes across clock gaps, stabilized booking form taps and restored protected sharing destinations after login. All ten isolated Android groups passed.

### v0.18.0 — Report Sharing & Export

- Added Vietnamese aggregate text and PNG previews, explicit confirmation, Android sharing and private cache cleanup.
- Added protected report links with explicit dates, login continuation and current clinic authorization.
- Registered an isolated Android workflow for intents, cancellation and protected navigation.

### v0.17.1 — Android test isolation and parallel execution

- Separated unlinked booking and report denials from the clinic journey.
- Reset the automated app session between groups while preserving the authentication relaunch test.
- Isolated Booking on its own API, clock and disposable database. Scheduled conflicting workflows in order and balanced independent groups by successful historical durations.
- Validated APK and evidence ownership and both test APIs. Full Android time fell from 907.034 to 725.498 seconds with eight groups passing.
- Made the Vietnamese A–Q owner report mandatory alongside the technical report and restored the historical v0.17.0 summary.

### v0.17.0 — Internal reports and release execution tracking

- Added role-specific Vietnamese operational, patient, personal, financial, doctor and service views with bounded ICT dates, clinic auditing and current balances.
- Added permanent local timing, retry history, usage checkpoints and generated execution reports to release verification.

### v0.16.0 — Payments and outstanding balances (2026-12-31)

- Added internal VND payments, deposits, allocations, Admin refunds and corrections, protected cancellation and separate debt and credit summaries.
- Added immutable PostgreSQL transaction audit, retry protection, staff Android forms and disposable financial race checks.

### v0.15.1 — Adaptive Android verification

- Added managed emulator discovery, provisioning and resource-aware scheduling.
- Isolated catalog and schedule workers share serial builds and report separate evidence. Kept the clinical and invoice workflow ordered.
- Added controlled benchmarks, interrupted-run recovery and unattended orchestration checks.

### v0.15.0 — Internal billing and invoices (2026-12-31)

- Added clinic and patient invoice history, catalog and completed procedure charges, exact VND totals and historical snapshots.
- Added Admin discounts, repricing, financial audit, cancellation and replacement. Receptionists can maintain ordinary drafts and issue invoices.
- Added PostgreSQL reservation and numbering guards and Vietnamese Android billing workflows. No payment, tax invoice or settlement functionality.

### v0.14.0 — Patient treatment history

- Added a Doctor-only overview and paged clinical timeline with date, status, service, diagnosis and FDI filters.
- Added read-only Vietnamese Android views for encounters, chart observations, historical allergy and medical snapshots, procedures, revisions, staff-recorded decisions and current progress.
- Reused existing clinical data and D-06 ownership. No schema change. Full unattended checks and Android verification passed.

### v0.13.0 — Treatment plans

- Added owner-only patient plans across consultations, ordered phases, planned dates, catalog snapshots, FDI surfaces and diagnosis references.
- Added immutable proposals, staff-recorded decisions, replacement revisions, audited execution and quantity-based clinical progress from completed procedures.
- Added Vietnamese Android planning from the examination and isolated API, database and device scenarios. No billing, patient publication or electronic signing.
- Applied and verified the approved development migration. Verified signed procedures across visits and the complete Android treatment workflow.

### v0.12.0 — Dental procedures

- Added doctor-only procedure documentation inside clinical encounters with catalog snapshots, teeth, surfaces, diagnosis links, lifecycle actions, audit events and signed addenda.
- Applied the approved procedure migration and separate function correction on development. Verified service search, linked diagnoses and teeth, signing safeguards, completion, cancellation and signed review on Android.

### v0.11.0 — Treatment records and dental examination

- Added a read-only Codex usage checker, synthetic tests and usage-based checkpoint and resume rules for this and future releases.
- Added a responsible-doctor workflow for scheduled and walk-in consultations, Vietnamese history and examination fields, FDI charting, diagnoses and versioned drafts.
- Added explicit signing, append-only corrections, access and mutation events, PostgreSQL protections and draft completion guards. No clinical publication through PatientAccess.
- Added synthetic concurrency, migration, widget and device scenarios. Applied the separately approved migration to development. Full suite and Android verification passed.

### v0.10.0 — Daily Schedule and Patient Queue Management

- Added Vietnamese clinic and doctor dashboards, effective hours, timeline, carry-over, summary, filters and a foreground-only refresh cycle.
- Added manual walk-in assignment, reassignment, unassignment, start, completion and authorized history. Preserved receipt-safe writes and separate appointment reservations.
- Serialized arrivals and consultations across both sources. Added PostgreSQL races, failure rollback, widget and isolated Android coverage.
- Applied the approved daily queue migration to development. Documented the distinction between confirmed retention settings and live recovery evidence, with separate approval for each migration.
- Verified date moves across clinic days, automatic refresh after another client registers an arrival, validation error recovery and unassignment on the isolated test stack.

### v0.9.0 — Appointment Management

- Verified 30 backend tests, 68 Flutter tests, two-clinic PostgreSQL and Auth Emulator scenarios, populated upgrade and Android workflows.
- Added staff confirmation, rejection, check-in, cancellation, no-show and doctor reassignment. Assigned doctors start and complete appointments without creating clinical or financial records.
- Added explicit personal and family management authority, a 120-minute cutoff, appointment filters, Vietnamese action dialogs and a chronological timeline.
- Preserved snapshots and reservation safety during atomic moves. Added versioned status and schedule history, idempotent receipts and scoped audit projections.
- Added independent TN walk-in registrations, scheduled check-in routing, duplicate protection and audited voids.
- Extended the isolated suite with lifecycle races, populated upgrade, forced audit rollback and authenticated Android workflows.

### v0.8.0 — Appointment Booking

- Verified on Android with 28 backend tests, 57 Flutter tests, real PostgreSQL races, audit rollback and isolated booking workflows.

- Added Vietnamese personal, family and staff booking, review, conflict recovery, history and assigned Doctor views.
- Added explicit appointment grants, a minimal booking catalog and day availability with doctor and patient reservations.
- Added PostgreSQL booking and audit records, transactional LH codes, service snapshots, retry keys and schedule edit protection.
- Added isolated HTTP concurrency checks, forced rollback, Flutter tests and Android workflows. New bookings reserve time as PENDING. No lifecycle or billing actions.

### v0.7.0 — Doctor Schedule and Availability

- Added Vietnamese daily and weekly staff views, atomic template editing with weekday copying, full and partial leave, replacement hours, step configuration and Admin history.
- Added clinic-scoped REST and OpenAPI contracts, active doctor and ownership checks, version conflicts, transactional schedule events and two additive PostgreSQL migrations.
- Added a duration preview aligned to clinic midnight in Asia/Ho_Chi_Minh. Schedule-derived candidates do not guarantee booking availability. No reservations or patient-facing operations.
- Extended automated coverage with deterministic interval tests, synthetic two-clinic races, forced rollback, Flutter state checks and isolated Android workflows.

### v0.6.0 — Dental Service Management

- Added a Vietnamese clinic catalog with ordered categories, generated DV codes, VND prices, optional durations, search, filters and reversible archive.
- Added versioned writes, immutable API price history and Admin audit trails. Doctors and Admins maintain entries. Receptionists and Assistants read active services.
- Added PostgreSQL migration `202612300003_service_catalog`, isolated concurrency and rollback checks, Flutter tests and Android catalog workflows.

### Developer tooling

- Documented focused Flutter and Node checks for development and one complete unattended run for release verification.
- Reduced duplicate Prisma generation, Flutter dependency resolution and console output. Preserved test counts, failure status and isolated device checks.

### v0.5.0 — Patient Linking and Family Access

- Added Vietnamese self and family requests, coded clarification and replies, status tracking, review history and profile switching.
- Added independent in-person review by Admins and Receptionists. Optional identity numbers use a scoped fingerprint. Closing a request clears the submitted demographics and fingerprint.
- Added audited READ_PROFILE grants, individual revocation and voluntary withdrawal. Personal access requires no role assignment or clinic enrollment. Restricted memberships still block access.
- Added migration `202612300002_patient_access` and synthetic API, rollback, Flutter and Android checks.

### v0.4.0 — Patient Management

- Added account-independent clinic patients and transactional BN codes, optional contacts and date-only birth dates.
- Added Vietnamese search, duplicate review, paged lists, version-checked editing, reversible archive and Admin change history.
- Enforced staff permissions and clinic boundaries on the API. Audited returned patient IDs and field names without storing field values in audit logs.
- Extended the isolated API and Android suites to cover patient workflows and denials. Verified the development migration and passed the unattended suite on Android.

### v0.3.0 — Role Management and Authorization

- Added clinic memberships, scoped grants, role history and a server-only initial administrator command. Protected the last active Admin against concurrent changes.
- Added guarded REST endpoints, Vietnamese clinic and role selection, member management, access denial and audit history.
- Extended unattended coverage to ten identities, two synthetic clinics and Android role workflows.

### v0.2.1 — Automated Testing Foundation

- Added scripts/test-all.sh with a pinned Firebase Auth Emulator, disposable PostgreSQL, isolated NestJS and Android debug packages, and automatic cleanup.
- Added six synthetic identities without role grants and tests for provisioning, authorization failures, token acquisition, cold restart, logout and switching accounts.
- Restricted emulator verification to test settings. Preserved the native Google sign-in flow for development and production.

### v0.2.0 — Firebase Authentication

- Added Vietnamese Android Google sign-in, native session restoration, protected navigation, API token refresh and logout.
- Added Firebase Admin verification, guarded profile retrieval, PostgreSQL account provisioning and concurrent registration tests. No roles or patient access are granted.

### v0.1.1 — Google Cloud Ready Architecture

- Added the NestJS REST service, versioned health endpoint, DTO validation, sanitized errors, JSON logs, development Swagger and generated OpenAPI contract.
- Added Prisma PostgreSQL tooling with separate runtime and migration settings, a read-only connectivity check, tests and a non-root Docker image with shutdown hooks.
- Separated PostgreSQL readiness from liveness and verified pooled runtime and direct CLI connectivity with read-only Neon queries. Added shutdown, retry and sanitized failure tests.
- Replaced the Flutter Supabase client with a debug-only REST connectivity check, Vietnamese offline and readiness states and manual retry. Limited HTTP to the debug emulator host and kept release builds HTTPS-only.
- Restored Google Services and the Firebase BoM with native Firebase initialization. Verified the local app configuration on Android without Analytics or Authentication. Added Android integration coverage, verified local and Docker connectivity and documented the runtime workflow. No authentication, business schema or deployment.

### Architecture planning history

- Planned client cleanup, a NestJS REST/OpenAPI modular monolith, Docker verification and portable Prisma migrations from Neon development to Cloud SQL production.
- Revised the identity model, backend authorization, risk register, recovery and future Cloud Run plan. Firebase authentication remains a separate v0.2.0 milestone.
- Added four pending foundation sessions and a pending backend identity session to the roadmap. No application, dependency or infrastructure changes.

### v0.1.0 — Project Foundation

- Initialized the Android-only Flutter project with Riverpod, GoRouter and a Vietnamese Material 3 home screen.
- Added optional public Supabase settings, a lazy client and a safe offline state.
- Added Vietnamese VND and clinic date formatting with unit and widget tests.

### Documentation

- Documented clinic requirements, architecture, database, permissions, business rules and security.
- Added the Android roadmap, 21 release specifications and a pending task checklist.
- Revised authorization, clinical and financial safeguards, decision dependencies and recovery planning.
- Re-estimated the same 21 Android milestones at 48 five-hour sessions with 76 pending tasks.

No release has been published.

## v0.22.0 · 2027-01-02

- Enforce private response headers and generated request IDs even for environment rejection. Reject equivalent hex secrets and mixed-case repeated bytes.
- Exclude Android app data from automatic backup and device transfer.
- Exercise restricted PostgreSQL runtime permissions, standard ZIP iCloud credential recovery and isolated drills and local CI readiness. Production remains disabled.
- Verify scoped iCloud ZIP recovery, restored signing and consumer-specific secret controls. Record approved D-10 operational targets and restrict Firebase CLI test inputs.
