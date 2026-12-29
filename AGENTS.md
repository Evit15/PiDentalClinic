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
- Use Firebase Authentication with Google first and phone OTP later. Verify Firebase ID tokens with the Firebase Admin SDK in NestJS. Use independent internal user UUIDs.
- Enforce RBAC, clinic isolation and resource permissions in the backend. Never trust client roles or clinic IDs. Flutter accesses business data only through REST.
- No Supabase dependencies in the target stack. Removal of the v0.1 client is pending v0.1.1 implementation. No Redis or image upload.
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
