# PiDental machine backup register

Operator exception effective 2027-01-02 ICT. Standard ZIP, no password, **no archive encryption**. [Procedure and risks](MACHINE_RECOVERY.md). Applies only to allowlisted credential and local configuration inputs outside Git. No code, history, documentation, journal, caches, builds, personal sessions, database dumps or B07 consumption markers. Never back up the entire Keychain. T1 critical, T2 rebuildable, S private, V vault and P client settings. Owner controls recovery.

|ID|Scope / tier|Source and purpose|Loss and recovery / step|Status|
|---|---|---|---|---|
|01|Shared R1|.git refs, local branches, unpushed commits, index, tracked edits and reviewed untracked sources|Unique work lost without snapshot / 1|Separate operator recovery|
|02|Shared R1|.release-tracking/active and version JSONL journals|Timing cannot be reconstructed / 1|Separate operator recovery|
|03|Shared R1|PROGRESS.md, docs/SESSION_HANDOFF.md, docs/releases/, .release-tracking/*-final.md|Acceptance history lost unless committed or captured / 1|Separate operator recovery|
|04|Shared P2|pubspec.lock, scripts, backend and admin-web package-lock.json, android/gradle/wrapper/gradle-wrapper.properties, firebase.json, Prisma history|Restore Git for reproducible builds / 2|Separate operator recovery|
|05|DEV S1|~/.android/debug.keystore and signing settings|New key changes OAuth and installed update compatibility / 3|ZIP verified v0.22.0|
|06|PROD S1|~/.config/pidental/production/android-upload/pidental-upload.p12, alias pidental-upload|Cannot sign with original key without copy and 07 / 3|ZIP verified v0.22.0|
|07|PROD V1|Keychain service PiDental PROD Android Upload, account pidental-upload|Password not derivable from 06 / 3|ZIP verified v0.22.0|
|08|PROD P1|Sibling upload.der and [both hashes](INFRASTRUCTURE.md#upload-key-and-provider-evidence--2027-01-01)|Re-export from 06 with 07 / 3|ZIP verified v0.22.0|
|09|DEV P2|android/app/google-services.json and src/dev/google-services.json under that module|Re-download Android registration / 4|ZIP verified v0.22.0|
|10|PROD P2|android/app/src/prod/google-services.json|Re-download after SHA verification / 4|ZIP verified v0.22.0|
|11|Shared P2|admin-web/.env.development.local and .env.production.local, project IDs, app IDs, OAuth clients in [inventory](INFRASTRUCTURE.md)|Rebuild SDK files for login / 4|ZIP verified v0.22.0|
|12|DEV P2|Automated registration and scripts/test_all.py demo fixtures|Transient client only, retrieve again / 4|RECOVERABLE FROM PROVIDER|
|13|DEV S1|backend/.env including both Neon URLs and Admin pointer|Restore or reauthorize DB connections / 5|ZIP verified v0.22.0|
|14|DEV S1|Private Admin JSON referenced by GOOGLE_APPLICATION_CREDENTIALS relative to backend|Cannot redownload private key, replacement needs approval / 5|ZIP verified v0.22.0|
|15|DEV S1|backend/.env.link LINK_HMAC_KEY|New key breaks link compatibility / 5|ZIP verified v0.22.0|
|16|DEV V1|DEV STAFF_TOTP_KEY, no persistent source found|Missing key prevents factor decryption / 5|Test-only observed, no encrypted DEV factors|
|17|PROD S1|~/.config/pidental/production/runtime.keys, STAFF_TOTP_KEY and LINK_HMAC_KEY|Neither recoverable from hashes / 5|ZIP verified v0.22.0|
|18|PROD V1|macOS Keychain service `PiDental PROD Neon`, accounts `pidental_runtime` (pooled), `pidental_inspect` (direct), `pidental_migrate` (offline direct). Operator prepared three independent passwords.|Preserve each existing entry. Replacement binding verified for all three routes. No automatic reuse or deletion. [B07 incident](releases/v0.21.0.md#independent-b07-preflight) / 5|ZIP verified v0.22.0|
|19|PROD V1|ADC runtime service identity and backend injection template in v0.21.0 runbook, no local PROD env assumed|Reauthorize without exporting tokens / 5|REAUTHENTICATION REQUIRED|
|20|DEV P2|config/development.json and tracked development.example.json|Recreate API_BASE_URL / 6|ZIP verified v0.22.0|
|21|PROD P2|config/production.local.json, future approved HTTPS origin|Build blocked until supplied / 6|PLANNED|
|22|Shared P2|android/local.properties, ignored gradlew scripts/JAR, AVDs, dependency caches|Regenerate locally / 2|NOT APPLICABLE|
|23|Future V1|Azure Secure Files, protected groups, pipeline permissions and PiDental Play connection|Restore from independent originals and reauthorize / 7|PLANNED|
|24|Future V1|WIF trust, Secret Manager references and Cloud Run deployment/service identity|Recover manifests and provider access / 7|PLANNED|
|25|Future P1|Play App Signing certificate, SHA registrations|Recover public cert from Play Console / 7|PLANNED|

Generation 0 bk_credential_v0.22.0.zip, 12718 bytes, mode 0600. 17 entries verified locally by CRC and isolated byte comparison. 09a original registration and 09b DEV registration, 11d and 11p Web configuration, 18r runtime, 18i inspection, 18m migration. Remaining entry names equal inventory IDs. Restored 06 and 07 signed inert fixtures. Public certificate pin matched. Item 17 contains two distinct keys. No live PROD authentication performed. macOS reported uploaded, no error. No independent download test.

DEV files and environment lacked persistent MFA material. Test runners generate per-fixture values. Read-only DEV metadata showed no stored encrypted staff factors. If persistent DEV MFA is introduced, require an approved specific source for item 16 and extend the allowlist before use. No regeneration. Reconcile new ignored configuration with python3 -B scripts/check_backup.py. B07 approvals consumed permanently. See [infrastructure](INFRASTRUCTURE.md).

### Temporary iCloud synchronization exception · v0.22.1 onward

Check upload status once. When remote iCloud synchronization alone is unavailable, record **PENDING — OPERATOR WILL RESOLVE** and continue local finalization. Preserve the approved local ZIP and prior generations. Do not wait for sync, repeatedly retry, remove files or buy storage. Creation or verification by the approved hook, allowlist completeness, CRC and isolated restoration remain mandatory. Never report remote upload as successful without evidence.
