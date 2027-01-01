# PiDental machine backup register

Permanent companion to [machine recovery](MACHINE_RECOVERY.md). All rows belong to the operator. Last verified backup date unknown for every item. No VERIFIED BACKUP until an encrypted copy and isolated restore are tested and dated. Local presence is not backup. Review before Production activation. Keep critical gaps visible.

Each profile supplies the remaining row metadata. T1 critical, T2 rebuildable. S secret and R restricted project state require operator-only encrypted offline storage with decryption recovery separately vaulted. P public identifiers/configuration can be restored from verified Git or provider records, with offline encrypted copies recommended. V secrets require independent operator vault custody separate from archives. Capture on creation, change, rotation and before machine replacement. Capture work and journal at each checkpoint. Recheck provider access at every handoff. Step numbers give prerequisites, restore and verification in the runbook. Provider recovery requires authorized account access.

|ID|Scope / tier|Source and purpose|Loss and recovery / step|Status|
|---|---|---|---|---|
|01|Shared R1|.git refs, local branches, unpushed commits, index, tracked edits and reviewed untracked sources|Unique work lost without snapshot / 1|NOT VERIFIED|
|02|Shared R1|.release-tracking/active and version JSONL journals|Timing cannot be reconstructed / 1|NOT VERIFIED|
|03|Shared R1|PROGRESS.md, docs/SESSION_HANDOFF.md, docs/releases/, .release-tracking/*-final.md|Acceptance history lost unless committed or captured / 1|NOT VERIFIED|
|04|Shared P2|pubspec.lock, scripts, backend and admin-web package-lock.json, android/gradle/wrapper/gradle-wrapper.properties, firebase.json, Prisma history|Restore Git for reproducible builds / 2|NOT VERIFIED|
|05|DEV S1|~/.android/debug.keystore and signing settings|New key changes OAuth and installed update compatibility / 3|NOT VERIFIED|
|06|PROD S1|~/.config/pidental/production/android-upload/pidental-upload.p12, alias pidental-upload|Cannot sign with original key without copy and 07 / 3|BACKUP PENDING|
|07|PROD V1|Keychain service PiDental PROD Android Upload, account pidental-upload|Password not derivable from 06 / 3|NOT VERIFIED|
|08|PROD P1|Sibling upload.der and [both hashes](INFRASTRUCTURE.md#upload-key-and-provider-evidence--2027-01-01)|Re-export from 06 with 07 / 3|NOT VERIFIED|
|09|DEV P2|android/app/google-services.json and src/dev/google-services.json under that module|Re-download Android registration / 4|RECOVERABLE FROM PROVIDER|
|10|PROD P2|android/app/src/prod/google-services.json|Re-download after SHA verification / 4|RECOVERABLE FROM PROVIDER|
|11|Shared P2|admin-web/.env.development.local and .env.production.local, project IDs, app IDs, OAuth clients in [inventory](INFRASTRUCTURE.md)|Rebuild SDK files for login / 4|RECOVERABLE FROM PROVIDER|
|12|DEV P2|Automated registration and scripts/test_all.py demo fixtures|Transient client only, retrieve again / 4|RECOVERABLE FROM PROVIDER|
|13|DEV S1|backend/.env including both Neon URLs and Admin pointer|Restore or reauthorize DB connections / 5|NOT VERIFIED|
|14|DEV S1|Private Admin JSON referenced by GOOGLE_APPLICATION_CREDENTIALS relative to backend|Cannot redownload private key, replacement needs approval / 5|NOT VERIFIED|
|15|DEV S1|backend/.env.link LINK_HMAC_KEY|New key breaks link compatibility / 5|NOT VERIFIED|
|16|DEV V1|Operator-injected STAFF_TOTP_KEY, location unconfirmed|Missing key prevents factor decryption / 5|NOT VERIFIED|
|17|PROD S1|~/.config/pidental/production/runtime.keys, STAFF_TOTP_KEY and LINK_HMAC_KEY|Neither recoverable from hashes / 5|NOT VERIFIED|
|18|PROD V1|macOS Keychain service `PiDental PROD Neon`, accounts `pidental_runtime` (pooled), `pidental_inspect` (direct), `pidental_migrate` (offline direct). Operator prepared three independent passwords.|Preserve each existing entry. Replacement binding verified for all three routes. No automatic reuse or deletion. [B07 incident](releases/v0.21.0.md#independent-b07-preflight) / 5|BOUND · THREE LOGINS VERIFIED · BACKUP NOT VERIFIED|
|19|PROD V1|ADC runtime service identity and backend injection template in v0.21.0 runbook, no local PROD env assumed|Reauthorize without exporting tokens / 5|REAUTHENTICATION REQUIRED|
|20|DEV P2|config/development.json and tracked development.example.json|Recreate API_BASE_URL / 6|NOT VERIFIED|
|21|PROD P2|config/production.local.json, future approved HTTPS origin|Build blocked until supplied / 6|PLANNED|
|22|Shared P2|android/local.properties, ignored gradlew scripts/JAR, AVDs, dependency caches|Regenerate locally / 2|NOT APPLICABLE|
|23|Future V1|Azure Secure Files, protected groups, pipeline permissions and PiDental Play connection|Restore from independent originals and reauthorize / 7|PLANNED|
|24|Future V1|WIF trust, Secret Manager references and Cloud Run deployment/service identity|Recover manifests and provider access / 7|PLANNED|
|25|Future P1|Play App Signing certificate, SHA registrations|Recover public cert from Play Console / 7|PLANNED|

Profile suffix 1 means T1, 2 means T2. No database dumps, patient records, service logs, tokens, disposable fixture data or entire Keychain exports belong here. No cloud sync. Database recovery follows [separate controls](INFRASTRUCTURE.md#before-a-persistent-migration).

Run `python3 -B scripts/check_backup.py` at checkpoints and before activation. Exit 1 indicates review. PRESENT only indicates local file checks. The scanner checks known paths and flags unfamiliar ignored configuration by extension or location, without reporting names or values. It does not exhaustively scan ignored directories, personal stores, backups or provider resources. Review exclusions and new dependencies manually. Run `python3 -B scripts/test_backup.py` with synthetic fixtures. On 2027-01-01 the operator authorized 05 and 10 to change from 0644 to 0600. Content and ownership matched after the change. The checker exited 0. Backup statuses are unchanged. The PROD client file is public SDK configuration, unlike the private DEV signing key.

Activation gate — 06 offline backup PENDING. 07 and 17 recovery NOT VERIFIED. Complete encrypted backup and the [restoration drill](MACHINE_RECOVERY.md#b07-and-activation) in v0.22.0 before activation. No backup copy authorized by this record.

Both PG18 SQL routes matched. New PROD recovery must reconcile [environment and recovery evidence](INFRASTRUCTURE.md#production-replacement-checkpoint--2027-01-01). No replacement owner credential is held in the repository. Never infer a password backup from a project restore window.

Item 18 roles were absent before the replacement attempt. All three were absent after the original attempt. Original acknowledgement unavailable. Preserve entries unchanged. No backup verified.

B07 one-time retry markers under .release-tracking are local operational state. Exclude them from backups and restoration. Never recreate them during recovery. Preserve item 18 unchanged and establish actual transaction state before any further decision.

Item 18 remained unbound after the aborted retry, before successful server-side binding. Preserve the original credentials unchanged. No rotation, copy or backup verification.

For item 18 preserve separate existing passwords. Never restore a client-generated verifier as a Neon password. Follow [server-side SCRAM and credential handling](INFRASTRUCTURE.md#neon-credential-binding). No binding or backup verified.

The single server-side binding authorization is checkout-local operational state only. Exclude b07-pg18-server-binding-once markers from backups and restoration. Never rearm. Item 18 passwords unchanged, backup unverified.

Item 18 · 2027-01-02 ICT. All three original entries authenticated independently on replacement PROD after server-side binding. Preserve each entry and exclude consumed markers from recovery. No encrypted backup or restoration verified.
