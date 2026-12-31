# PiDental roadmap

**Local releases complete through v0.20.4.** v0.2.1 adds unattended verification. Documentation does not authorize implementation. The existing v0.2 filename and task IDs refer to v0.2.0. Work on one explicitly requested version at a time. MASTER ALL-IN launched on 2026-12-31. DEC-13 authorizes sequential transitions through v0.20.5.

## Estimates and order

The original Android estimate covered 82 tasks across 54 five-hour sessions, approximately 270 hours including v0.1. New milestones without estimates are outside this total. The new foundation adds 20 hours and backend identity verification adds five hours to the existing authentication estimate. Later estimates remain provisional. Milestones retain their version numbers across one to four sessions (A–D). Reassess estimates after v0.3. Each session ends with its listed tests. Use fixtures to test tasks before downstream screens exist. Keep incomplete workflows inaccessible until integrated. Estimates assume decisions and test credentials are available. If work exceeds a session, record remaining checks and split the task further without dropping security or testing.

| Milestone | Hours | Primary requirements |
| --- | ---: | --- |
| [v0.1 Project Foundation](releases/v0.1.md) | 5 | SCP-01 SCP-02 SEC-05 |
| [v0.1.1 Google Cloud Ready Architecture](releases/v0.1.1.md) | 20 | SCP-01 SCP-02 SEC-01 SEC-02 SEC-05 (foundation) |
| [v0.2.0 Authentication](releases/v0.2.md) | 15 | AUTH-01 AUTH-02 AUTH-03 (partial) |
| [v0.2.1 Automated Testing Foundation](releases/v0.2.1.md) | 5 | AUTH-01 AUTH-02 SEC-05 |
| [v0.3.0 Role Management](releases/v0.3.md) | 10 | ROLE-01 ROLE-02 SEC-01 SEC-03 |
| [v0.4.0 Patient Management](releases/v0.4.md) | 10 | PAT-01 PAT-02 |
| [v0.5.0 Patient Linking and Family Access](releases/v0.5.md) | 20 | LINK-01 LINK-02 LINK-03 LINK-04 LINK-05 SEC-02 |
| [v0.6.0 Dental Service Management](releases/v0.6.md) | 5 | SVC-01 SVC-02 |
| [v0.7 Doctor Schedule](releases/v0.7.md) | 10 | APT-02 |
| [v0.8 Appointment Booking](releases/v0.8.md) | 15 | APT-01 APT-02 SEC-02 |
| [v0.9 Appointment Management](releases/v0.9.md) | 10 | APT-01 APT-03 TRT-01 |
| [v0.10 Daily Schedule](releases/v0.10.md) | 5 | APT-04 |
| [v0.11 Treatment Records and Dental Examination](releases/v0.11.md) | 20 | TRT-01 TRT-02 TRT-03 TRT-04 TRT-05 |
| [v0.12 Treatment Procedures](releases/v0.12.md) | 10 | TRT-04 TRT-05 SVC-02 |
| [v0.13 Treatment Plans](releases/v0.13.md) | 10 | PLAN-01 PLAN-02 |
| [v0.14 Patient Treatment History](releases/v0.14.md) | 5 | HIST-01 |
| [v0.15 Billing](releases/v0.15.md) | 15 | BILL-01 BILL-03 SVC-02 |
| [v0.16 Payments and Outstanding Balances](releases/v0.16.md) | 15 | BILL-02 BILL-03 |
| [v0.17 Daily Report](releases/v0.17.md) | 10 | RPT-01 RPT-02 |
| [v0.17.1 Android test isolation and parallel execution](releases/v0.17.1.md) | — | Engineering infrastructure |
| [v0.18.0 — Report Sharing & Export](releases/v0.18.md) | 5 | RPT-03 |
| [v0.19.0 — Notifications](releases/v0.19.md) | 20 | NTF-01 NTF-02 NTF-03 |
| [v0.19.1 — Unified Identity, Web Administration, Google Sign-In & MFA](releases/v0.19.1.md) | — | Shared identity and staff administration |
| [v0.20.0 — Web Patient & Clinic Management](../.release-tracking/v0.20.0-final.md) | — | Locally complete |
| [v0.20.1 — Web Scheduling & Appointments](../.release-tracking/v0.20.1-final.md) | — | Locally complete |
| [v0.20.2 — Web Clinical & Treatment Management](../.release-tracking/v0.20.2-final.md) | — | Locally complete |
| [v0.20.3 — Web Billing & Payments](../.release-tracking/v0.20.3-final.md) | — | Locally complete |
| [v0.20.4 — Web Reports & Notifications](../.release-tracking/v0.20.4-final.md) | — | Locally complete |
| v0.20.5 — Web/Mobile Feature Parity | — | Staff Web campaign |
| v0.21.0 — DEV/PROD Isolation & Environment Configuration | — | Future, separate scope |
| v0.22.0 — Security, QA & GCP Readiness | — | Future, separate scope |
| v0.22.1 — Automated Product Videos & User Guides | — | Future, separate scope |
| v0.23.0 — Real Device UAT & Production Deployment | — | Future, separate scope |
| [v1.0.0 — Production Release](releases/v1.0.md) | 10 | SCP-01 SCP-02 SEC-05 |

## Before starting a session

Check the release dependencies and applicable [decisions](REQUIREMENTS.md#decisions-requiring-clarification). Record unresolved blockers in the tracker. Use the session column for execution order and task IDs to match tests. Verify each session before continuing. The full Definition of Done applies at milestone completion.

## Cost and recovery checkpoints

Prefer free-tier services. No subscription or publication is authorized by this plan.

| When | Check |
| --- | --- |
| v0.1.1 | Confirm free Neon development access or use disposable PostgreSQL to test locally. Review Cloud Run, Cloud SQL, Secret Manager and backup costs before any deployment. |
| v0.2.0 | Verify Firebase Authentication project boundaries. Defer phone SMS billing and quota decisions until OTP is requested. |
| v0.15–v0.20 | Agree Cloud SQL recovery targets before billing. Review Scheduler and FCM costs and quotas before notifications. Rehearse restoration in v0.22.0. |
| v1.0 | Review hosting, backup and distribution costs. [Google Play registration](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en) carries a fee if that channel is selected. |

## Shared release checks

- Apply [permanent impact-based selection](TESTING.md#permanent-impact-based-testing) to all checks below. Keep provider smoke testing separate.

- Match the [requirements](REQUIREMENTS.md) and [business rules](BUSINESS_RULES.md). Resolve applicable OPEN decisions with the clinic before implementing dependent behavior. Keep unapproved permissions denied. Reporting D-06 and D-09 are resolved in the [metric dictionary](REPORT_METRICS.md).
- Follow the [architecture](ARCHITECTURE.md). Use Flutter feature folders, Riverpod, GoRouter and a NestJS REST API with OpenAPI. Keep domain logic platform-independent, identifiers English and Android UI Vietnamese. Store structured data only, monetary values in whole VND and instants in UTC. Use Asia/Ho_Chi_Minh for business dates.
- Apply [database](DATABASE.md), [permission](PERMISSIONS.md) and [security](SECURITY.md) rules from the first affected task. Version every database change as a Prisma SQL migration. Check clean migration and upgrade where applicable. Test backend RBAC, resource checks and REST denial across two synthetic clinics, transactional rollback and sensitive access auditing as relevant. v0.22.0 verifies protections already built.
- From v0.16 use the [v0.15.1 adaptive runner](releases/v0.15.1.md) through scripts/test-all.sh for mandatory Android verification.
- Run Dart formatting, Flutter analysis, tests and Android debug build. For backend changes also run TypeScript formatting, lint, type checking, tests, container build and OpenAPI contract checks. Record results for task scenarios and an Android smoke check. Use synthetic data only. Never commit secrets or expose backend credentials.
- Update [PROGRESS.md](../PROGRESS.md) and [CHANGELOG.md](../CHANGELOG.md) with actual outcomes and remaining issues. Follow the approved two-stage local commit rules. No push or deployment.

## Approved sequence from v0.19.0

[Campaign approval and audit](releases/v0.20-campaign.md) · [Mandatory v0.23.0 UAT](releases/v0.20-campaign.md#mandatory-uat)

- v0.19.0 — Notifications
- v0.19.1 — Unified Identity, Web Administration, Google Sign-In and MFA
- v0.20.0 — Web Patient & Clinic Management
- v0.20.1 — Web Scheduling & Appointments
- v0.20.2 — Web Clinical & Treatment Management
- v0.20.3 — Web Billing & Payments
- v0.20.4 — Web Reports & Notifications
- v0.20.5 — Web/Mobile Feature Parity
- v0.21.0 — DEV/PROD Isolation & Environment Configuration
- v0.22.0 — Security, QA & GCP Readiness
- v0.22.1 — Automated Product Videos & User Guides
- v0.23.0 — Real Device UAT & Production Deployment
- v1.0.0 — Production Release

The former v0.19.2 environment scope, including Flutter flavors and separate projects, moves to v0.21.0. The [legacy security plan](releases/v0.20.md) including D-10 and restoration now belongs to v0.22.0. The [legacy provider checklist](releases/v0.21.md) now belongs to v0.23.0. v1.0.0 depends on these revised milestones. Preserve historical evidence. Deployment always requires separate authorization.

FUT-01 staff Web expansion in progress. FDI odontogram already exists on Android. Native iOS, phone OTP, camera/image storage, PDF receipts, online payments and messaging integrations stay outside this campaign.
