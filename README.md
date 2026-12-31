# PiDentalClinic

PiDental uses Android Google sign-in and the [NestJS API](backend/README.md). This clinic management product does not replace an official EMR. Clinic teams manage memberships, patients, services, schedules and appointments. Patients can book for themselves and authorized family members. Clinical encounters, Web and iOS remain future work.

## Configure Google sign-in

Use separate development and production Firebase projects. Enable Google in Authentication and register the Android application below. Run `cd android && ./gradlew signingReport` and register both SHA-1 and SHA-256 for the actual debug signing certificate. Repeat with distribution fingerprints before release. Download the updated google-services.json with the matching Android OAuth client and a web OAuth client for the ID token.

In the ignored backend/.env set GOOGLE_APPLICATION_CREDENTIALS to the private development service account JSON path outside the checkout, or use Application Default Credentials (ADC). Set FIREBASE_PROJECT_ID to the same project as Android. The development file can supply the project ID. Allow Firebase Auth user lookup for revocation checks. Cloud Run should use an attached least-privilege service account with ADC, NODE_ENV=production and an explicit FIREBASE_PROJECT_ID. Keep private keys out of images and Flutter.

## Run the backend

Use Node 24.11+ LTS or Node 26. Keep PostgreSQL credentials only in the ignored backend/.env or server environment. See [backend configuration](backend/README.md) for separate runtime and migration settings. From the repository root in a dedicated terminal run

```sh
cd backend
npm ci --ignore-scripts
npm run build
npm run db:validate
# Confirm both database URLs target the intended development branch first.
npm run db:deploy
npx prisma migrate status
npm run db:check
PORT=8080 npm start
```

Verify [liveness](http://127.0.0.1:8080/api/v1/health) and [database readiness](http://127.0.0.1:8080/api/v1/health/ready). Expect 200 with ok and ready respectively. Without database settings the development API still starts but readiness returns 503.

## Run Flutter on an Android emulator

Place the Firebase Android configuration for `vn.pidental.pi_dental_clinic` at `android/app/google-services.json` before building. This local file is ignored by Git. Google Services and the Firebase BoM initialize the native default app without Analytics.

Use the installed Flutter SDK, Android SDK and JDK 17. Launch a visible Google Play Android emulator and replace ANDROID_DEVICE_ID with its ID. Run from the repository root in a second terminal.

```sh
flutter pub get
flutter devices
adb devices -l
adb -s ANDROID_DEVICE_ID shell getprop sys.boot_completed
flutter run -d ANDROID_DEVICE_ID --dart-define-from-file=config/development.example.json
```

The template contains only the API origin http://10.0.2.2:8080, which reaches the host from the emulator. For local overrides copy it to ignored config/development.json. Never pass backend/.env to Flutter. The debug build allows HTTP only for 10.0.2.2. Use an HTTPS origin for other hosts. Profile and release builds require HTTPS and omit the connectivity panel.

Debug checks liveness first (4 seconds), then readiness (12 seconds). Missing configuration or an unreachable API leaves the shell usable offline. A reachable API with failed readiness has a separate message. Use **Kiểm tra lại** after restarting the API. No polling runs in the background.

## Automated tests

```sh
scripts/test-all.sh
```

Start Docker. The [adaptive runner](docs/TESTING.md#adaptive-android) manages local test emulators automatically. The [testing guide](docs/TESTING.md) lists prerequisites, ports and isolation guarantees. No real Google account or Neon connection is needed. Use focused tests during development and run the complete command once for final release verification.

## Development APK

With both backend checks passing, run

```sh
dart format lib test integration_test
flutter analyze
flutter test --reporter failures-only
flutter build apk --debug --dart-define-from-file=config/development.example.json
```

The debug APK is at `build/app/outputs/flutter-apk/app-debug.apk`. The development application ID is `vn.pidental.pi_dental_clinic`. Release-mode checks use the existing development signing configuration. Distribution signing is deferred.

## Documentation

- [Project instructions](AGENTS.md), [requirements and decisions](docs/REQUIREMENTS.md) and [business rules](docs/BUSINESS_RULES.md)
- [Architecture](docs/ARCHITECTURE.md), [database](docs/DATABASE.md), [permissions](docs/PERMISSIONS.md) and [security](docs/SECURITY.md)
- [Ordered Android release specifications](docs/ROADMAP.md), [progress](PROGRESS.md) and [changelog](CHANGELOG.md)

## Verify authentication

For a separate real-provider smoke check, launch the normal development app on a signed-out emulator. Use a dedicated synthetic Google test account. Cancel the chooser once, retry, and verify the welcome name and email. Restart without clearing data and verify the same profile. Sign out, try Back, then sign in again. Confirm one internal user and one identity in development without printing personal data. Do not capture account screens or log bearer tokens.

GET /api/v1/auth/me requires a Firebase ID token. The server checks revocation and returns 401 for invalid sessions, 403 for denied accounts and 503 for unavailable dependencies. The app retries 401 once with a forced refresh. Local logout clears this device's session. Sign-in itself creates no staff or patient permissions.

Run `npm run lint && npm test` in backend. For the concurrency integration test, apply the migration to an empty disposable loopback PostgreSQL database named auth_test. Set TEST_DATABASE_URL for that database only and run `node --test dist/tests/test/provisioning.integration.js` after npm test. This test writes synthetic accounts. Never point it at Neon.

## Clinic roles and first administrator

v0.3.0 keeps new accounts unassigned. Sign in to the normal Android build and use **Xem mã tài khoản** to obtain the internal application UUID. Confirm the intended administrator independently before setup. Do not use an email, a Firebase UID or a membership ID in the command.

Only a trusted operator with explicit authorization for that account should run the following from the repository root. Check the server environment, database and branch before applying reviewed migrations. Keep the direct migration connection separate from the runtime role.

```sh
cd backend
npm run build
npm run db:deploy
npx prisma migrate status
npm run bootstrap:admin -- '<approved-application-user-uuid>' '<clinic-name>' --confirm-initial-admin
```

The command creates the single primary clinic and first grant atomically. An identical retry leaves existing rights unchanged, even if the original grant has since ended. Changing the UUID or clinic name is refused. There is no HTTP bootstrap. Do not use this command for recovery or regular administration.

Refresh with **Cập nhật quyền**. Under **Quản lý thành viên**, add an authenticated account by its UUID, search existing members by name or email, then open **Quản lý vai trò** and confirm changes. The administration screen can suspend and reactivate membership. Review changes under **Lịch sử phân quyền**. Clinic and role selection only control navigation. See [permissions](docs/PERMISSIONS.md), [REST endpoints](docs/ARCHITECTURE.md) and [unattended tests](docs/TESTING.md).

## Patient profiles (v0.4.0)

Use the [development migration workflow](backend/README.md) after verifying the direct connection targets the intended development branch. Run `npm run db:deploy` and `npx prisma migrate status` from backend. Migration 202612300001_patients preserves existing accounts, grants and events.

For an unattended demonstration use `./scripts/test-all.sh`. For a manual check with an already authorized test account, select a clinic and a staff role, then **Bệnh nhân**. An Admin or Receptionist can select **Thêm bệnh nhân**, enter a synthetic name, save and search for the generated BN code. Try two synthetic names with the same phone, inspect the warning and confirm only when appropriate. Open an active profile to edit. An Admin can archive, filter **Hồ sơ đã lưu trữ**, restore and check **Lịch sử thay đổi**. Doctors and assistants see basic information only. Patient and unassigned accounts have no directory access.

Use synthetic data only. A profile does not create or link an account. See [business rules](docs/BUSINESS_RULES.md), [permissions](docs/PERMISSIONS.md) and [API](docs/ARCHITECTURE.md).

## Patient linking and family access (v0.5.0)

Apply `202612300002_patient_access` using the verified development migration workflow above. The configured clinic code defaults to `primary` (server override `LINK_CLINIC_CODE`). For optional CCCD comparison provision a dedicated random 32-byte hex `LINK_HMAC_KEY` in the backend process environment. Development also reads ignored backend/.env and backend/.env.link. Keep the key stable across instances and pending reviews. No keys belong in Flutter. See [security](docs/SECURITY.md) and [API routes](docs/ARCHITECTURE.md).

1. Use synthetic profiles only. Sign in, open **Hồ sơ của tôi**, then **Liên kết hồ sơ bệnh nhân**. Enter the clinic code, name, birth date, contact phone and relationship. A child can use a representative’s phone without CCCD. Acknowledge privacy and submit.
2. Check **Yêu cầu liên kết**. The requester can cancel or respond to a request for documents. No patient matches are shown.
3. A different Admin or Receptionist opens **Yêu cầu liên kết** from home. Confirm the request reference on the signed-in requester’s screen, search by patient code, verify original documents in person and complete the applicable checks. Confirm approval or choose a rejection reason. Inspect **Lịch sử xét duyệt**.
4. Refresh the personal screen and switch profiles. To remove just one connection, use **Từ bỏ quyền truy cập** or have staff open **Bệnh nhân** → **Tài khoản được liên kết**, choose a reason and confirm. Check again from the original session.

Run `./scripts/test-all.sh` for the isolated demonstration without Google account selection. See [test coverage](docs/TESTING.md).

## Dental service management (v0.6.0)

Apply `202612300003_service_catalog` with the verified development migration workflow. No prices or services are seeded. Select a clinic and a staff role, then **Dịch vụ**. The category icon opens **Nhóm dịch vụ**. Admins and Doctors can create an active category, choose **Thêm dịch vụ**, enter a whole VND price and optionally enter minutes and a description. **Chỉnh sửa** confirms price changes. Admins can also archive, restore and inspect the audit trail.

Use `./scripts/test-all.sh` for synthetic examples. See [permissions](docs/PERMISSIONS.md), [price rules](docs/BUSINESS_RULES.md), [API](docs/ARCHITECTURE.md) and [release checks](docs/releases/v0.6.md). Patient browsing, scheduling, treatment and billing remain outside this catalog.

## Doctor schedules and availability (v0.7.0)

Open **Lịch làm việc** as clinic staff. Select a doctor and week, tap a date for details or use the calendar edit icon for a day off, a partial block or replacement hours. Admins and the doctor can replace the weekly template. Enter a duration in **Khung giờ khả dụng** to preview future starts in Asia/Ho_Chi_Minh. An empty template has no regular working hours.

**Schedule-derived availability is not a booking guarantee.** The staff schedule preview alone checks no appointments. Use the booking flow for actual availability. See the [release](docs/releases/v0.7.md), [API](docs/ARCHITECTURE.md), [permissions](docs/PERMISSIONS.md) and [isolated checks](docs/TESTING.md).

## Appointment booking (v0.8.0)

Apply the [additive migration](docs/DATABASE.md#appointment-storage--v080) to the verified development database. Under **Yêu cầu liên kết**, the reviewer can explicitly approve viewing and booking after verifying the applicable authority. Existing profile-only grants stay unchanged. Changing authority requires withdrawal and a new review. A service needs a duration and active category. Set up active doctors and working hours first.

Open **Đặt lịch khám** for an authorized patient or **Lịch hẹn → Tạo lịch hẹn** for a staff booking. **Lịch hẹn của tôi** includes staff bookings for authorized patients. Availability results are not reservations. A successful submission creates one pending reservation. Appointment prices are estimates. No treatment, billing or notification occurs. See [rules](docs/BUSINESS_RULES.md#booking-rules--v080), [API](docs/ARCHITECTURE.md#appointment-api--v080) and [verification](docs/TESTING.md#appointment-checks--v080).

## Appointment management (v0.9.0)

Open **Lịch hẹn** to filter by appointment code, date or status. Admin and Receptionist can also filter by doctor and patient, confirm arrivals, handle cancellations and missed visits, and move bookings. Assigned doctors use **Bắt đầu khám** and **Hoàn thành buổi khám**. Completion records operational timing only. It creates no medical record or invoice.

Under **Yêu cầu liên kết**, verify authority to cancel and move separately from viewing and booking. Existing grants require a new review to change permissions. Authorized patients and family members use **Lịch hẹn của tôi** up to and including 120 minutes before the appointment. Contact the clinic after that cutoff. Revoking access leaves appointments intact.

Use **Lịch hẹn → Tiếp nhận bệnh nhân** for walk-ins. Register missing patients in Patient Management first. Select a patient and confirm. If the patient has an eligible scheduled visit, the app opens that booking. A waiting arrival has a TN code and reserves no time. Use **Hủy tiếp nhận** with a reason to correct mistakes.

See [workflow](docs/BUSINESS_RULES.md#appointment-management--v090), [REST API](docs/ARCHITECTURE.md#appointment-management--v090), [migration](docs/DATABASE.md#appointment-management--v090) and [tests](docs/TESTING.md#appointment-management--v090).

### Daily schedule and patient queue · v0.10.0

On Android open **Lịch hẹn** then **Lịch khám hôm nay** (Admin or Receptionist) or **Lịch khám của tôi** (Doctor). Pick a date, search by name or code, and choose **Danh sách**, **Dòng thời gian** or **Danh sách chờ**. Use **Chưa phân công** to find walk-ins. Assignment does not reserve a slot. Only the assigned doctor can start or finish a visit. Pull to refresh or wait 30 seconds. See [operations](docs/BUSINESS_RULES.md#daily-operations--v0100) and [release checks](docs/TESTING.md).

### Treatment records · v0.11.0

After starting a consultation, the assigned doctor uses **Lịch khám của tôi → Khám bệnh**. Save incomplete work with **Lưu bản nháp**. Review the saved content before **Ký xác nhận**. Complete the visit separately. Reopen a completed signed record from **Danh sách → Hồ sơ khám** to append a correction. See the [clinical specification](docs/releases/v0.11.md).
