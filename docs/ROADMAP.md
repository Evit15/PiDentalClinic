# PiDental roadmap

**Local releases complete through v0.21.0.** v0.2.1 adds unattended verification. Documentation does not authorize implementation. The existing v0.2 filename and task IDs refer to v0.2.0. Work on one explicitly requested version at a time. MASTER ALL-IN launched on 2026-12-31. DEC-13 authorizes sequential transitions through v0.20.5.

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
| v0.21.0 — DEV/PROD Isolation & Environment Configuration | — | Both phases verified locally, Production activation deferred |
| v0.22.0 — Security, QA & GCP Readiness | — | [Local readiness](releases/v0.22.0.md) |
| v0.22.1 — Brand Identity & UI Design System | — | After v0.22.0 · [Design approval and rollout](#v0221-brand-identity--ui-design-system) |
| v0.22.2 — Automated Product Videos & User Guides | — | Requires the finalized v0.22.1 visual identity |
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
- v0.22.1 — Brand Identity & UI Design System
- v0.22.2 — Automated Product Videos & User Guides
- v0.23.0 — Real Device UAT & Production Deployment
- v1.0.0 — Production Release

The former v0.19.2 environment scope, including Flutter flavors and separate projects, moves to v0.21.0. The [legacy security plan](releases/v0.20.md) including D-10 and restoration now belongs to v0.22.0. The [legacy provider checklist](releases/v0.21.md) now belongs to v0.23.0. v1.0.0 depends on these revised milestones. Preserve historical evidence. Deployment always requires separate authorization.

FUT-01 staff Web expansion in progress. FDI odontogram already exists on Android. Native iOS, phone OTP, camera/image storage, PDF receipts, online payments and messaging integrations stay outside this campaign.

At v0.23.0 use actual provider-generated HTTPS endpoints for authorized deployment. Optional custom domains are deferred until Production is deployed, tested and operating correctly. They are not a v0.21.0 gate. See [endpoint migration](releases/v0.21.0.md#provider-endpoints-and-later-domain-migration).

## Production readiness gates

Future Azure DevOps Linux database services must pin PostgreSQL 18, verify the server major and use disposable storage under the [infrastructure policy](INFRASTRUCTURE.md#postgresql-major-standard). Keep the former project out of pipelines, fallback settings and secret references. Require independently verified replacement pins before any PROD integration.

Follow the [release acceptance matrix](releases/v0.21.0.md#release-gate-alignment--2027-01-01). v0.21.0 requires live restricted Neon credentials and isolation, deterministic ADC, signing checks and recovery documentation. v0.22.0 requires security audit, QA, CI signing and artifact verification, operator-approved iCloud credential recovery drills, IAM design, deployment configuration and measured FinOps evaluation. v0.23.0 requires separately authorized deployment and dedicated identity, verified IAM and real ADC, provider HTTPS, approved distribution version, final signed APK and AAB, Play enrollment, internal distribution and physical UAT. No activation before verified recovery.

## Android distribution and automation dependencies

- v0.21.0 prepares DEV/PROD isolation, CI-compatible Gradle signing and one independently held Production Upload Key. Google will manage the separate app signing key.
- v0.22.0 designs Azure DevOps Android, backend and Web pipeline templates. Evaluate Secure Files, protected variables, automated Flutter version extraction and monotonic Play build numbers, artifact identity and signature checks, CI-compatible impact regression, release reporting and deployment approval gates. Evaluate [Workload Identity Federation for Azure DevOps](https://cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines) rather than issuing lasting service-account keys. Review existing Gradle@4, Bash@3, AndroidSigning@3, GooglePlayRelease@4 and PublishBuildArtifacts@1 conventions. Adapt to Flutter flavors. Never sign an AAB with AndroidSigning@3 or apksigner.
- v0.23.0 requires separate authorization for dedicated least-privilege PiDental connections, Google Cloud deployment, Play App Signing enrollment, registration of Google's signing certificate, Internal Testing and real-device UAT. Do not reuse Evit15 connections, credentials or signing material.
- v1.0.0 requires explicit approval for production promotion and distribution.

## v0.22.0 deployment architecture evaluation only

Evaluate Cost Optimization and FinOps without expired trial credits. Model monthly Singapore Cloud Run request billing and applicable Free Tier from measured CPU, memory, scale-to-zero, cold starts, Prisma connections and egress. Include Artifact Registry retention, Secret Manager, logs, notifications, scheduled jobs and budget alerts. No provisioning.

Plan the backend on Google Cloud Run in Singapore. Compare A, Cloud Run Web with a same-origin reverse proxy, and B, Firebase Hosting with Cloud Run rewrites. No Web selection yet. Evaluate security compatibility, operational complexity, measured latency and actual costs before selection. Firebase Hosting was intentionally left disabled during Web registration.

Test [Hosting cookie forwarding](https://firebase.google.com/docs/hosting/manage-cache#using_cookies) and the special __session behavior against the existing __Host-pi_prod session cookie. Verify strict Origin and CSRF checks, MFA, revocation, expiry and cache isolation for protected responses. Reject candidates that require weaker controls. Do not rename the cookie or relax policy to accommodate a provider. Keep custom domains and DNS deferred. Deployment remains separately authorized work at v0.23.0.

## v0.22.1 Brand Identity & UI Design System

After v0.22.0, establish one official Nha Khoa Pi identity across Flutter Android and the responsive React staff application in `admin-web/`. This future scope requires separate implementation authorization.

1. **Establish the reference.** The operator will add official logo assets to Git before implementation. Review those files and the [official Nha Khoa Pi website](https://nhakhoapi.vn/). Extract the brand palette and document its sources. If the website is unavailable, use the supplied assets, leave unsupported colors undecided and ask only for missing decisions. Never invent official colors. Redesigning or materially altering the logo requires separate operator approval.
2. **Propose the design.** Capture baseline screenshots using synthetic data. Specify shared tokens for primary and secondary colors, semantic status colors, typography and component states. Show representative Android and Web screens, including clinical and financial states, at relevant viewport sizes.
3. **Obtain operator design approval before application-wide rollout.** Record the approved proposal and any revisions. Pause rollout until the operator approves the proposed identity across both clients.
4. **Apply the approved system.** Map the shared specification to Flutter `ThemeData` and `ColorScheme`, React CSS tokens and shared component styles. Integrate the official logo, Android launcher icon and splash screen, Web favicon and branding. Align navigation, authentication, dashboards, buttons, forms, cards, tables, dialogs and clinical and financial interfaces. Refine desktop, tablet and mobile layouts.
5. **Verify and document.** Test accessibility, color contrast and visual regressions. Compare before-and-after screenshots for the same workflows and viewport sizes. Preserve all business functionality, authorization boundaries, clinical semantics, financial integrity and responsive capabilities. Publish brand guidelines with approved logo usage, tokens, platform mappings and component examples.

## v0.22.2 Automated Product Videos & User Guides

Begin generation only after v0.22.1 is complete. Record product videos and produce user guides from the finalized Android and responsive Web interfaces. Verify that screenshots, recordings and instructions match the approved identity and actual workflows. Complete v0.22.2 before v0.23.0 real-device UAT and deployment. Preserve mandatory U01–U24 and the separate deployment approval before v1.0.0.
