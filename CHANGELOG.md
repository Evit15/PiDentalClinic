# Changelog

## Unreleased

### v0.1.1 — Backend foundation (partial)

- Added the NestJS REST service, versioned health endpoint, DTO validation, sanitized errors, JSON logs, development Swagger and generated OpenAPI contract.
- Added Prisma PostgreSQL tooling with separate runtime and migration settings, a read-only connectivity check, tests and a non-root Docker image with shutdown hooks.
- Separated PostgreSQL readiness from liveness and verified pooled runtime and direct CLI connectivity with read-only Neon queries. Added shutdown, retry and sanitized failure tests.
- Preserved Flutter v0.1. No business schema, authentication, cloud resources or deployment.

### Architecture planning history

- Planned client cleanup, a NestJS REST/OpenAPI modular monolith, Docker verification and portable Prisma migrations from Neon development to Cloud SQL production.
- Revised the identity model, backend authorization, risk register, recovery and future Cloud Run plan. Firebase authentication remains a separate v0.2.0 milestone.
- Added four pending foundation sessions and a pending backend identity session to the roadmap. No application, dependency or infrastructure changes.

### v0.1.0 — Project Foundation

- Initialized the Android-only Flutter project with Riverpod, GoRouter and a Vietnamese Material 3 home screen.
- Added optional public Supabase settings, a lazy client and a safe offline state.
- Added Vietnamese VND and clinic date formatting with unit and widget tests.

### Documentation

- Documented clinic requirements, architecture, database, permissions, business rules and security.
- Added the Android roadmap, 21 release specifications and a pending task checklist.
- Revised authorization, clinical and financial safeguards, decision dependencies and recovery planning.
- Re-estimated the same 21 Android milestones at 48 five-hour sessions with 76 pending tasks.

No release has been published.
