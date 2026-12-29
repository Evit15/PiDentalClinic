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
- Use Supabase PostgreSQL and Supabase Authentication.
- Use PostgreSQL row-level security (RLS) for authorization.
- Use database RPC and Supabase Edge Functions for server-side business logic.
- Reserve Firebase Cloud Messaging (FCM) for future notifications.
- Do not use a standalone backend server or Redis.
- Exclude image storage from the initial scope.
- Prefer free-tier services.

## Development rules

- Use a feature-first architecture. Keep implementations simple and maintainable.
- Use English for source code and Vietnamese for the initial UI.
- Store all database changes as SQL migrations.
- Never expose service-role keys in the client.
- Never commit secrets or real patient data.
- Enforce authorization at the database or server level.
- Ask for clarification when business requirements are ambiguous.
- Implement one release at a time. Target approximately five hours of development per release.
- Do not implement future releases automatically.
- Run formatting, static analysis, and tests after implementation.
- Update CHANGELOG.md and PROGRESS.md after implementation.
- Do not commit, push, or deploy without explicit approval.
