# Android development progress

**All 68 tasks pending. No release started.** [Roadmap](docs/ROADMAP.md) · [Changelog](CHANGELOG.md)

Unchecked means pending. Mark a task complete only after its matching specification test passes. Record blockers and evidence beside the task. A and B identify five-hour sessions within a version. Estimates include verification.

## [v0.1 Project Foundation](docs/releases/v0.1.md)

- [ ] v0.1-T1 · A · 1.5h — Create the Flutter Android project and feature folders
- [ ] v0.1-T2 · A · 2h — Wire Riverpod, GoRouter and Supabase configuration
- [ ] v0.1-T3 · A · 1.5h — Add shared Vietnamese amount and date formatters

## [v0.2 Authentication](docs/releases/v0.2.md)

- [ ] v0.2-T1 · A · 1.5h — Connect Google sign-in and handle cancellation
- [ ] v0.2-T2 · A · 2h — Restore sessions and guard routes
- [ ] v0.2-T3 · A · 1.5h — Verify identity reuse and logout cleanup

## [v0.3 Role Management](docs/releases/v0.3.md)

- [ ] v0.3-T1 · A · 1.5h — Define clinic membership and approved first Admin setup
- [ ] v0.3-T2 · A · 2h — Implement atomic role assignment and audit
- [ ] v0.3-T3 · A · 1.5h — Expose role selection and assignment in Vietnamese

## [v0.4 Patient Management](docs/releases/v0.4.md)

- [ ] v0.4-T1 · A · 1.5h — Create patient registration and code validation
- [ ] v0.4-T2 · A · 2h — Implement scoped patient search
- [ ] v0.4-T3 · A · 1.5h — Connect registration and result screens

## [v0.5 Patient Linking](docs/releases/v0.5.md)

- [ ] v0.5-T1 · A · 2h — Submit requests and display own status
- [ ] v0.5-T2 · A · 3h — Handle clarification, response and rejection
- [ ] v0.5-T3 · B · 2h — Approve verified requests atomically
- [ ] v0.5-T4 · B · 3h — Support individual revocation and review history

## [v0.6 Service Management](docs/releases/v0.6.md)

- [ ] v0.6-T1 · A · 1.5h — Add scoped service creation
- [ ] v0.6-T2 · A · 2h — Build catalog list and price form
- [ ] v0.6-T3 · A · 1.5h — Verify current-price changes against a synthetic snapshot

## [v0.7 Doctor Schedule](docs/releases/v0.7.md)

- [ ] v0.7-T1 · A · 1.5h — Store working windows and validate bounds
- [ ] v0.7-T2 · A · 2h — Add local day-off handling and availability checks
- [ ] v0.7-T3 · A · 1.5h — Connect schedule editor and readback

## [v0.8 Appointment Booking](docs/releases/v0.8.md)

- [ ] v0.8-T1 · A · 1.5h — Add booking constraints and concurrency tests
- [ ] v0.8-T2 · A · 2h — Integrate schedule and booking validation
- [ ] v0.8-T3 · A · 1.5h — Build patient and Receptionist booking flows

## [v0.9 Appointment Management](docs/releases/v0.9.md)

- [ ] v0.9-T1 · A · 1.5h — Add confirmation, check-in and cancellation
- [ ] v0.9-T2 · A · 2h — Implement atomic moves
- [ ] v0.9-T3 · A · 1.5h — Register a walk-in independently of treatment

## [v0.10 Daily Schedule](docs/releases/v0.10.md)

- [ ] v0.10-T1 · A · 1.5h — Query the clinic day interval
- [ ] v0.10-T2 · A · 2h — Render role-scoped daily lists
- [ ] v0.10-T3 · A · 1.5h — Refresh after booking changes

## [v0.11 Treatment Records](docs/releases/v0.11.md)

- [ ] v0.11-T1 · A · 2h — Create encounters and record authorized participants
- [ ] v0.11-T2 · A · 3h — Capture clinical fields and revisions
- [ ] v0.11-T3 · B · 2h — Implement Doctor confirmation
- [ ] v0.11-T4 · B · 3h — Provide scoped patient and clinical reads

## [v0.12 Treatment Procedures](docs/releases/v0.12.md)

- [ ] v0.12-T1 · A · 1.5h — Save multiple procedures atomically
- [ ] v0.12-T2 · A · 2h — Capture historical prices and revisions
- [ ] v0.12-T3 · A · 1.5h — Integrate procedure list and confirmation

## [v0.13 Treatment Plans](docs/releases/v0.13.md)

- [ ] v0.13-T1 · A · 1.5h — Create and list separate plans
- [ ] v0.13-T2 · A · 2h — Track planned dates and item transitions
- [ ] v0.13-T3 · A · 1.5h — Link actual care to planned work

## [v0.14 Staff History](docs/releases/v0.14.md)

- [ ] v0.14-T1 · A · 1.5h — Select history by authenticated participant
- [ ] v0.14-T2 · A · 2h — Combine date and service filters
- [ ] v0.14-T3 · A · 1.5h — Connect filters and reset state

## [v0.15 Billing](docs/releases/v0.15.md)

- [ ] v0.15-T1 · A · 1.5h — Build server total and discount validation
- [ ] v0.15-T2 · A · 2h — Issue and persist immutable lines
- [ ] v0.15-T3 · A · 1.5h — Display itemized invoice and outstanding amount

## [v0.16 Payment History](docs/releases/v0.16.md)

- [ ] v0.16-T1 · A · 2h — Record cash and bank receipts with safe retries
- [ ] v0.16-T2 · A · 3h — Show receipt history and unapplied deposits
- [ ] v0.16-T3 · B · 2h — Allocate credit transactionally
- [ ] v0.16-T4 · B · 3h — Reconcile partial payments and balances

## [v0.17 Daily Report](docs/releases/v0.17.md)

- [ ] v0.17-T1 · A · 1.5h — Count appointments and clinical activity
- [ ] v0.17-T2 · A · 2h — Reconcile service value, receipts and balances
- [ ] v0.17-T3 · A · 1.5h — Present daily totals and verify permissions

## [v0.18 Share Zalo](docs/releases/v0.18.md)

- [ ] v0.18-T1 · A · 1.5h — Format Vietnamese report text
- [ ] v0.18-T2 · A · 2h — Add preview and Android share adapter
- [ ] v0.18-T3 · A · 1.5h — Check cancellation and missing target

## [v0.19 Notification](docs/releases/v0.19.md)

- [ ] v0.19-T1 · A · 2h — Register test devices and configure offsets
- [ ] v0.19-T2 · A · 3h — Schedule default and custom reminders
- [ ] v0.19-T3 · B · 2h — Invalidate stale jobs and emit change events
- [ ] v0.19-T4 · B · 3h — Dispatch current jobs through FCM

## [v0.20 Security and QA](docs/releases/v0.20.md)

- [ ] v0.20-T1 · A · 2h — Run two-clinic role and revocation matrix
- [ ] v0.20-T2 · A · 3h — Exercise rollback, concurrency and audit trails
- [ ] v0.20-T3 · B · 2h — Rehearse backup and restore in isolation
- [ ] v0.20-T4 · B · 3h — Run Android regression and artifact privacy checks

## [v1.0 Android Release](docs/releases/v1.0.md)

- [ ] v1.0-T1 · A · 1.5h — Prepare versioned Android candidate and build record
- [ ] v1.0-T2 · A · 2h — Smoke-test end-to-end synthetic clinic workflows
- [ ] v1.0-T3 · A · 1.5h — Review final artifact and handoff checklist
