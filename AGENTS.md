# Dental Clinic Management System

## Product

- Build clinic management software. It must not replace an official electronic medical record system.
- Support five roles — Admin, Doctor, Receptionist, Assistant, and Patient.

## Platform strategy

- Target Android first, Web second, and iOS last.
- Use Flutter and keep business logic platform-independent.
- Do not implement Web or iOS features until explicitly requested.

## Technology stack

- Use Flutter and Dart with Riverpod for state management and GoRouter for navigation.
- Keep Flutter at the repository root. Use one Docker-compatible NestJS TypeScript modular monolith under backend/ with REST and OpenAPI. Target Google Cloud Run later.
- Use Prisma ORM with portable PostgreSQL migrations. Use Neon PostgreSQL for development and Cloud SQL for PostgreSQL in production. No Neon Auth, Neon Data API or provider-specific database features.
- Preserve the Android Google Services plugin, Firebase BoM and native Firebase initialization. Check for the ignored android/app/google-services.json and matching applicationId before building. If missing, locate the file or report the prerequisite instead of removing Firebase.
- Use Firebase Authentication with Google first and phone OTP later. Verify Firebase ID tokens with the Firebase Admin SDK in NestJS. Use independent internal user UUIDs.
- Enforce RBAC, clinic isolation and resource permissions in the backend. Never trust client roles or clinic IDs. Flutter accesses business data only through REST.
- No Supabase dependencies in the target stack. No Redis or image upload.
- Defer Firebase Cloud Messaging, Firebase Crashlytics, Google Cloud Storage, Google Cloud Scheduler and Google Secret Manager to their approved phases. Do not provision paid infrastructure.

## Development rules

- Use a feature-first architecture. Keep implementations simple and maintainable.
- Use English for source code and Vietnamese for the initial UI.
- Store all database changes as version-controlled Prisma SQL migrations.
- Never expose database credentials, administrative credentials or backend secrets to Flutter.
- Never commit secrets or real patient data.
- Enforce authorization in NestJS on every protected operation.
- Ask for clarification when business requirements are ambiguous.
- Implement one release at a time. Target approximately five hours of development per independently testable session within a release.
- Do not implement future releases automatically.
- Run formatting, static analysis, and tests after implementation.
- Update CHANGELOG.md and PROGRESS.md after implementation.
- Do not commit, push, or deploy without explicit approval.

## Backend and Android runtime workflow

1. For backend or Android integration changes, check existing listeners and devices first. Keep backend/.env local and ignored. Never print connection strings, pass that file to Flutter, or include credentials in screenshots, logs or build arguments.
2. In backend/ use npm ci --ignore-scripts when dependencies need installation. Run npm run build, npm run lint and npm test. Start the API with PORT=8080 npm start. Verify GET /api/v1/health and GET /api/v1/health/ready on 127.0.0.1 with bounded requests. Expect 200 ok and 200 ready. A readiness 503 is a database failure, even if liveness passes. Use only read-only checks for runtime verification.
3. From the root use flutter pub get, dart format lib test integration_test, flutter analyze and flutter test. Use flutter emulators and flutter devices to select or boot an Android device. Wait for sys.boot_completed with a deadline. Use an explicit device ID.
4. For a standard Android emulator pass --dart-define-from-file=config/development.example.json to flutter run and flutter test integration_test/backend_test.dart. The only client setting is the public API_BASE_URL origin. Use http://10.0.2.2:8080 in debug only. Keep profile and release HTTPS-only and keep connectivity diagnostics out of those builds.
5. Verify the Vietnamese connected state against backend request statuses and app-scoped Android logs. For changes to networking or packaging, repeat against the local Docker image using runtime credentials only, check offline behavior with the test API stopped, then verify retry after restart. Inspect artifacts for unintended settings without printing secret values.
6. Track the PIDs, containers and emulators started for the task. Bound startup, builds and integration checks, use --no-resident for unattended Flutter runs and shut down only processes you started. Record actual results and blockers in PROGRESS.md and update CHANGELOG.md. Stop at the approved milestone.
