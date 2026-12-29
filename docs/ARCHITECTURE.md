# Google Cloud ready architecture

**Target design.** The checked-in [v0.1 foundation](releases/v0.1.md) still contains a Supabase client. The [backend foundation](../backend/README.md) implements health and persistence tooling. Flutter migration remains pending in [v0.1.1](releases/v0.1.1.md). Firebase sign-in starts only with separate approval for v0.2.0.

Keep one clinic initially, test isolation with two synthetic clinics and retain the [original product requirements](REQUIREMENTS.md). Android comes first. Web and iOS remain future phases.

## Proposed repository structure

Keep the existing Flutter project at the root. The backend foundation exists. Flutter HTTP integration and future feature modules remain proposed. Create feature folders as their releases need them.

```text
/
  android/                       Android host
  lib/
    main.dart                    Time zones and ProviderScope
    app/                         GoRouter, theme, Vietnamese localization
    core/                        Public API settings, HTTP client, VND and date helpers
    features/<feature>/
      presentation/              Screens and Riverpod controllers
      data/                      REST repository and DTO mapping
      domain/                    Plain Dart rules when needed
  config/                        Public development template only
  test/                          Flutter unit and widget tests
  pubspec.yaml
  pubspec.lock
  backend/                       Independent Node package
    src/
      main.ts                    NestJS bootstrap, validation and OpenAPI generation
      app.module.ts
      common/                    Shared request context and errors
      database/                  Prisma lifecycle
      modules/<feature>/         Controller, DTOs, service and scoped queries
    prisma/
      schema.prisma
      migrations/                Reviewed PostgreSQL SQL
    test/                        API, isolation and transaction tests
    openapi.json                 Generated contract
    package.json                 Use a separate backend lockfile
    Dockerfile
    .dockerignore
    .env.example                 Names and placeholders only
  docs/
```

No Flutter path migration, workspace orchestrator, microservices or shared language runtime. Use one Docker-compatible NestJS TypeScript modular monolith. Each feature owns its writes. Controllers handle HTTP, services apply policy and coordinate transactions, and Prisma accesses PostgreSQL. Avoid generic repositories and extra modules until reused. Only health and infrastructure belong in v0.1.1.

## Request flow

1. Flutter uses a Riverpod-provided REST client and a public API base URL. Keep English identifiers, Vietnamese messages, whole VND and Asia/Ho_Chi_Minh calendar dates. Keep Android sharing behind an adapter. Route checks are for navigation only.
2. From v0.2.0, Firebase Authentication handles Google sign-in. Flutter sends the Firebase **ID token** over HTTPS as a bearer credential. The NestJS guard verifies it with Firebase Admin SDK for the expected project and resolves the internal user UUID. Later phone OTP links to the same Firebase account through a verified flow. No automatic patient linking.
3. The API derives the clinic from server configuration and current access records. A user without membership may use only explicitly allowed onboarding actions. Check [RBAC and resource scope](PERMISSIONS.md) for every operation, including children, searches and reports.
4. A NestJS service runs each atomic command in one [Prisma transaction](DATABASE.md#transaction-boundaries). Return a minimal response after commit. Update affected Riverpod providers. Clear sensitive state on logout, access denial or account change. Keep sensitive results in memory only.
5. The backend owns totals, availability and authorization. Refresh stale records on conflicts. Preserve financial request IDs across retries. Do not blindly repeat writes after a timeout.

## REST and OpenAPI

Use versioned paths under `/api/v1`. Generate the OpenAPI document from NestJS controllers and DTOs. Review contract diffs alongside the Flutter adapter and API tests. Keep the contract available as a build artifact without enabling public interactive documentation in production.

| Contract | Behavior |
| --- | --- |
| GET /api/v1/health | Minimal public liveness status only. No user, environment, connectivity or database details |
| GET /api/v1/health/ready | Read-only PostgreSQL check through the runtime pool. Return 200 ready or a sanitized 503 without connection details |
| POST /api/v1/account/bootstrap | From v0.2.0, verify the token and ensure one internal account for the caller. Safe to retry. No client-selected account or privileges |
| GET /api/v1/me | From v0.2.0, verified caller's internal identity. Add authorized clinic context and roles in v0.3 |
| Feature operations | Later releases define validated inputs, permitted output fields, bearer requirements and applicable error cases before shipping |

Use UUID strings, ISO 8601 UTC timestamps and date-only values for birthdays. Represent bigint VND as integer decimal strings on the wire to avoid JavaScript precision loss. Map stable error codes to Vietnamese text. Use 400 for invalid input, 401 for invalid identity, 403 for forbidden actions, 404 for inaccessible individual records where existence is sensitive, and 409 for business conflicts. Never forward database or token errors verbatim.

## Environments and future deployment

| Environment | Compute and persistence |
| --- | --- |
| Development | Local NestJS process or Docker container with Neon PostgreSQL over a standard PostgreSQL connection. Use disposable local PostgreSQL for isolated tests and offline migration rehearsals |
| Production target | Same stateless container on Google Cloud Run, with Cloud SQL for PostgreSQL and a separate controlled migration step. No provisioning approved |

Bind the container to 0.0.0.0 on the injected PORT and close resources on shutdown. Keep durable state outside the instance. Reuse one bounded Prisma pool per process. Limit maximum instances times pool size below the database connection budget with headroom for migrations and administration. See the [Cloud Run container contract](https://cloud.google.com/run/docs/container-contract).

Apply the same migration history to each environment. No production data exists in the current shell. Do not promote synthetic Neon data to production. Before cutover verify clean migration, upgrades, permissions, connection limits and isolated restore. If real data ever needs transfer, require a separately approved reconciliation and rollback plan.

## Deferred integrations

- Firebase Cloud Messaging and Google Cloud Scheduler support v0.19 reminders. An authenticated scheduled request invokes a NestJS handler. Claim due PostgreSQL jobs atomically, then deliver outside the transaction and deduplicate retries. No Redis or resident timer.
- Firebase Crashlytics requires privacy and telemetry review. Google Cloud Storage is reserved for explicitly approved future images. Neither belongs in the current Android release scope.
- Google Secret Manager is the future runtime secret source. Keep backend secrets out of Flutter, source control, container layers and logs.

## Risks and OPEN decisions

| Decision point | Risk and action |
| --- | --- |
| v0.1.1 | Choose supported Node, NestJS, Prisma and PostgreSQL versions, lock dependencies and confirm a free development connection or use isolated PostgreSQL tests. Decide the local emulator API address and debug transport without weakening production HTTPS |
| v0.2.0 | Confirm Firebase project separation, Android signing fingerprints, D-02 logout and revocation policy, and identity conflict handling. Reject wrong-project tokens |
| Before business features | Resolve [D-03 through D-09](BUSINESS_RULES.md#decision-register) as applicable. Include negative authorization tests with every protected endpoint |
| Before production | Approve region, data residency, connectivity, service identities, scaling limits, budget, migration operator, rollback and D-10 recovery targets. Cloud SQL and other usage may incur charges. No paid infrastructure is authorized |
| Scheduling and telemetry | Decide service identity, retries, device privacy, redaction and retention before enabling integrations |
