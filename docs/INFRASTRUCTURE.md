# Development infrastructure

Use this inventory for every release and resume. It contains no credentials or connection strings.

| Property | Last confirmed configuration |
| --- | --- |
| Provider | Neon PostgreSQL |
| Environment | Development |
| Project | gentle-band-38891252 |
| Branch | br-quiet-recipe-br6bc6e1 |
| Database | neondb |
| Last confirmed History window | 6 hours |
| Scope | All branches |
| Confirmation | 2026-12-30, owner reported Neon Console settings and reconfirmed this configuration in the v0.10.0 resume instructions |

## Routine work

Reuse this configuration for development, read-only inspection, testing and release continuation. Automatically verify both connection targets with read-only queries. Use authenticated read-only Neon management API, CLI or MCP access when available. If unavailable, record current recovery availability as **not independently verified** in PROGRESS.md and continue non-destructive work without requesting another retention confirmation. Investigate any target or settings discrepancy before relying on it.

## Operations that depend on recovery

The inventory describes configuration only. Before each new persistent migration or recovery operation, verify current retention, the available recovery interval and coverage of the intended point. If live evidence is unavailable, pause that operation and request fresh evidence. Never infer recoverability from a previous checkpoint. Record evidence and its actual date separately from this inventory.

## Usage checkpoints and migration continuity

Follow [session rules](../AGENTS.md#session-start-and-usage-checkpoints) before and after migrations. Do not begin a persistent migration in HANDOFF_PREPARATION or SAFE_STOP. Record approval, exact SQL checksum and preflight evidence in [progress](../PROGRESS.md) before applying. Immediately verify integrity even if usage drops. Record verified state or the precise outstanding check in [the handoff](SESSION_HANDOFF.md). After interruption inspect actual migration status and checksums before any retry. Usage information cannot establish database recovery or grant permission.

## Before a persistent migration

1. Reuse the inventory and independently compare both runtime and migration connections with the project, branch and database using read-only database queries. Stop on mismatch.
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
