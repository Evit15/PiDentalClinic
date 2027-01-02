# Security and recovery

## Identity boundary

Apply the [product environment checks](releases/v0.21.0.md) before Firebase or local session authorization. Never promote staff credentials, tokens, factors, data or device registrations across environments.

Flutter accesses clinic data only through the NestJS REST API. Never ship database URLs, Firebase Admin credentials, private keys or backend secrets. The Flutter application may contain only public configuration such as an API origin and later Firebase client settings. Keep development credentials separate and ignored. Use an attached least-privilege identity and Google Secret Manager when approved for Cloud Run.

- Deny protected endpoints by default. In v0.2.0 accept a Firebase ID token over HTTPS. Use [Firebase Admin SDK verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens) for the expected project, including signature, expiry, issuer and audience. Reject invalid tokens, wrong-project tokens and arbitrary user IDs. Never use an unverified decoded token or Google access token as an application identity.
- Map the verified UID and project to an internal UUID. Never infer clinic access from a token role, editable profile, client selection or matching phone. Resolve active roles and patient grants on each operation under the [permission matrix](PERMISSIONS.md).
- Clear protected state and account-specific notification bindings on sign-out or account changes. Standard verification alone does not establish revocation. Use [revocation-aware verification](https://firebase.google.com/docs/auth/admin/manage-sessions) on each protected request. Reject disabled accounts. Android retains the native Firebase session until local logout or invalidation. Local logout does not revoke tokens on other devices. D-02 remains open for custom lifetime limits and provider conflicts. Removing staff authority or patient grants must deny subsequent requests independently of token lifetime.
- Later Scheduler requests use a separate machine identity with verified audience and explicit dispatch authority. Never treat them as end users.

## Enforcement and privacy

Validate request DTOs against OpenAPI, reject unexpected privileged fields and allowlist response fields. Scope every Prisma query by the authorized clinic and resource, including nested writes, joins, history, searches and aggregates. Check authority at the transaction boundary and keep the runtime database principal separate from migrations. Limit database connectivity to trusted backend and operational paths using encrypted connections. No client database access. Use generic errors for unavailable profiles.

Write successful sensitive access events and changes in the same transaction as the operation. Return data only after the required audit succeeds. Log actor UUID, clinic, action, target and UTC time. Use clinic scope for reports and searches. Patient directory searches require individual result IDs. Other search policies remain open under D-10. Preserve restricted revisions and review evidence separately. Failed transactions cannot retain their own denial event. Use sanitized security logging if denial evidence is required.

Exclude authorization headers, tokens, OTPs, request bodies, patient identifiers and clinical details from operational logs, crash reports and analytics. Keep reports aggregate-only. Do not enable Crashlytics until privacy review. Never commit credentials or use real patient records in tests.

## Recovery and migration

1. Under D-10 select recovery owners, retention, recovery time and acceptable loss before billing. Verify Cloud SQL backup and restore coverage, cost and region before production. Neon development data is synthetic only.
2. Inventory PostgreSQL schema, Prisma migration history, account mappings, tenant data, privileges and external Firebase project settings. PostgreSQL backups do not restore Firebase accounts. Plan separate protected identity recovery and verify project/UID mappings before reopening access.
3. In v0.20 rehearse isolated restoration using synthetic identities and data with dispatch disabled. Apply only missing migrations. Compare counts, relationships, grants, historical revisions, invoice totals and allocations. Measure restore time and backup age.
4. For a live incident restrict writes, preserve evidence, restore into a restricted recovery environment and reconcile changed identities, role removals, revoked grants, bookings and receipts before reopening. Never copy production records to development or test systems.

## Verification by release

| Scenario | Expected result |
| --- | --- |
| v0.1.1 health and container | Minimal response, no configuration leak, no privileged credentials in image or APK |
| Missing, expired, wrong-project or invalid token | Protected endpoint returns 401 with no data |
| Forged role, clinic or child reference, including a caller active in two clinics | No unauthorized access or mutation |
| Former staff, revoked guardian or participant without duty on an existing session | Only independently authorized operations succeed |
| Own link review, Assistant confirmation or self-promotion | Denied |
| Failed grant creation, concurrent bookings or competing allocations | Atomic rollback, no overlap or excess allocation |
| Sensitive read and edit | Separate audit entries and preserved clinical history |
| Recovery, shared report and artifact inspection | Restored relationships, no exposed patient details or secrets |

## Role administration

Only the offline [setup command](../README.md#clinic-roles-and-first-administrator) creates the first administrator. Restrict shell and database access to trusted operators. The bootstrap event identifies the approved initial account. Retain operator execution evidence separately. Never supply identity through an HTTP bootstrap route.

There is no role cache. Changes use PostgreSQL READ COMMITTED, lock the scoped clinic row before the final authorization check and verify that at least one active ADMIN remains before commit. Failure rolls back the grant or status change and its event. This invariant covers application membership and grant changes. Do not disable the last administrator directly in Firebase or PostgreSQL. Recovery from external account loss requires a separately reviewed operator procedure.

Member list, detail and audit reads create scoped audit events in the same transaction. Change history returns mutation events only, keeping pagination independent of audit reads. The application never updates or deletes history. Restrict the runtime database role to SELECT and INSERT on role_events when provisioning production privileges. Retention and recovery ownership remain open under D-10.

## v0.4.0 patient privacy

Only scoped, active staff may query the directory. DTO validation and explicit mapping exclude actor, clinic, patient code, identity, role, status and audit metadata from editable fields. Guard and transaction checks protect reads and writes. A shared clinic lock coordinates with role changes. Creation locks the clinic exclusively for code generation. Patient updates also require the current revision. Staff access ends on the next authorized request after revocation.

Patient events contain internal references, action, server-generated request UUID, UTC time and changed field names only. Writes and mandatory audit inserts commit together. Read events include detail and audit access. Search and duplicate checks record every returned patient ID under one request UUID, or a null target for empty results. The Admin change history excludes read events. No public audit mutation route exists. Restrict the runtime database role to SELECT and INSERT on patient_events in production. Retention remains OPEN under D-10.

Operational logs must exclude URLs, search terms, bodies, authorization headers and profile values. GET search uses query parameters. Before deploying behind a proxy or Cloud Run, configure request-log exclusions or redaction for these paths and verify them. Never include patient values in crash telemetry or screenshots.

## D-04 · personal authorization and identity handling

Use the active account, clinic, patient and exact READ_PROFILE grant for personal reads. No membership is required. Any existing non-active membership, including suspension or revocation, denies access. Role assignment is independent and remains Admin-only. Neither PATIENT nor an email, phone, relationship claim or identity number proves entitlement. Archived patients and ended grants fail on the next request. Staff must verify the signed-in request and original evidence in person under the [D-04 checklist](BUSINESS_RULES.md). This records a human decision. The application cannot authenticate documents or establish government verification.

- Restrict submissions to the configured clinic code, six accepted requests per user per rolling hour and one open request per normalized name and birth date per account and clinic. Submission does no patient lookup. The same response applies whether a profile exists or not.
- Optional CCCD accepts 12 decimal digits. Compute HMAC-SHA-256 with a dedicated 32-byte secret scoped by clinic and requester UUIDs. Staff re-enter the original number for comparison if supplied. Missing or invalid keys block this path. No recoverable number or patient identity index is needed. Rotate only after resolving open requests or require fresh submissions.
- Store the submitted name, normalized name, contact phone, birth date and optional fingerprint only while open. Clear all five on approval, rejection, cancellation or expiry in the same transaction. Staff can explicitly expire open requests aged 30 days or more. There is no scheduled cleanup. Review stale requests regularly. Retain the decision, coded exchange and audit for accountability. No document copies, free text, raw identifiers or identity images in review evidence. Existing patient demographics are unaffected.
- Protect reviewer access to pending details and grant identifiers. Requester responses exclude fingerprints, evidence, staff audit and unrelated accounts. The server records successful reads and changes transactionally. Operational logs contain only request method, status and duration. Flutter never writes submitted evidence to disk.

## Catalog protection · v0.6.0

AuthGuard verifies identity. ClinicGuard and a transactional membership and role check authorize each catalog operation. Entity, history and audit lookups include the clinic. Service codes are display identifiers only. DTOs reject unlisted fields, actor overrides, unsupported currency and malformed prices. Staff reads use explicit projections. Price history exposes a staff actor UUID only to editors. Catalog audit is Admin-only and shares the existing event convention. Writes record changed field names and applicable price changes without storing descriptions in events. No deletion or history-edit route exists. A repeated create UUID returns conflict. Reload before retrying an uncertain save.

## Doctor schedules · v0.7.0

AuthGuard and ClinicGuard protect all schedule routes. Scheduling rechecks the account, membership and role in its transaction. It compares the server-derived actor membership with the target for doctor writes and otherwise requires Admin. Only active doctors in that clinic qualify, including for previews. Revocation preserves rows but prevents readback through the doctor endpoints. The selector returns only membership ID, display name and ownership flag. DTOs reject unknown fields, including nested IDs. Leave notes and reasons are not collected.

Each edit records a schedule event with clinic, doctor when applicable, internal actor, entity, action, changed fields, safe structured detail, version, generated request UUID and UTC time. Deletion preserves earlier events. Only Admin can read clinic audit pages. The request logger omits payloads and paths. Flutter clears the board on a session, clinic or role change and redirects on authorization failure. No personal grants or cached client roles authorize these requests.

## Appointment boundary · v0.8.0

Use the [appointment matrix](PERMISSIONS.md#appointment-permissions--v080) on every operation, including retries. The server derives source, actor, status, code, price, duration and end. Neither an LH code nor a submission UUID authorizes access. The SHA-256 fingerprint covers normalized IDs, start instant and reviewed service version. Keys persist for the lifetime of the appointment. Return the original appointment for an authorized identical retry. Reject incompatible reuse. No raw tokens or notes enter this record.

Return only candidate times and version for availability. Do not disclose leave reasons, staff contact information, other bookings or identities. Staff audit reads are Admin-only. The audit event references the booking for actor, clinic, doctor, patient, service and source. The API has no update or delete path. Keep the existing no-store policy and method/status/duration logging. Do not send notifications or collect symptoms during booking.

## Appointment management · v0.9.0

The server derives actor, clinic scope, actor context, action target, status, end and actual times. Specific DTOs reject arbitrary fields. The only personal mutation routes cancel or move. Recheck authorization after locking and before reading a retry receipt. The key includes internal actor, clinic, appointment, operation and submission UUID. Compare the normalized context, version, reason and move parameters by SHA-256. A retry returns only the appointment ID. Reload authoritative details. A stale version on a new intent fails. Failed transactions leave no success receipt.

Move availability requires authority for the named appointment and uses its patient and duration. Callers cannot pass an arbitrary exclusion. Personal and assigned-doctor timelines omit actor account IDs, actor context and private reasons. Management staff see operational context. The clinic audit remains Admin-only. Appointment events cover creation, confirmation, rejection, cancellation, moves, check-in, start, completion and no-show. Registration actor and time stay on the walk-in, and void evidence remains separate. Scope walk-in replay to clinic, actor and submission, and void to the arrival as well. No raw credentials or clinical notes enter history. Flutter keeps selections in memory and invalidates them on session or scope changes and authorization failures.

Follow the [development infrastructure and migration procedure](INFRASTRUCTURE.md) for target identity, current recovery evidence, approvals and immediate integrity checks.

Daily operations require fresh active staff authority. Doctor-only access is constrained before counting, and a personal grant cannot authorize these endpoints. Omit contact, identity documents, notes, prices and exception reasons. Polls create no patient audit stream. WALK_IN_ASSIGNED, WALK_IN_REASSIGNED, WALK_IN_UNASSIGNED, WALK_IN_STARTED and WALK_IN_COMPLETED record actor, context, timestamp, old/new doctor and status atomically. Clinic, arrival, actor, action and submission UUID identify retries. Compare expected version and supplied doctor after reauthorization. A same-doctor no-op stores only a receipt marked unchanged and never appears in history. Preserve original registration and void evidence.

## Clinical boundary · v0.11.0

Only the responsible active doctor can open a consultation. On each request, authenticate, check clinic roles, then lock and recheck the membership, account and assignment in the transaction. Scope record lookups by clinic, membership and immutable author. Return 404 outside that scope. Clinical reads and mutations write metadata-only clinical events in the same transaction. Denials use the existing status-only request log. No request body, identifier or note is added to generic logs.

The Android form keeps unsaved values in memory and disables personalized keyboard learning and suggestions. Access denial clears the form. Responses are private and no-store. There is no offline sync or patient publication. Clinical text renders as plain text. No signature certificate, tamper-proof storage or regulatory certification is implied. A privileged database owner is outside the trigger threat model.

## Staff Web boundary · v0.19.1

The [runbook](releases/v0.19.1.md) supersedes initial grant instructions. No Web register or bootstrap HTTP endpoint exists. Only POST /api/v1/staff consumes a staff cookie. Require application/json, a fixed custom header and exact trusted Origin even for login. Cross-origin requests receive no CORS permission. Proxy only from the trusted same origin, preserve Origin, restrict ingress, set HTTPS and reject untrusted Host values. Avoid caching responses. Use a dedicated origin without unrelated applications or third-party analytics. The explicit development origin is http://localhost:5173. Tests use a distinct numeric loopback origin. Production requires HTTPS.

The server generates 256 random bits, stores only a SHA-256 digest, and issues HttpOnly SameSite=Strict cookies scoped to /. HTTPS uses Secure and the __Host- prefix. No privileged browser storage. Rotate after login, password replacement, linking, verification and activation. Idle limit 15 minutes, absolute limit eight hours from login. Revoke on affected role and credential changes. Re-evaluate user, membership, roles and applicable policies on every protected operation. Local sessions are never accepted as Firebase tokens. Google authentication uses the Admin SDK including revocation checks and verified Google claims. Require a two-minute, session-bound one-use linking nonce and fresh auth_time after challenge start. Rejected linking never reassigns ownership.

Argon2id v1 uses 64 MiB, three passes, parallelism one, 16 random salt bytes and a 32-byte output. No truncation. Accept at least 15 non-padding characters within 512 UTF-16 units. Compare derived bytes in constant time. Use generic failure responses and dummy hashing for absent usernames. PostgreSQL fixed ten-minute budgets apply per username (10), source address (60), and factor operation per credential (10). The API uses the observed peer address. A shared reverse proxy shares this budget. Review trusted proxy boundaries and expiry cleanup before production.

TOTP uses OTPAuth, SHA-1, 30-second steps, six digits and one step of skew. Reject reused or older steps under lock. The 160-bit secret is wrapped with AES-256-GCM and credential ID as authenticated data, including pending enrollment. Enrollment expires after five minutes. Recovery values have 132 random bits and are stored as SHA-256 digests. Atomic deletion consumes one value. Never capture the QR, enrollment key, codes or cookies in screenshots or logs. Role history stays in role_events. Security metadata is append-only with a guard against update, delete and truncate. Restrict database ownership separately. Clinic admins cannot read unscoped failed logins.

Google sign-in does not assert Google MFA or PiDental TOTP. Force Local MFA only covers password sessions. Retain the provider boundary for future step-up decisions. No Web access to clinical, financial, appointment or report data.

## Staff workspace

Each business POST uses the staff cookie, exact Origin, JSON and X-PiDental checks. Reject bearer credentials, clinic headers and query strings here. Require active onboarding stage and home A/D/R membership. Sensitive directory changes require recent authentication. Business DTOs and services enforce scope and permissions. Never pass session metadata into Prisma audit writes. Use the Android endpoints only with their original authorization.

Status returns remaining absolute session lifetime and qualifying role names for navigation. Browser timers, account-change broadcasts and history restoration reloads limit stale views. The database session remains authoritative. Keep proof, codes, QR images, account details and business records out of diagnostics. Provider checks and physical device checks remain due under [DEC-12](releases/v0.20-campaign.md#mandatory-uat).

## Readiness controls

All API responses including environment mismatch carry server-generated correlation IDs and no-store. Never trust an incoming correlation ID. Compare hexadecimal key material case-insensitively. Android excludes application data from backup and transfer. Keep export limited to the existing report cache and explicit grants. See [audit](releases/v0.22.0.md) and [incident response](OPERATIONS.md).
