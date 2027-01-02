# PiDental infrastructure

Use this inventory for every release and resume. It contains no credentials or connection strings.

| Property | Last confirmed configuration |
| --- | --- |
| Provider | Neon PostgreSQL |
| Environment | Development |
| Project | gentle-band-38891252 |
| Branch | br-quiet-recipe-br6bc6e1 |
| PostgreSQL | 18.7 verified independently on pooled and direct DEV connections, 2027-01-01 |
| Database | neondb |
| Last confirmed History window | 6 hours |
| Scope | All branches |
| Confirmation | 2026-12-30, owner reported Neon Console settings and reconfirmed this configuration in the v0.10.0 resume instructions |

## Production replacement checkpoint · 2027-01-01

| Environment | Authority and operator evidence | Independent checks |
|---|---|---|
| DEV | Existing project and branch above, preserve unchanged | Pooled and direct verified TLS, 18.7 (180007), UTF8, only plpgsql, 18 migration checksums, zero pending. |
| Replacement PROD, verified SQL identity · activation blocked | pidental-prod-pg18 · `old-boat-02048738` · AWS Singapore, Free · production, never expires · 0.25–2 CU · one database, one compute · zero kB displayed | Operator-executed independent pinned TLS probes matched direct and pooled owner, branch `br-broad-field-brbm4cjm`, neondb, 180007. No agent-held owner credentials. |
| Former PROD, retirement pending | pidental-prod · `icy-water-91218654` · `br-lingering-block-br6e5ch6` · neondb · PG17 | Read-only incident investigation only. No role writes, upgrade, rename, delete or active use. Previous owner snapshot predates the failed attempt. |

Only DEV and replacement PROD are authoritative. The former is excluded from active tooling. New direct `ep-sweet-cell-br696yem.c-6.ap-southeast-1.aws.neon.tech`, pooled `ep-sweet-cell-br696yem-pooler.c-6.ap-southeast-1.aws.neon.tech`. Guard pins are in backend/src/common/targets.ts and backend/verification/neon-targets.mjs. B07 database credentials bound. No deployed runtime or HTTPS origin.

Historical pre-binding 2027-01-01 operator-executed report — both connections read-only, expected owner and role management. Only public user schema owned by pg_database_owner. No non-system relations, application schema, business tables or migration history found. Three proposed roles absent. PUBLIC CONNECT, TEMPORARY and schema USAGE, no PUBLIC CREATE. Two default ACL rows, nine grantable entries, zero non-system definers and zero extra logins under the existing classification. See [incident and effective access](releases/v0.21.0.md#independent-b07-preflight). This report does not establish former-project state.

Operator confirmed region and plan. Restore from history available on production, six hours configured, displayed point 2027-01-01 23:05 ICT (16:05 UTC) at minute precision. No independent exact earliest/latest boundaries, management session or restore test. Reverify before recovery-dependent work. Never infer recovery from local credentials or historical evidence.

**B07 PASS · 2027-01-02 ICT.** Operator executed the one approved server-side binding on old-boat-02048738 / br-broad-field-brbm4cjm / neondb. COMMIT acknowledged, independently committed by pg_xact_status. Both routes matched 180007 and three roles. Independent authentication passed for pidental_runtime pooled, pidental_inspect direct with read-only default, and pidental_migrate direct for offline use. Each is NOINHERIT without superuser, role/database creation, replication, RLS bypass, ownership, direct grants, persistent CREATE or membership, inheritance or SET path to neon_superuser. Each has one incoming owner administration edge without SET or INHERIT. PUBLIC CONNECT, TEMP and public USAGE remain. No PUBLIC CREATE. Provider roles and exact nine default privileges matched, with no application path. No unexpected logins, writable schemas, accessible relations, executable definers, application objects or migration history. Both one-time authorizations consumed. Never replay provisioning.

Operator-supplied sanitized live SQL evidence supersedes earlier absence and pending records. No agent access to Production credentials. This proves login and least privilege on an empty target only. No deployment, schema initialization, migration, activation or recovery test. The original COMMIT failure is unresolved. The later aborted XX000 attempt fits documented rejection of pre-hashed passwords. The exact response body was not retained. Server-side binding with original parameter values and SCRAM storage configured succeeded. Production verifiers were never read. No independent guarantee about provider telemetry. Encrypted Upload Key backup and runtime key restoration remain pending.

DEV rechecked after binding on both routes. Version 180007, 18 matching migration checksums, zero pending, no Production roles.

## Neon credential binding

[Neon role management](https://neon.com/docs/manage/roles) documents rejection of client-generated password hashes at COMMIT (XX000). Never send SCRAM verifiers or MD5 digests as passwords, including via psql's client hashing. This is a provisioning restriction. Continue using SCRAM-SHA-256 for PostgreSQL storage and authentication. The consumed B07 retry used unsupported input. The observed error fits this incompatibility, but the exact HTTP status and response body were not retained. The first failure remains unresolved.

The pre-binding replacement direct owner metadata on 180007 showed server SCRAM configured, empty inventory and zero B07 roles. Statement, duration and sampling triggers were off. Error parameters were suppressed, error statements restricted and errors terse. Nested statement tracking was off. No pgAudit logging or auto_explain activity was detected by the inspected settings. Non-error parameter suppression was **not** enabled. [PostgreSQL logging](https://www.postgresql.org/docs/18/runtime-config-logging.html) applies that length limit when a non-error statement log is emitted. It does not enable logging. If logging changes, a parameter may be visible. Do not infer provider retention, actual credential storage or successful provisioning from these settings.

Keep client SQL static and credentials out of arguments, shell history, environment, SQL editors, files, monitoring exports, logs and evidence. Require verified TLS and the reviewed owner connection. Recheck storage and all visible logging conditions inside the transaction before each binding. A transaction-local value is readable inside its own session until cleared. Server-side password DDL necessarily handles plaintext. Review nested SQL, error context, statistics, drivers and provider visibility. Neon receives the original value for policy checks. PostgreSQL storage encryption cannot guarantee that provider telemetry or privileged infrastructure never sees it. No settings changes, logging resets or credential rotation are authorized. See [B07](releases/v0.21.0.md#independent-b07-preflight).

## PostgreSQL major standard

**Approved major: 18.** The operator approved standardization on 2027-01-01. The PG17 incident exception is read-only, outside both active environments. PostgreSQL 17 release results remain historical. Future major changes require explicit approval, compatibility testing and recovery review.

| Component | Database evidence |
|---|---|
| Docker Compose and backend image | No Compose file. The API image is a client. Always use the approved major in any future Compose database service. |
| Backend integration, Prisma replay, integrity, concurrency, rollback and mobile snapshot | scripts/test_all.py database() uses postgres:18-alpine and checks the running major on both disposable servers. |
| Staff Web, payment, notification and history benchmark | backend/verification/staff.mjs, payments.mjs, scripts/notifications/verify.sh and scripts/history_benchmark.py pin postgres:18-alpine and verify the major before use. |
| B07 | Real disposable Docker PG18 with SCRAM and temporary storage. Replaces previous embedded 17.5 fixtures. Original 17.12 historical evidence stays separate. Only former-target diagnosis expects PG17. |
| Azure DevOps | No pipeline manifest or verified remote CI service. v0.22.0 templates must provision explicit PostgreSQL 18 services and verify server_version_num in each job. No Azure resources changed. |

PostgreSQL 18 Docker uses /var/lib/postgresql as the volume root with a versioned data directory. Use new disposable containers and no persistent mounts for testing. Never delete, overwrite or reinitialize an existing volume. A changed image tag cannot upgrade an existing volume.

Before and after each persistent migration compare project, branch, database, host and `current_setting('server_version_num')::int / 10000` on both authenticated endpoints in both environments. Record full versions, extensions, encoding, collation, checksums and recovery evidence. Block persistent migration, provisioning and activation on mismatched, unknown or incomplete evidence. Require same-major regression. Do not reuse an old project ID, credential or retention claim for a replacement.

## Routine work

Follow the [permanent operator-assisted console policy](../AGENTS.md#permanent-operator-assisted-external-console-access) for all providers. Use authorized CLI, API or MCP access only within scope. Personal browsers and existing sessions are off limits. The operator performs all console steps. For [Phase B verification](releases/v0.21.0.md#operator-verification), collect one sanitized response before dependent work. Never infer write approval from the response.

Reuse this configuration for development, read-only inspection, testing and release continuation. Automatically verify both connection targets with read-only queries. Use authenticated read-only Neon management API, CLI or MCP access when available. If unavailable, record current recovery availability as **not independently verified** in PROGRESS.md and continue non-destructive work without requesting another retention confirmation. Investigate any target or settings discrepancy before relying on it.

## Operations that depend on recovery

The inventory describes configuration only. Before each new persistent migration or recovery operation, verify current retention, the available recovery interval and coverage of the intended point. If live evidence is unavailable, pause that operation and request fresh evidence. Never infer recoverability from a previous checkpoint. Record evidence and its actual date separately from this inventory.

## Usage checkpoints and migration continuity

Follow [session rules](../AGENTS.md#session-start-and-usage-checkpoints) before and after migrations. Do not begin a persistent migration in HANDOFF_PREPARATION or SAFE_STOP. Record approval, exact SQL checksum and preflight evidence in [progress](../PROGRESS.md) before applying. Immediately verify integrity even if usage drops. Record verified state or the precise outstanding check in [the handoff](SESSION_HANDOFF.md). After interruption inspect actual migration status and checksums before any retry. Usage information cannot establish database recovery or grant permission.

## Before a persistent migration

1. Reuse the inventory and independently compare both runtime and migration connections with the project, branch and database using read-only database queries. Apply the [major-version gate](#postgresql-major-standard). Stop on mismatch or missing evidence.
2. Check current retention and recovery availability through authenticated read-only Neon API, CLI or MCP when available. Historical settings alone never establish current recovery. Resolve discrepancies and missing recovery evidence before proceeding. Record fresh confirmation and its source.
3. Review SQL, replay on isolated PostgreSQL, verify status, checksums, drift and compatibility. Capture row counts, integrity digests and a fresh database UTC recovery point within the verified window.
4. Obtain separate explicit approval for each exact migration and target. Revalidate immediately before applying. Immediately verify status, schema, data, constraints and runtime access within the recovery window. Stop on unexpected changes. Record evidence in PROGRESS.md.
5. Never reset development, change settings, provision paid resources or touch production under this procedure. Restores require separate approval.

## Owner Console observation · 2026-12-30

The owner transcribed Backup & Restore for **pi-dental-clinic**. Its only branch is named **production**, marked default and shown as the restore source. Despite the branch label, the inventory IDs above are the PiDental development target. This does not authorize changes to a production environment.

Restore from history was available. The Console stated “Instantly restore this branch to any point in the past 6 hour history window.” The displayed selection was 2026-12-30 13:55 GMT+07:00 (Asia/Saigon), equivalent to 06:55 UTC. This was a displayed point only. Neither exact recovery boundary was displayed or independently verified. No snapshots or snapshot schedule were present. No restore or settings change was performed.

Use this as dated owner evidence of the rolling interval and feature availability. For each migration check the age and coverage of the specific database UTC point and revalidate before applying. Never treat this observation as permanent proof or infer exact restore limits. Continue routine checks without asking for unchanged settings.

## v0.12.0 owner observation · 2026-12-30

At approximately 14:39 GMT+07:00 (Asia/Saigon) the owner rechecked Backup & Restore for pi-dental-clinic. The default branch and selected source were production, the development branch identified above. Restore from history was available for recent points, advertised as “Instantly restore this branch to any point in the past 6 hour history window.” The selection displayed 14:39 local (07:39 UTC). Exact earliest and latest recoverable times were not displayed or independently verified. No settings change, snapshot or restore authorized.

## v0.13.0 owner observation · 2026-12-30

At approximately 15:39 ICT (08:39 UTC) the owner observed Backup & Restore for pi-dental-clinic. The default branch and selected source were production, the recorded development branch. Restore from history was available with a six-hour rolling window. The displayed point was 03:39 PM Asia/Saigon, GMT+07. The read-only baseline at 08:38:47 UTC lies within that advertised window. Only minute precision was visible. Exact endpoints were not independently verified and no restore was tested.

The owner explicitly approved only `20261230130000_treatment_plans` with SHA-256 `a3b8f3f48f239be699b067ca2845be9456cc266b576fa2a3a7a2bde133f7a9bc` on gentle-band-38891252 / br-quiet-recipe-br6bc6e1 / neondb. See [execution record](../PROGRESS.md#v013-treatment-plans). This approval cannot be reused.

Applied once at 08:41:07.411 UTC on 2026-12-30. Both connections verified 14 successful checksums, unchanged data and prior guards, 13 new enabled triggers and exact function bodies. Prisma status current and zero drift. No restore, snapshot or setting changes. Populated execution tests used isolated PostgreSQL only.

## v0.15.0 owner observation · 2026-12-31

At approximately 08:11 ICT the owner saw pi-dental-clinic, production (default and source), Restore from history available with six hours configured, displayed point 08:11 Asia/Saigon GMT+07 (01:11 UTC). No IDs, database or exact boundaries shown. No restore tested. Both SQL connections independently matched inventory at 01:18 UTC. Revalidate live coverage of the actual baseline before migration.

2026-12-31 · Owner explicitly authorized only 20261231090000_internal_invoices SHA-256 f55f33f4711e9dd5eb2d375bffb381fd4777a91444dce8fc67654f84a3600008 on Neon Development gentle-band-38891252 / br-quiet-recipe-br6bc6e1 / neondb. Refreshed Console for pi-dental-clinic production (default and source) at approximately 08:27 ICT displayed 08:27 Asia/Saigon (01:27 UTC), Restore from history available for six hours covering 01:25:23 UTC. Minute precision, exact endpoints unverified, no restore tested. Recheck before execution.

Authorized 20261231090000_internal_invoices applied once 2026-12-31 01:29:13.304 UTC at 19% usage. Both inventory connections verified 15 checksums, Prisma current and zero drift, prior 45 tables and 27 clinical and other trigger digests unchanged, four empty billing tables, 63 validated constraints, seven enabled triggers, six matching function bodies, unique reservation, replacement and clinic number indexes. Populated lifecycle, immutability and concurrency tested on identical isolated SQL only. No restore, setting change or corrective migration. Never reapply.

## Android test host

Apple M3 Pro, 11 CPUs, 18 GiB, macOS 15.8.1 with Hypervisor.Framework. PiDentalGoogle uses API 35 Google Play arm64-v8a. Managed PiDental_API35_1 uses the same API and image with a 10 GiB data partition. Launch overrides select 2 GiB RAM and two cores. API 30 default is unsuitable. Local managed AVD provisioning and startup are authorized. Use the [adaptive runner](TESTING.md#adaptive-android) for discovery and policy. No Neon dependency for test execution.

## v0.16.0 payment authorization · 2026-12-31

Owner explicitly authorized only 20261231110000_payments SHA-256 d4df320c56c3029fa500dbdb0a0f58ba987ed58d4bc20e1a8a2b6205400a4d79 once on gentle-band-38891252 / br-quiet-recipe-br6bc6e1 / neondb. Owner reported pi-dental-clinic, production default and restore source, Restore from history available for six hours at approximately 10:49 ICT (03:49 UTC). Covers 03:29:46.221 UTC within advertised interval. Minute precision only, no independent endpoint verification or restore test. No other change authorized.

Applied once 2026-12-31 03:51:54.780 UTC. Both connections verified 16 checksums, all 49 previous table digests and 34 existing trigger definitions unchanged. Prisma current and zero drift. Empty ledger, 26 validated constraints including four foreign keys, seven valid indexes, both triggers enabled and six SQL function bodies matched. No existing invoice rows. Populated procedure compatibility and invalid writes exercised only on isolated PostgreSQL. No snapshot, restore or settings change. Never reapply.

## v0.19.0 development messaging inspection · 2026-12-31

The existing Firebase development identity passed the read-only IAM check for cloudmessaging.messages.create. The Firebase Android application inventory did not contain vn.pidental.pi_dental_clinic.automated. The isolated runner uses a demo project and synthetic tokens. No Firebase app, credentials, job or scheduler created. No external message sent. Recheck registration and use only a synthetic Play emulator before claiming provider delivery.

## v0.19.0 notifications authorization · 2026-12-31

Owner approved exactly 20261231150000_notifications SHA-256 c4bbb65f30995e09ffdab7a63247b418ca70cd73dae27c5cc3bd385846604be6 once on Neon Development gentle-band-38891252 / br-quiet-recipe-br6bc6e1 / neondb subject to all safety checks. Owner reported pi-dental-clinic, production (Default) source, 15:25 ICT (08:25 UTC) Asia/Saigon, six hours configured. Required 15:15:54 ICT (08:15:54 UTC) falls within that advertised interval. Observation assumes capture at the displayed time, minute precision. Exact endpoints not independently verified. No restore tested. No other migration, restore, reset, snapshot or setting change authorized.

Applied once at 08:27:47.715 UTC after revalidation at 08:27:43–44 UTC. Both targets verified all 17 migration checksums at 08:28:02 UTC. Prior 50 tables and 36 trigger digests unchanged. Four empty new tables, 11 valid indexes, four enabled triggers and four SQL function bodies matched. Runtime SELECT on notice_schedule succeeded. Initial verifier expected 15 constraints and stopped at 35. Read-only classification verified 20 NOT NULL, eight foreign keys, four primary keys and three checks, all valid. Prisma current and zero drift. No corrective SQL, reapplication, restore, configuration change or snapshot. Authorization consumed.

## Persistent development FCM test registration · 2026-12-31

Owner approved exactly one Android registration for vn.pidental.pi_dental_clinic.automated, nickname PiDental FCM Test, in existing Firebase Development examplegcm123. Compared the project number, state and existing app ID with ignored local configuration. Exact package absent before a single create request. The local operation-name validator stopped before polling. Subsequent read-only inventory found exactly one ACTIVE match with the specified name. Its downloaded client and project matched. Do not repeat creation. No OAuth or IAM edits. Preserve the original android/app/google-services.json and the demo project for unattended regression.

For authorized synthetic FCM tests reuse that registration without further approval. Use the existing local development Admin identity on the host only. GET projects/examplegcm123/androidApps through Firebase Management v1beta1. Check all pages and require exactly one active package and nickname match. GET its name followed by /config, decode configFileContents from base64 and verify the project, application ID and client package. Store only in a private ignored temporary directory (0700, file 0600). Copy to the isolated automated build only. Never log the response or registration tokens. Keep credentials out of the APK. Delete temporary config after verification. Stay on a Play emulator with synthetic accounts, isolated data and a single validated device target. If absent or mismatched stop and request separate approval. Never create a registration as a fallback.

Live smoke result 4fb934665cf240bda06191dd217bbdfd. The supplemental serial workflow used a private Android copy on emulator-5554 with the registered test client as the default Firebase app for Messaging. A named demo-pidental-test app provided Auth Emulator sign-in against disposable PostgreSQL and NestJS. No production auth overrides. Query only that isolated database for the unique synthetic fixture registration. Restrict each Admin send to the automated package, data-only version 1, fixture notification UUID and kind. Keep token transfer in memory. Verify Admin acceptance, service callback, active Android shade title and body, and tap through the protected screen separately. Exercise foreground, HOME background and process absence after am kill. Do not use force-stop for the cold send. All three passed. Removed temporary config and automated installation. Authorization to create this registration has been consumed.

## Firebase Development Web · 2026-12-31

Owner authorized exactly one PiDental Admin DEV registration for Google linking in examplegcm123. Tracker c2286b30 checked ACTIVE project ID and number against Android, enumerated zero Web apps, issued one creation request, then verified one ACTIVE matching Web app and unchanged IDs and states for both Android packages. Client project, app ID and auth domain matched. No Hosting, IAM, OAuth, domain or production change. Creation approval consumed.

Reuse this app without further approval. Retrieve projects/examplegcm123/webApps via Firebase Management v1beta1 and match exactly one active nickname before reading its /config. Store only projectId, appId, apiKey and authDomain as VITE_FIREBASE_ plus uppercase field name in ignored admin-web/.env.development.local (0600). Never put Admin credentials in Vite. Production must supply its own project and client settings. Registration alone does not verify Google authentication.

## v0.19.1 preflight · 2026-12-31

Read-only Firebase Identity Toolkit inspection 7b05f4e7 verified Google enabled, localhost and examplegcm123.firebaseapp.com authorized. Use localhost for development. No OAuth, IAM or domain edits.

Owner reported Neon Development pi-dental-clinic, production (Default) source, six-hour history and Console point 19:18 ICT (12:18 UTC, Asia/Saigon GMT+07). The 19:17:10 ICT baseline is covered assuming capture at the displayed minute and continuous branch history. Exact retention endpoints not independently verified. No restore tested. This evidence grants no migration, restore, reset, snapshot or settings change. Revalidate freshness and SQL targets before any authorized application.

The Development Web SDK reached accounts.google.com through the Firebase popup on localhost and reported user cancellation after close. No credentials entered. A successful provider login and linked Android sign-in remain separate UAT.

## v0.19.1 migration applied · 2026-12-31

Explicit one-time authorization for 20261231193000_staff_identity SHA-256 b419a5a503deca0f1e9cb319798907e03891309d59876e35c6aea08aa9a1df3c consumed on gentle-band-38891252 / br-quiet-recipe-br6bc6e1 / neondb. At 12:33:57 UTC both targets matched the approved recovery conditions, 17 checksums, no previous application and unchanged baseline. Applied at 12:34:00.879 UTC. At 12:34:01–02 UTC both verified 18 successful checksums, unchanged 54-table digest and 40 prior trigger bodies, six empty tables, six primary keys, nine foreign keys, five checks, 15 valid indexes, enabled immutable event trigger and matching function. Prisma current, zero drift. No bootstrap, staff data creation, restore or settings change. Never reapply.

## v0.21.0 inventory · 2027-01-01

Both TLS connections returned the Development project, branch and database above. The endpoint stem is ep-polished-sky-brzuw8ps in ap-southeast-1. The Console name production still denotes the DEV branch. No current Neon management access or independent recovery confirmation.

Firebase Management listed one visible project for the local Admin identity. Development examplegcm123 and the following registrations were ACTIVE. This does not inventory other accounts.

| Client | Verified public app ID |
|---|---|
| vn.pidental.pi_dental_clinic | 1:400953476170:android:4598ac7bae5a4edba592b3 |
| vn.pidental.pi_dental_clinic.automated | 1:400953476170:android:f36ef05376b68bb2a592b3 |
| PiDental Admin DEV | 1:400953476170:web:9b2fc7fd0ed3886da592b3 |

The original Android file is preserved. The dev flavor uses its own ignored copy. Backend .env, local Admin JSON, Android files and Web local settings have owner-only access. No persistent MFA key was supplied to this shell. Preserve any existing key in operator custody. API probes do not verify staff enrollment.

### Phase B read-only discovery · 2027-01-01

The operator approved the DEV package above and PROD package `vn.pidental.pi_dental_clinic.prod`. Preserve existing DEV signing and registrations. Use the same authorized management accounts with separate projects. Google Sign-In is the approved provider. See the revised approval below before acting.

- The local identity is a DEV service account. Firebase and Cloud Resource Manager each listed only examplegcm123. The two Android and one Web registrations above remain ACTIVE. Both registered SHA-1 and SHA-256 match the signed DEV debug APK. No PROD signing inputs supplied. Do not reuse DEV fingerprints.
- The superseded candidate lookups and DEV billing lookup returned 403. Availability, owner inventory, effective creation permissions and billing are unknown. No signed-in Firebase CLI identity. No connected provider plugin or accessible console session.
- Neon management access unavailable. Both SQL endpoints matched the DEV identifiers and 18 checksums with zero pending migrations. Plan, recovery and other projects remain independently unverified. Proposed Neon display name `pidental-prod` must identify a separate project.

### Phase B revised approval · 2027-01-01

[B01–B08 scope and operator steps](releases/v0.21.0.md#phase-b-provisioning-approval). The following is operator-confirmed infrastructure. Earlier denied reads reflect the DEV principal's access. They do not contradict the operator's report. Never recreate either project.

| Resource | Operator-confirmed state | Remaining evidence |
|---|---|---|
| Google Cloud / Firebase PROD | PiDental PROD · ID `first-scarab-454506-e4` · number `350103281731` · Firebase enabled · Blaze after operator linked Cloud Billing | Authorized ownership, IAM, dependencies, apps, Auth users/provider, credential separation and actual usage |
| Neon PROD | `pidental-prod` · project `icy-water-91218654` · branch `br-lingering-block-br6e5ch6` · Free · PostgreSQL 17 · AWS Singapore `aws-ap-southeast-1` · 6 hours history | Confirm intended neondb, endpoint, empty application inventory and independent role access on pooled and direct SQL. Six hours is reported retention only. Require fresh recoverability evidence before migration. |
| Approved clients | Android `vn.pidental.pi_dental_clinic.prod`, Web PiDental Admin PROD without Hosting, Google Sign-In | Local IDs verified below. Android OAuth and Upload fingerprint evidence below. Distribution verification at v0.23.0 |

B01 and B06 are recorded as operator-completed. Do not relink billing, enable Firebase again or create another branch. Blaze supersedes the earlier Spark-only and no-linkage restrictions for this Google project alone. Target USD 0 actual provisioning usage. No actual spend independently verified. Preserve Development billing and Neon Free. No new paid workload, infrastructure or billing change without separate approval. See [future alerts](releases/v0.21.0.md#cost-monitoring).

DEV SQL identities still match on both connections with 18 checksums and none pending. No production SQL, migration, bootstrap, key issuance, deployment or DNS operation by the agent.


### Phase B client verification and custody

The operator reports Android and Web registration, Google provider enablement, refreshed Android download and execution of the Neon read-only query. Firebase Hosting was intentionally omitted. No repeated registration. See the subsequent operator evidence below.

| PROD registration | Public Firebase app ID | Local evidence |
|---|---|---|
| vn.pidental.pi_dental_clinic.prod | `1:350103281731:android:02c068acc18da03e5e74f6` | Package, project ID, number and app ID matched. Type 3 Web OAuth client belongs to the expected project. Refreshed type 1 Android OAuth client matches package and Upload SHA-1. |
| PiDental Admin PROD | `1:350103281731:web:131ed82c4ab3f1325e74f6` | Web project ID initially pointed to DEV. Corrected that field to first-scarab-454506-e4. App ID, number and auth domain now agree. Public API key differs from DEV. |

Both ignored files are untracked and owner-only (0600). DEV Android file matches the original byte-for-byte. DEV Web identifiers still match inventory. No DEV edits. Local metadata does not prove OAuth service status or successful login. Web PROD build passed locally. No release APK or distribution claim. Only a debug keystore existed before the approved Upload Key operation.

B08 generated two independent PROD keys once at `~/.config/pidental/production/runtime.keys` outside Git (directory 0700, file 0600). Preserve and back up securely before activation. Never regenerate on resume. Tested an in-memory synthetic MFA round trip and HMAC operation. Not activated. Firebase Admin identity and Neon credentials not available to this session. No IAM or key issuance. See [remaining work](releases/v0.21.0.md#remaining-phase-b-work).

### Upload Key and provider evidence · 2027-01-01

Operator SQL screenshot report matched icy-water-91218654, br-lingering-block-br6e5ch6, neondb, PostgreSQL 17 and zero non-system relations. This is point-in-time operator evidence. Independent connections, role permissions, recovery and migration status remain unverified. Operator reports firebase-adminsdk-fbsvc exists. No IAM permissions or live keyless access inferred.

The single authorized Upload Key was generated once. PKCS12, RSA 3072, SHA256withRSA, valid 2027-01-01 through 2057-01-01. The protected directory is ~/.config/pidental/production/android-upload (0700), containing pidental-upload.p12 and public upload.der (0600). Local Keychain service PiDental PROD Android Upload, account pidental-upload. No secrets recorded. Gradle verified private key access and the pinned certificate. No removable backup volume was mounted. Offline backup and recovery test pending. Preserve existing runtime.keys independently.

| Local Upload certificate | Public fingerprint |
|---|---|
| SHA-1 | `5A:EF:A8:91:F4:12:A5:37:F1:64:56:50:7A:48:D4:BA:BD:FD:63:CE` |
| SHA-256 | `81:E2:CF:70:E0:4F:66:B7:C4:86:35:77:FA:2C:91:87:DC:E8:68:F3:0E:EB:01:A9:AB:21:ED:09:78:30:DD:26` |

These identify locally signed artifacts only. Upload SHA-256 registration confirmed by operator. Future Google-managed Play signing fingerprints are unknown and must be registered separately. No Play enrollment, Azure updates or upload performed.

### B07 and recovery checkpoint

Operator reports all three pidental_inspect, pidental_runtime and pidental_migrate absent with NULL flags. Direct host ep-sweet-waterfall-bryuo3w3.c-6.ap-southeast-1.aws.neon.tech. Owner probe confirmed below. Restricted login verification outstanding. Latest PROD JSON contains types 1 and 3. Android package and SHA-1 match the existing upload DER. SHA-256 Console confirmation recorded below. DEV debug keystore and refreshed PROD JSON verified at 0600 with unchanged contents and ownership on 2027-01-01. See [inventory](BACKUP_INVENTORY.md) and [recovery](MACHINE_RECOVERY.md).

### Phase B operator evidence · 2027-01-01

Upload SHA-256 above **OPERATOR CONFIRMED MATCH**. Retain verified SHA-1, Android and Web OAuth, package and SDK evidence. Do not replace or regenerate.

B07 operator ran the pinned direct owner probe successfully. Target and empty baseline matched, zero proposed roles present. Owner had CONNECT, CREATE, TEMP, public USAGE and CREATE, role management, ownership and memberships. No other schema usage or read-only default. These are administrator results only. No owner access supplied to automation. Revalidate in the provisioning transaction.

Operator screenshot confirms the firebase-adminsdk-fbsvc account on first-scarab-454506-e4 enabled with no user-managed keys displayed. No IAM permissions inferred. pidental-api-prod on that project is PLANNED only. See [runtime dependencies](releases/v0.21.0.md#b08--keyless-runtime). No external changes.

### B07 provisioning incident · 2027-01-01

**BLOCKED**. Operator attempt reached the owner inventory inside a serializable transaction. At that snapshot the approved identifiers and PG17 matched, the owner checks passed, no proposed roles existed, and the checked non-system relation count was zero. The combined catalog gate failed before any role statement. No COMMIT sent by this path. Rollback attempted, acknowledgement unknown. Current state awaits the [read-only diagnostic](releases/v0.21.0.md#independent-b07-preflight). Do not infer current roles or provider trust from the earlier probe. Preserve [Keychain references, item 18](BACKUP_INVENTORY.md).

### Replacement ACL review · 2027-01-01

Operator-executed read-only follow-up confirms both pinned routes, PG 18.7, zero proposed roles and empty user relations. The two default ACLs passed exact_shape, provider_only and no_application_path. The nine grants cover future public-schema tables and sequences created by cloud_admin and granted to neon_superuser. None targets PUBLIC or the three application roles. The absence of an application membership path was checked before the logins existed. Require a fresh preflight and post-creation verification. No change to provider grants is indicated. No former incident result was supplied.


**B07 incident reconciliation superseding earlier pending diagnostics** — Former direct owner diagnostic matched PG17.12. Empty, all three proposed roles absent. Two provider ACLs passed all three policy flags. Zero extra logins or non-system definers. Original unconditional default_acl check alone rejects this snapshot. Original SQL error unavailable. No role DDL, password submission or COMMIT reached. No partial provisioning found. Preserve former target and Keychain item 18. Existing independent passwords suitable for first binding only if unused elsewhere and uncompromised. No rotation indicated by incident.

B07 BLOCKED — COMMIT OUTCOME UNKNOWN. Operator executed once on replacement PG18. No acknowledgement. Supersedes all earlier execution instructions. No retry, role changes, Keychain changes, migration or release commits. Read-only reconciliation required.


B07 BLOCKED — role inventory review. Operator read-only reconciliation on replacement direct and pooled 180007 found zero of three roles on both routes. No surviving B07 provisioning or partial set observed. No migration history, application objects or schema initialization. Provider defaults and PUBLIC checks passed. Catalog complete, no_unknown_roles false. Extra login count was not emitted. No independent application login attempted. Original COMMIT response and cause remain unknown. No retry.

DEV comparison only. Direct and pooled 180007, zero extra logins. Two [Neon reserved names](https://neon.com/docs/manage/roles) outside the prior list. Both NOLOGIN with zero ownership and no admin path. token_roles has no edges. neon_superuser is a member of neon_extension_manager with ADMIN, INHERIT and SET. No PROD classification inferred.


B07 BLOCKED — inventory reconciled, no surviving role changes. Replacement PG18.7 operator review confirms zero application roles, empty inventory, zero extra logins and exactly the two reserved non-login roles seen in DEV. neon_superuser is a member of neon_extension_manager with ADMIN, INHERIT and SET. No reverse path. token_roles has no edges. Neither has ownership, ACL dependencies or an administrator path. Prior direct and pooled absence evidence stands. State is consistent with rollback. No original response tag, SQLSTATE or proof of a specific failure mechanism. No role authentication or provisioning retry.


B07 blocked pending separate approval for one operator retry. Logs unavailable. Operator confirmed revealed primary direct owner credentials for the exact replacement endpoint with pooling off. Root cause unresolved. No telemetry change, restart, password reset, provisioning or other infrastructure change.


B07 BLOCKED. One-time operator retry consumed. COMMIT returned a control-plane error with SQLSTATE XX000. Fresh pg_xact_status confirmed aborted. Zero application roles and clean inventory. Independent logins not attempted. No further writes authorized. Preserve both ignored markers and all three existing Keychain entries. Original attempt remains unresolved.

The utility supplied locally generated SCRAM verifiers. [Neon role documentation](https://neon.com/docs/manage/roles) identifies this unsupported input as a cause of XX000 at COMMIT. This explains the observed failure pattern. The retry discarded the HTTP status and provider response body, so the exact rejection is unconfirmed. Disposable PostgreSQL acceptance cannot establish provider compatibility.


Isolated role testing approved and completed. Final B07 suite 50/50 passed, zero skipped. Real disposable PG18 stored all three synthetic credentials in SCRAM-SHA-256 format, verified by aggregate only. All three independent logins succeeded. Crossed credentials returned 28P01. The six parameter and binding statements observed via pg_stat_activity and the inspected pg_stat_statements entries contained no synthetic password. Unsafe grants rolled back. Replays were rejected. A strict local model of the observed provider roles and defaults used real transactions with simulated control-plane rejection and acknowledgement loss. Fresh status and catalog checks confirmed aborted with zero roles or committed with three independently authenticated roles. Local evidence only. Hosted Neon acceptance and provider telemetry remain unverified. Production last observed empty with zero roles. No live access or Keychain retrieval this batch. Prior approval consumed, both legacy commands and default client provisioning blocked.


**B07 PASS · 2027-01-02 ICT.** Operator executed the one approved server-side binding on old-boat-02048738 / br-broad-field-brbm4cjm / neondb. COMMIT acknowledged, independently committed by pg_xact_status. Both routes matched 180007 and three roles. Independent authentication passed for pidental_runtime pooled, pidental_inspect direct with read-only default, and pidental_migrate direct for offline use. Each is NOINHERIT without superuser, role/database creation, replication, RLS bypass, ownership, direct grants, persistent CREATE or membership, inheritance or SET path to neon_superuser. Each has one incoming owner administration edge without SET or INHERIT. PUBLIC CONNECT, TEMP and public USAGE remain. No PUBLIC CREATE. Provider roles and exact nine default privileges matched, with no application path. No unexpected logins, writable schemas, accessible relations, executable definers, application objects or migration history. Both one-time authorizations consumed. Never replay provisioning.

## v0.22.0 design checkpoint

2027-01-02 ICT. Both read-only DEV routes matched IDs and 180007 with 18 finished checksums. No fresh authenticated PROD or recovery assertion. Azure definitions now exist locally only. See [operations](OPERATIONS.md) and [sizing](FINOPS.md). Former PG17 host and ID absent from active application source search. Historical evidence of empty replacement and B07 does not prove former project data, recovery independence or external references. Preserve obsolete Keychain references under item 18. No retirement without fresh owner inventory and separately approved loss of history, endpoints and credentials.

### v0.22.0 operator decision

Cloud Run Web with a same-origin proxy approved. No service created. Standard iCloud ZIP exception replaces historical encrypted offline archive policy only for allowlisted local credential custody. [Inventory](BACKUP_INVENTORY.md) and [D-10 targets](MACHINE_RECOVERY.md#d-10-targets) control. Uploaded flag confirmed on macOS. No new service subscription. Provider disaster recovery remains independently unverified.

### Temporary iCloud synchronization exception · v0.22.1 onward

Check upload status once. When remote iCloud synchronization alone is unavailable, record **PENDING — OPERATOR WILL RESOLVE** and continue local finalization. Preserve the approved local ZIP and prior generations. Do not wait for sync, repeatedly retry, remove files or buy storage. Creation or verification by the approved hook, allowlist completeness, CRC and isolated restoration remain mandatory. Never report remote upload as successful without evidence.
