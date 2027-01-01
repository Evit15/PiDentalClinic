# Google Cloud ready architecture

**v0.1.1 baseline.** The Android debug shell checks the [NestJS backend](../backend/README.md) over REST. The previous client has been removed. v0.2.0 adds Firebase sign-in through AuthRepository in lib/features/auth. Riverpod restores the verified profile and GoRouter guards the home route. v0.3.0 adds clinic roles and v0.4.0 adds administrative patient profiles. Clinical encounters remain deferred.

Keep one clinic initially, test isolation with two synthetic clinics and retain the [original product requirements](REQUIREMENTS.md). Android comes first. The staff Web application adds home-clinic workflows from v0.20.0. iOS remains deferred.

## Proposed repository structure

Keep the existing Flutter project at the root. The backend foundation exists. The HTTP client calls the configured origin with versioned paths. Create feature folders as their releases need them.

```text
/
  admin-web/                     React staff administration client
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
| GET /api/v1/auth/me | Verify the caller, provision once and return the internal profile. Safe to retry. No client-selected account or privileges. Includes active clinic memberships and roles from v0.3.0 |
| Feature operations | Later releases define validated inputs, permitted output fields, bearer requirements and applicable error cases before shipping |

Use UUID strings, ISO 8601 UTC timestamps and date-only values for birthdays. Represent bigint VND as integer decimal strings on the wire to avoid JavaScript precision loss. Map stable error codes to Vietnamese text. Use 400 for invalid input, 401 for invalid identity, 403 for forbidden actions, 404 for inaccessible individual records where existence is sensitive, and 409 for business conflicts. Never forward database or token errors verbatim.

## Environments and future deployment

| Environment | Compute and persistence |
| --- | --- |
| Development | Local NestJS process or Docker container with Neon PostgreSQL over a standard PostgreSQL connection. Use disposable local PostgreSQL for isolated tests and offline migration rehearsals |
| Production target | Same container with separate Neon and Firebase projects under the [environment contract](releases/v0.21.0.md). Future Cloud Run deployment requires approval |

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

## v0.3.0 REST contract

All paths below use /api/v1 and require a verified Firebase bearer token. Only GET /auth/me provisions the internal identity. GET /clinics returns the same active membership array as the memberships field of /auth/me. Each entry contains membership ID, status, clinic ID and name, and active roles. An inactive membership is omitted. No role metadata comes from Firebase.

| Path below /clinics/{clinicId} | Operation |
| --- | --- |
| /members | GET with page and optional search. POST an existing userId to enroll without roles |
| /members/{memberId} | GET one scoped member |
| /members/{memberId}/roles | POST a role |
| /members/{memberId}/roles/{role} | DELETE a grant, retaining history |
| /members/{memberId}/status | PATCH status with ACTIVE, SUSPENDED or REVOKED |
| /role-audit-logs | GET changes by descending UTC timestamp and event ID |

All six paths require ADMIN. Lists return items, page (from 1) and hasMore, with 20 items per page. Member responses expose the membership ID, status, current grants and basic account identity. See [OpenAPI](../backend/openapi.json).

Riverpod loads authorized memberships through RoleRepository. It selects the first available clinic and role, preserves valid selections on refresh, and clears context on logout. GoRouter gates administration. Refresh after a mutation or authorization failure. Use manual refresh after external changes. REST permission checks always read PostgreSQL. The clinic lock works across Cloud Run instances with a common Cloud SQL database. No process-local lock or Redis is required.

## Patient management v0.4.0

PatientModule uses the existing AuthGuard and ClinicGuard. PatientService checks active grants again inside scoped PostgreSQL transactions. Only authenticated server context supplies the actor. The feature uses no storage service, additional search service or instance-local counter. The same SQL and locking strategy work across Cloud Run instances connected to Cloud SQL.

The resource root is `/api/v1/clinics/{clinicId}/patients`. See [OpenAPI](../backend/openapi.json) for DTOs.

| Method | Suffix | Behavior |
| --- | --- | --- |
| GET | root | page from 1, pageSize 1–50 (20 default), search, status ACTIVE by default, sort created or name with UUID tie-breaker. Returns items, page, hasMore |
| POST | root | Create with server code. Return 201. Review potential duplicates before resubmitting with confirmDuplicates true |
| POST | /check-duplicates | Up to five candidate codes, names, birth dates and statuses |
| GET | /{patientId} | Basic or administrative projection |
| PATCH | /{patientId} | Submit allowlisted changes and current version. Use null to clear optional values |
| POST | /{patientId}/archive or /{patientId}/restore | Admin only. Send current version |
| GET | /{patientId}/audit-logs | Admin only. Paged change events, newest first |

A stale revision, unconfirmed duplicate or archived edit yields 409. Scoped lookups hide inaccessible resources with 404. Unauthorized operations yield 403. No DELETE route exists.

Flutter keeps only the current directory page, selected detail or form in memory. The repository uses the authenticated client. Riverpod scopes the repository to a clinic and GoRouter checks staff access to /patients. The view is keyed by clinic and role. Disposal cancels search debounce and invalidates late responses. A denied request closes the view and refreshes authorization. No offline patient cache is created.

## v0.5.0 personal access

PatientAccessModule shares the configured AuthModule and Database with PatientModule. AuthGuard resolves the active internal account. ClinicGuard and the transactional role check protect staff review. Personal reads use PatientAccessService.requirePatientAccess(userId, clinicId, patientId, capability) and the same scoped predicate for lists. A user needs an active READ_PROFILE grant, active patient and active account. Absent membership is allowed. Any existing non-active membership blocks reads. PATIENT and staff roles confer no personal permission. Approval writes no membership or role. Appointment operations require separate capabilities. Future clinical services must define their own projections and capabilities. Unknown actions are denied.

The authenticated REST paths below are relative to /api/v1. Lists use page and pageSize (20 by default, maximum 50), returning items, page and hasMore. Request lists accept status. See [OpenAPI](../backend/openapi.json).

| Scope | Method and path | Result |
| --- | --- | --- |
| Personal | POST patient-link-requests | Submit to one configured clinic by code |
| Personal | GET patient-link-requests and GET patient-link-requests/{id} | Own reference, clinic name, relationship, timestamps, status and safe codes |
| Personal | POST patient-link-requests/{id}/cancel or /respond | Cancel or answer a question |
| Personal | GET me/patients and GET me/patients/{clinicId}/{id} | Grant and context IDs, clinic name, relationship, name, patient code and birth date |
| Personal | POST me/patient-access/{id}/relinquish | End own grant |
| Staff under clinics/{clinicId}/ | GET patient-link-requests, patient-link-requests/{id} or patient-link-requests/{id}/events | Queue, review details or decision history excluding own requests |
| Same staff scope | POST patient-link-requests/{id}/question, /approve, /reject or /expire | Locked decision and audit |
| Same staff scope | GET patients/{id}/access and POST patient-access/{id}/revoke | Active grants and individual withdrawal |

Flutter uses the authenticated REST client and Riverpod repository. GoRouter protects /personal and /reviews. The in-memory panel is keyed by session, clinic, role and patient. Profile selection fetches current data. A single returned grant is selected automatically. Resume, refresh and periodic 30-second checks on the open personal list clear unavailable profiles. Requests and review forms are transient. PostgreSQL holds locks, counters and audit history across server instances. The design works with Cloud Run and Cloud SQL using a shared server key and portable migrations. No services are provisioned.

## Service catalog · v0.6.0

CatalogModule in the existing NestJS monolith imports the configured authentication module. Under `/api/v1/clinics/{clinicId}` the resources `service-categories` and `services` support the same operations.

| Method | Path relative to resource | Behavior |
| --- | --- | --- |
| GET, POST | collection | Page or create. Search by name or service code, filter by status and optionally categoryId for services |
| GET, PATCH | /{id} | Detail or partial edit with version |
| POST | /{id}/archive, /{id}/restore | Change status with version |
| GET | /{id}/audit-logs | Admin event history |
| GET | /{id}/price-history | Service price history for editors |

Lists return items, page and hasMore. Page size defaults to 20 and caps at 50. Default status is ACTIVE. Send canonical decimal strings such as `"120000"` for VND. PostgreSQL bigint converts to text before JSON serialization. The Android app parses integers and formats Vietnamese currency. See [OpenAPI](../backend/openapi.json).

Flutter keeps search, pages, forms and history under a session, clinic and role key. The authenticated repository supplies paged categories to the selector and sends a stable UUID for form retries. Stale responses are discarded. A large catalog may need a searchable category picker later. There is no offline price cache. Database locks coordinate multiple future Cloud Run instances on Cloud SQL PostgreSQL without a provider-specific extension or local sequence. No deployment is required.

## Doctor scheduling · v0.7.0

The configured AuthModule and Database support ScheduleModule in the same NestJS application. The Flutter feature uses a clinic-scoped Riverpod repository, authenticated REST and a session/clinic/role-keyed board at `/schedule`. Business dates travel as YYYY-MM-DD. Flutter displays clinic-local hours regardless of device zone.

Routes below are relative to `/api/v1/clinics/{clinicId}`. A doctorId is a membership UUID. See [OpenAPI](../backend/openapi.json).

| Method and resource | Contract |
| --- | --- |
| GET doctors | Active choices, page and pageSize (default 20, max 50) |
| GET doctors/{doctorId}/schedule | date and days (default 7, max 31). Returns version, weekly template, daily exceptions and effective hours together |
| PUT doctors/{doctorId}/weekly-schedule | Replace all intervals with version and intervals containing weekday, startMinute and endMinute |
| PUT doctors/{doctorId}/schedule-exceptions/{date} | Create or replace by local date with version, kind and intervals |
| DELETE doctors/{doctorId}/schedule-exceptions/{date} | Body contains version |
| GET doctors/{doctorId}/availability | date and durationMinutes. One day of schedule-derived candidates with absolute UTC start/end |
| GET or PATCH scheduling-settings | Read zone, step and version. Admin updates slotIntervalMinutes with version |
| GET schedule-audit-logs | Admin event items newest first, same paging as doctors |

Scheduling.read resolves eligibility, the template and exceptions in a repeatable-read snapshot. The pure interval functions receive the current instant explicitly and return ordered candidate ranges. Nothing runs in the background. A stale edit returns 409 and requires a fresh read. The service is stateless across requests. PostgreSQL coordinates writers across future Cloud Run instances and Cloud SQL needs no extensions. No reservation, service assignment or patient endpoint is included.

## Appointment API · v0.8.0

Use the authenticated bases `/api/v1/me/appointments` and `/api/v1/clinics/:clinicId/appointments`. The personal controller derives the clinic from the active grant. The staff controller uses ClinicGuard and rechecks the operation inside the transaction. Both use Appointments and the v0.7 effective-day engine.

| Method and suffix | Contract |
| --- | --- |
| GET /patients | Personal choices with explicit booking grants. Staff use the existing patient directory |
| GET /services | patientId and optional search. Active services with duration, version and exact decimal string estimate |
| GET /doctors | patientId. Eligible membership IDs, display names and clinic today |
| GET /availability | patientId, doctorId, serviceId and local date. UTC start/end pairs and serviceVersion. At most 288 candidates |
| POST at base | patientId, doctorId, serviceId, serviceVersion, UTC start and UUID v4 submissionId. Returns 201 on creation or authorized replay |
| GET at base | Optional period past/upcoming, status, patientId, inclusive local from/to and staff doctorId. Ordered by start then UUID |
| GET /detail/:id | Scoped appointment projection |
| GET /audit | Staff base, Admin only. Creation events and participant IDs |

Paged reads accept page and pageSize (default 20, maximum 50) and return items and hasMore. See backend/openapi.json for DTOs. Booking conflict codes include APPOINTMENT_SLOT_UNAVAILABLE, PATIENT_APPOINTMENT_CONFLICT, DOCTOR_NOT_AVAILABLE, BOOKING_DETAILS_CHANGED and IDEMPOTENCY_KEY_CONFLICT (409). SERVICE_NOT_BOOKABLE and BOOKING_HORIZON_EXCEEDED use 400.

Flutter uses GoRouter, a Riverpod repository and route-local selections. Each request generation invalidates older responses. A new service version requires fresh selection and review. A conflict refreshes available times without choosing one. A network retry uses the same submissionId until the intent changes. No patient data goes to local storage. Future lifecycle and notification work must reauthorize the recipient and use committed appointment state.

## Appointment management · v0.9.0

Use the v0.8 personal and clinic appointment bases. Lists retain bounded pagination, date range, period, status and scoped patient and doctor filters. Add `code` for case-normalized LH search. Detail includes version, server-derived allowedActions and actual event times. Personal detail also includes cutoffMinutes. Actions are hints. Every request rechecks permissions.

| Method and relative path | Purpose |
| --- | --- |
| GET /:id/history | Paged timeline ordered by increasing appointment version |
| GET /:id/reschedule-doctors | Eligible doctor choices and current clinic date |
| GET /:id/reschedule-availability | Candidate intervals for doctorId and date using original duration |
| POST /:id/cancel or /:id/reschedule | Both bases. Moves require doctorId and UTC start. Staff include reason |
| POST /:id/confirm, /:id/reject, /:id/check-in, /:id/no-show | Clinic management. Rejection requires reason |
| POST /:id/start or /:id/complete | Assigned Doctor through the clinic base |
| GET /filter-doctors | Clinic management list filter |
| GET or POST /walk-ins | Clinic staff browse arrivals or submit patientId and submissionId. An appointmentId response directs the app to scheduled check-in |
| POST /walk-ins/:id/void | Staff submit reason and submissionId |

Appointment mutations require version and a v4 submissionId. On 409 reload detail and, for an unchanged appointment with a slot conflict, reload candidate slots. See backend/openapi.json for DTOs. Flutter keeps route-local intent keys, guards asynchronous loads by generation and reuses the booking date and slot controls. No persistent client cache is needed. Cloud Run instances can share PostgreSQL locking. A future daily schedule can read bookings and independent arrivals by local day. Future clinical records need their own authority. Future notifications must use committed versions and recheck recipient access. None of those integrations run here.

## Daily operations · v0.10.0

Under `/api/v1/clinics/:clinicId/appointments`, GET `daily-schedule` takes optional date, doctorId, view (desk or doctor), source, status and search (patient display name or visit code). View only narrows server permissions. The same repeatable-read snapshot returns local date, today, timeZone, serverNow, batched effective doctor schedules, current workload, filtered items, summary and ordered source:id references for waiting and current visits. The two sources retain independent identifiers and storage. The response rejects more than 500 doctor-scoped visits before text/status/source filtering or 100 eligible doctors with DAILY_LIMIT_EXCEEDED (422). There is no silent truncation. Counts do not depend on list rendering.

Use the existing appointment detail and mutation routes. POST `walk-ins/:id/{assign,reassign,unassign,start,complete}` takes version and UUID submissionId. Assignment and reassignment also require doctorId. Void retains its reason and accepts the version, required after the first change. GET `walk-ins/:id/history` returns registration and void metadata plus paged operational changes newest first. See backend/openapi.json for projections.

The Android appointment route uses its clinic-keyed Riverpod repository. Navigation to booking, registration and details disposes the dashboard. Returning fetches again. While visible in foreground it polls 30 seconds after success, backs off to 60, 120 and 240 seconds on failure, labels retained data stale, and supports pull to refresh. A monotonic clock advances displayed waits from the last server sample. Generation checks reject superseded selections. A new role, clinic or session discards local data.

## Clinical REST · v0.11.0

Use the same bearer session and clinic-scoped appointment base. Under `/api/v1/clinics/{clinicId}/appointments/clinical`, all successful calls return the restricted ClinicalView in [OpenAPI](../backend/openapi.json). GET returns 200 and POST returns 201.

| Operation | Synthetic body or behavior |
| --- | --- |
| POST open | `{"source":"WALK_IN","sourceId":"00000000-0000-4000-8000-000000000001"}` or APPOINTMENT. Retrieve existing or start a draft |
| GET {id} | Read exam, signing metadata and ordered additions |
| POST {id}/draft | Replace the complete draft, including nested lists. Omitted optional text clears it |
| POST {id}/sign | `{"version":2,"confirm":true}`. Repeating the successful input returns the signed view |
| POST {id}/addenda | `{"version":3,"sequence":1,"reason":"Test","content":"Synthetic addition","confirm":true}` |

Example draft with explicit uncertainty

```json
{"version":1,"dentition":"MIXED","complaint":"Test","assessment":"Test","allergyStatus":"UNKNOWN","allergyConfirmed":true,"allergies":[],"findings":[{"tooth":55,"kind":"NOT_ASSESSED"}],"diagnoses":[{"description":"Deferred","uncertain":true}]}
```

A 400 indicates invalid content, 403 missing authority, 404 unavailable resource and 409 a stale version, sequence or invalid state. Reload after a conflict with explicit consent to discard local changes. No independent child writes or delete routes exist. Resolve the patient from the source, never from the payload.

## Dental procedure API · v0.12.0

The authenticated clinical GET returns procedures ordered by creation time and UUID, with service snapshots, performing doctor attribution, teeth, encounter-local diagnosis references and ordered events. Select a detail by procedure UUID within that authorized result. The embedded list and history are unpaginated. The service picker uses the existing paginated active catalog.

POST `/api/v1/clinics/{clinicId}/appointments/clinical/{id}/procedures` returns the refreshed ClinicalView (201). Supply a new v4 submissionId per logical operation and current encounterVersion. Retry the identical request with the same key. A changed payload under that key, stale version or invalid transition returns 409. For an existing procedure also supply procedureId and version. No DELETE.

- CREATE saves a draft. RECORD directly records completed work. EDIT replaces documentation and links. These actions require serviceId, teeth and diagnosisIds, including empty arrays. An example tooth is `{"tooth":55,"surfaces":["MESIAL","OCCLUSAL"]}`. A diagnosis ID concatenates the encounter UUID, a colon and the returned diagnosis position. Preserve linked positions on examination saves.
- START and COMPLETE advance the state. Optional actual UTC startedAt and completedAt must be ordered, valid for the resulting state and no later than server time. The Android actions use server defaults.
- CANCEL requires cancellationReason and accepts explanation. See [OpenAPI](../backend/openapi.json) for the vocabulary. On signed records use the existing addendum route with optional procedureId. Events associate the addition with the original without changing its signed content.

## Longitudinal treatment plans · v0.13.0

The Doctor clinical screen uses the session-scoped appointment and catalog repositories. The examination route supplies an independently authorized encounter anchor. Its patient determines the list across visits. An anchor never unlocks another clinician's records. The same ClinicGuard, membership recheck and clinic transaction lock protect all requests including options and history. See [D-06](PERMISSIONS.md#treatment-plans--d-06-approved-2026-12-30).

Under `/api/v1/clinics/{clinicId}/appointments/clinical/{encounterId}/plans` the following calls use the [OpenAPI request schemas](../backend/openapi.json).

- GET returns ongoing, more and up to ten plans ordered by creation time then ID. Use zero-based page. GET options returns the owner's same-patient encounter IDs, diagnosis positions and unallocated completed procedures for selection.
- POST creates a draft with a unique requestId. The required anchor must belong to an ongoing consultation even without originId. Repeating a creation key conflicts.
- GET {id} returns the plan, effectiveRevisionId, progress, revisions newest first, ordered phases and items, decisions, logical execution and events. A historical item's execution reflects current work on its logical ID. Use the versioned events for chronology.
- POST {id} requires version, exact revisionId and action. SAVE replaces the ordered draft in one transaction. Omit logicalId for new items. PROPOSE freezes it. REVISE copies the effective revision or the initial proposal and requires a reason. ACCEPT and DECLINE record the doctor's report, method IN_PERSON or PHONE and optional note. Refusal requires a reason. Acceptance activates atomically. WITHDRAW requires a reason and retires only a pending replacement. The active revision stays effective.
- START, DEFER, RESUME, CANCEL_ITEM and COMPLETE_ITEM address logicalId. LINK additionally requires procedureId and explicit integer units. UNLINK corrects an allocation during execution with a reason and procedureId. COMPLETE closes eligible plans. CANCEL retains prior care. Deferral and cancellations require reasons.
- Conflicts return 409. Reload before editing again. Invalid input returns 400. Missing ownership returns 404 and missing role returns 403. No body, identifiers or clinical content enter request logs.

## Patient treatment history · v0.14.0

`GET /api/v1/clinics/{clinicId}/appointments/clinical/{id}/history` takes an encounter anchor. [OpenAPI](../backend/openapi.json) specifies the query and response. The active Doctor's clinic, membership, original user and anchor patient constrain **both** PostgreSQL roots before union. The patient identity and unfiltered overview counts share this scope. A missing or inaccessible anchor returns 404. Invalid parameters return 400. No additional writer or persistent projection exists.

- Visit creation dates the encounter, diagnoses and findings because individual observation times do not exist. Their positions identify rows within a visit. Draft positions and content can change. Signing and each addendum use their own timestamps.
- One procedure entry uses completion, cancellation, start or creation time in that order, with creation separately recorded. Status and service snapshots come from the procedure. A multi-tooth entry remains one event. Surface and tooth must match the same target. Counts include only completed procedures, regardless of plan allocations.
- Plan event versions identify creation, revision, proposal, decisions, execution and closure. Exclude draft saves and raw change payloads. Use revision creation, proposal or decision time where applicable and event time otherwise. Acceptance activates that revision. Titles and targets describe the referenced revision as stored, including later edits of mutable drafts. The plan status and reused v0.13 progress are current. Decisions are staff records, never signatures or legal consent.
- Use `kind`, `encounter`, `procedure`, `plan`, `tooth`, `surface`, `service` (UUID), literal case-insensitive `search` (1–80 characters), `from` and `through` (inclusive YYYY-MM-DD in Asia/Ho_Chi_Minh). Status filters narrow to the corresponding domain. VISIT with a service tests existence once. Add `snapshots=medical` only to VISIT to batch the selected page of dated medical and allergy fields. The UI preserves unconfirmed, unknown, explicitly absent and positive entries separately. Empty matches give an empty array. Names and codes come from historical rows. HTTP logging omits URLs and payloads.
- Limit 1–50, default 15, Android 10. Sort descending by event millisecond then bytewise event key (kind, UUID and version or position). Pass `next` as `cursor` with unchanged filters. The page starts strictly below that pair. A newer insert appears on refresh. An older insertion may appear later. Draft changes and status transitions can move entries. No snapshot spans requests.

The GoRouter page watches an auto-disposed Riverpod authorization scope. It keeps a single page and selected details in memory. It discards stale responses, clears on backgrounding or failure, rereads on resume and rechecks access every 30 seconds while idle. Denials exit the clinical workflow. A remote revocation is enforced on the next server request. An already displayed page can remain until the client detects it. No offline clinical store. The overview also reads the latest authorized visit and first plan page through existing services.

## Internal billing · v0.15.0 design

Follow [D-07](BUSINESS_RULES.md#d-07--internal-invoices) and [financial permissions](PERMISSIONS.md). NestJS owns transactions, version checks, invoice lines, yearly counters and append-only financial events. Gross is quantity times snapshot price. Subtotal sums gross. Subtract line discounts then the invoice discount to obtain total. Freeze on issue. Only cancellation may follow issue. Cancellation is terminal. Keep reservations separate from clinical writes and derive future settlement from independent allocations.

### Billing REST contract

Under /api/v1/clinics/{clinicId}/invoices require Firebase bearer authentication and [billing roles](PERMISSIONS.md). GET returns newest first. Filter by patientId, creation date (YYYY-MM-DD ICT), status or search (number, code, name). GET /{id} includes ordered items and authoritative totals. GET /procedures/{patientId} projects completed sources and allocation state. GET /{id}/audit requires Admin. Lists use zero-based page, 25 entries per page.

POST accepts requestId (UUID) and kind. CREATE takes patientId. All subsequent commands take invoiceId and expected version. Exact retries by the original authorized actor return current detail. Reject conflicting reuse or stale versions with 409. After an unknown network outcome retry the identical command. A new requestId denotes a new intent.

| Command | Additional fields |
| --- | --- |
| PROCEDURE | procedureId |
| MANUAL_SERVICE | serviceId, quantity, confirmed true for separate delivered work |
| QUANTITY / REMOVE | itemId, plus quantity for QUANTITY |
| OVERRIDE / REFRESH | itemId, reason, plus value for OVERRIDE |
| DISCOUNT | optional itemId, discountKind NONE / FIXED / BPS, value (zero to remove), reason |
| LINK / UNLINK | planId for LINK, independent active Doctor ownership required |
| ISSUE / CANCEL | confirmed true, plus reason for CANCEL |
| REPLACE | cancelled original as invoiceId |

Use decimal digit strings for money and discount values, integer JSON numbers for quantities and versions. [Precision and constraints](DATABASE.md#v015-internal-invoices). The Android client displays authoritative results and uses BigInt for percentage previews. Privileged pricing locks draft edits to Admin. Receptionists can still issue or cancel drafts. No protected plan contents or plan IDs in financial responses. Payment-aware cancellation rules require a separate v0.16 decision and real allocations.

## Staff payments · v0.16.0

See [ledger semantics](releases/v0.16.md), [storage](DATABASE.md#payment-ledger) and [D-03](PERMISSIONS.md#d-03--payments). The existing authenticated billing module hosts the following API under `/api/v1/clinics/{clinicId}/finance/{patientId}`. No patient-facing API includes settlement data.

| Verb and suffix | Contract |
| --- | --- |
| GET base | Optional invoiceId and zero-based page. Returns outstanding, count, deposit, invoices (25 outstanding issued rows) and invoice (requested issued summary or null). Invoice fields are id, number, total, settled, outstanding and status. |
| GET history | Page of 25 in descending postedAt and UUID order. Optional invoiceId, kind, method, number, from inclusive and to exclusive (ISO timestamps). Includes original number, invoice number and remaining source amount. |
| GET audit | Admin only, same filters plus actor, membership, reason, request, fingerprint and before/after snapshots in results. |
| POST payment | invoiceId and external fields |
| POST deposit | External fields only |
| POST allocation | invoiceId and originalId of the deposit |
| POST payment-refund, deposit-refund | Admin only, originalId of receipt, reason and external fields |
| POST payment-reversal, deposit-reversal, allocation-reversal | Admin only, originalId, reason and full original amount |

Every post requires a requestId UUID and amount as 1–18 decimal digits with no leading zero. External fields are method and, for BANK_TRANSFER or CARD only, reference (1–80 letters, digits, dots, underscores, hyphens or slashes). Use only non-sensitive merchant references. Never enter account or card details. Reasons are 1–240 characters. Unknown fields fail validation. A 201 response includes id, number, postedAt and the committed summary. Errors expose a code with HTTP 400 for invalid input, 403 for missing authority, 404 for missing scoped references or 409 for stale or incompatible financial state. A transport failure requires replay with exactly the same UUID and data.

The staff patient billing view shows separate debt and credit, links to outstanding invoices, and provides deposits and history. Issued invoice detail also shows settlement and lets staff select a receipt before allocating. Admin adjustments require review and confirmation. Re-query after posts and conflicts. Android stores a pending UUID by digest of account, route and form until success. Resubmitting the same form after restart reuses that UUID. Check history before entering different details after an uncertain response. No background replay or offline posting.

## Reporting

One guarded GET /api/v1/clinics/{clinicId}/reports endpoint with explicit view, period, optional custom from/to and detail page. Repeatable-read PostgreSQL transaction, role recheck, independent grouped projections and a mandatory clinic-scoped schedule event for the dashboard read. No new schema. Aggregate at source before combining. Current timestamp and balances share the snapshot. Clients render grouped rows and never receive patient or encounter identifiers. See [dictionary](REPORT_METRICS.md) and [access](PERMISSIONS.md#reporting-access).

### Reporting contract and performance

The reports endpoint accepts view operations, management, personal, finance, outstanding, doctors or services. The controller authorizes exactly one projection. Dates default to today except finance (month). Presets today, yesterday, seven, month, previous and custom use the transaction timestamp. Only custom accepts from and to (YYYY-MM-DD). REPORT_MAX_DAYS may lower the 366-day ceiling. Inputs outside 2000–2099, invalid dates, inverted periods, illegal grouping and unsupported filter combinations fail validation. Grouping is day or week. Only doctors and services accept their respective doctorId or serviceId UUIDs. Only outstanding, doctors and services accept one-based page. The response includes view, period, from, to, startInclusive, endExclusive, timeZone, generatedAt, grouping and applicable calculatedAt. Date filters never shift the balance snapshot. See the [field contract](REPORT_METRICS.md#field-contract).

The dashboard always opens on the active role's operations or personal view. Admin can select Tổng quan phòng khám, Tài chính, Công nợ, Bác sĩ or Dịch vụ. Xem riêng filters one membership or service. Bỏ bộ lọc returns to page one. Refresh and filter changes supersede previous requests. The client clears results when hidden, on scope changes and on errors. Date labels and VND grouping are presentation only.

The isolated historical fixture uses migration-derived table shapes and enum labels in a separate test schema. It permits minimal dated projections without changing persistent tables or weakening live constraints. Ledger compensation and snapshot isolation also run against the migrated, guarded disposable database. On 10,005 synthetic appointments with the existing clinic/start/id index shape, EXPLAIN ANALYZE measured 0.036 ms for one day (index scan and aggregation) and 2.316 ms for the six-month weekly trend (sequential scan, sort and aggregation). These are execution times for those two statements on this host. They exclude HTTP, serialization and production-scale data. Appointment events already have clinic/date and clinic/appointment/version indexes. Financial entries have invoice and original indexes. Procedure work can scan clinic history, and returning patients require prior visits. Recheck with representative clinic sizes before adding an index. No new persistent migration was justified.

### Report sharing

See the [projection, URI and Android lifecycle contract](releases/v0.18.md). The reports channel is the sole external entry point. GoRouter retains internal navigation. NestJS remains the authority on every protected read.

## Unified identity · v0.19.1

See [ADR 0191](releases/v0.19.1.md), [security model](SECURITY.md#staff-web-boundary--v0191) and [access rules](PERMISSIONS.md#staff-web-access--v0191). React and Vite in admin-web serve a same-origin staff client. NestJS remains the single business backend. The staff command endpoint validates the local session independently from the Firebase bearer guard. FirebaseIdentity represents verified Google sign-in in the configured Firebase project. User.id remains canonical. Pending credentials store intended roles only. Active access always comes from membership and assignment rows. Authentication methods do not assign business permissions.

## Responsive staff workspace · v0.20.0

The Vite application in admin-web uses the existing React identity screen and same-origin POST client. The security tab remains the landing page. Desktop navigation becomes a disclosure on smaller screens. A single mounted form owns in-memory edits across CSS changes. Workspace queries carry filters in JSON. The browser keeps no durable patient copy. See [permissions](PERMISSIONS.md#home-clinic-web-workspace) and [security](SECURITY.md#staff-workspace).

The NestJS WorkspaceModule exposes explicit staff/workspace operations under /api/v1. HomeGuard calls browser and load from staff/session.ts, then injects only actorId and clinicId into domain services. Existing PatientService, PatientAccessService, CatalogService and RolesService retain transactional checks, pagination, decisions and audit. Android controllers and Firebase bearer guards remain separate. See [OpenAPI](../backend/openapi.json). No migration or extra environment is required.
