# PostgreSQL design

Check the [authoritative major version and drift gate](INFRASTRUCTURE.md#postgresql-major-standard) before database work. Historical benchmark versions describe only the named run.

Logical model for [the requirements](REQUIREMENTS.md). Build only the tables needed for each approved release. The versioned sections and Prisma schema define implemented storage through treatment planning. Billing and other later workflows remain designs. Plan children inherit clinic and author through the immutable plan and guarded relationships.

## Keys and tenant boundaries

- Global `users` and `firebase_identities` are the only account tables. Use internal UUIDs for all business references. Firebase manages sign-in methods outside PostgreSQL.
- `clinics` has UUID primary key `id` and a name. Directly scoped clinic tables have a required `clinic_id`, referencing clinics directly or via a composite membership FK. Clinical children may instead inherit scope from their guarded parent.
- Tenant tables have UUID primary keys. Add a unique `(clinic_id, id)` for parents of composite references. In the tables below, `→` denotes an FK. Direct composite tenant FKs include `clinic_id` on both sides. References to **user** point to `users.id`. A user FK establishes identity only. Check staff eligibility in the same clinic at the time of action.
- `?` means nullable. Unique keys on clinic-owned tables are clinic-scoped. Use restrictive deletion for referenced history. End roles or revoke grants without deleting prior events. Use UTC instants in `timestamptz` for all event times, `date` for birth and planned calendar dates, and `bigint` for whole VND. Give mutable rows creation and update times.

## Entity relationship diagram

Clinic ownership is implicit for tenant entities only. The diagram shows workflow relationships. The dictionary also specifies actor references and scope checks.

```mermaid
erDiagram
    USERS ||--|| FIREBASE_IDENTITIES : maps
    USERS ||--o{ CLINIC_MEMBERSHIPS : joins
    CLINICS ||--o{ CLINIC_MEMBERSHIPS : scopes
    CLINIC_MEMBERSHIPS ||--o{ CLINIC_ROLES : holds
    USERS ||--o{ CLINIC_ROLES : grants
    USERS |o--o{ CLINIC_ROLES : revokes
    CLINICS ||--o{ ROLE_EVENTS : scopes
    CLINIC_MEMBERSHIPS |o--o{ ROLE_EVENTS : targets
    USERS ||--o{ ROLE_EVENTS : acts
    CLINICS ||--o{ PATIENTS : registers
    CLINICS ||--o{ PATIENT_EVENTS : scopes
    PATIENTS |o--o{ PATIENT_EVENTS : concerns
    USERS ||--o{ PATIENT_EVENTS : acts
    USERS ||--o{ LINK_REQUESTS : submits
    LINK_REQUESTS ||--|{ LINK_EVENTS : records
    LINK_REQUESTS ||--o| PATIENT_GRANTS : authorizes
    USERS ||--o{ PATIENT_GRANTS : receives
    PATIENTS ||--o{ PATIENT_GRANTS : permits
    CLINIC_MEMBERSHIPS ||--o{ DOCTOR_WEEKLY_SCHEDULES : works
    CLINIC_MEMBERSHIPS ||--o{ DOCTOR_SCHEDULE_EXCEPTIONS : overrides
    DOCTOR_SCHEDULE_EXCEPTIONS ||--o{ DOCTOR_WINDOWS : contains
    USERS ||--o{ APPOINTMENTS : treats
    PATIENTS ||--o{ APPOINTMENTS : books
    APPOINTMENTS |o--o{ ENCOUNTERS : precedes
    PATIENTS ||--o{ ENCOUNTERS : receives
    USERS ||--o{ PARTICIPANTS : joins
    ENCOUNTERS ||--o{ PARTICIPANTS : involves
    ENCOUNTERS ||--|{ REVISIONS : preserves
    PATIENTS ||--o{ PLANS : owns
    ENCOUNTERS ||--o{ PLANS : qualifies
    PLANS ||--|{ PLAN_REVISIONS : versions
    PLAN_REVISIONS ||--o| PLAN_DECISIONS : receives
    PLAN_REVISIONS ||--o{ PLAN_PHASES : orders
    PLAN_PHASES ||--o{ PLAN_ITEMS : contains
    PLANS ||--o{ PLAN_EXECUTIONS : tracks
    PLAN_EXECUTIONS ||--o{ PLAN_ITEMS : identifies
    SERVICES ||--o{ PLAN_ITEMS : specifies
    ENCOUNTERS ||--o{ PROCEDURES : contains
    PLAN_EXECUTIONS |o--o{ PROCEDURES : fulfills
    SERVICES ||--o{ PROCEDURES : describes
    PATIENTS ||--o{ INVOICES : owes
    INVOICES ||--|{ INVOICE_LINES : includes
    SERVICES ||--o{ INVOICE_LINES : prices
    PROCEDURES |o--o{ INVOICE_LINES : sources
    PATIENTS ||--o{ PAYMENTS : credits
    PAYMENTS ||--o{ ALLOCATIONS : supplies
    INVOICES ||--o{ ALLOCATIONS : receives
    USERS ||--o{ AUDIT_EVENTS : performs
```

## Data dictionary

### Identity and linking

| Table | Fields and references | Constraints |
| --- | --- | --- |
| users | id UUID PK, email, nullable display_name and avatar_url, status ACTIVE or DISABLED, created_at and updated_at timestamptz | Global internal application user, independent of provider and patient |
| firebase_identities | user_id UUID PK → users, firebase_project_id, firebase_uid | Global unique (firebase_project_id, firebase_uid). One mapping per account initially |
| clinics | id, code, name, created_at | Unique code. Setup uses primary |
| clinic_memberships | clinic_id → clinic, user_id → user, status, created_at, updated_at | Unique (clinic_id, user_id) and (clinic_id, id). Index (user_id, status) |
| clinic_roles | (clinic_id, member_id) → membership, role, status, granted_by → user, granted_at, revoked_by? → user, revoked_at? | One ACTIVE assignment per (member_id, role). Revocation requires both fields. Index (clinic_id, member_id, status) |
| role_events | clinic_id → clinic, actor_id → user, member_id? scoped to clinic, action, role?, occurred_at | Append-only history of changes and sensitive reads. Index (clinic_id, occurred_at, id) |
| patients | UUID id, clinic_id → clinic, patient_code, full_name, search_name, date_of_birth? DATE, gender?, phone_number?, normalized_phone_number?, email?, address?, emergency_contact_name?, emergency_contact_phone?, administrative_notes?, status, version, created_by and updated_by → user, archived_by? → user, created_at, updated_at, archived_at? | Unique (clinic_id, patient_code) and (clinic_id, id). Staff attribution only. No link to a patient login. Phone and email may repeat |
| patient_events | UUID id, clinic_id → clinic, patient_id? scoped to clinic, actor_id → user, action, changed_fields, request_id, occurred_at | Composite FK prevents unrelated patient references. Empty searches use a null target. Audit UTC timestamps use timestamptz(3) |
| link_requests | requester_id → user, name, phone, birth_date, fingerprint?, relationship, note code?, status | No patient selection exposed to requester. Optional coded notes only |
| link_events | request_id → link_requests, actor_id → user, kind, occurred_at, message?, verification_basis?, patient_id? → patients | Append-only. Approval identifies patient and verification basis |
| patient_grants | request_id → link_requests, user_id → user, patient_id → patients, verified_relationship, approved_actions, granted_at, revoked_at?, revoked_by? → user | Unique request_id and unique active (user_id, patient_id). Revocation fields set together |

From v0.2.0, resolve the verified Firebase project and UID in a transaction. Create the user and mapping together on the first verified GET /api/v1/auth/me. If concurrent registration hits the mapping uniqueness constraint, roll back the loser and re-read the winning mapping. Never merge by email, phone or display name. Linking a provider retains the Firebase UID and internal ID. A new identity starts without clinic privileges. Account recovery or project changes must preserve internal IDs through reviewed mapping changes.

Derive grant recipient from the locked request and target from the reviewer's verified selection. Require the same target on the approval event. A request's approved status remains historical after revocation. Require an unrevoked grant whose approved actions include the requested patient operation. Use narrow fixed action values per D-04. Bind reviewer, verified basis and target to the decision event. Reject requester review.

### Scheduling and clinical work

| Table | Fields and references | Constraints |
| --- | --- | --- |
| doctor_windows | clinicId, doctorId, exceptionId, start, end | Positive UTC exception interval scoped by membership and date definition |
| appointments | doctor_id → user, patient_id → patients, starts_at, ends_at, status, checked_in_at? | Positive interval and serialized overlap check below |
| encounters | patient_id → patients, appointment_id? → appointments, started_at, status, diagnosis, notes, medical_history, allergies, confirmed_by? → user, confirmed_at? | Confirmation fields required together on confirmation. Optional appointment supports walk-ins |
| participants | encounter_id → encounters, user_id → user, clinical_role | Composite PK (clinic_id, encounter_id, user_id, clinical_role). Doctor or Assistant only |
| revisions | encounter_id → encounters, version, editor_id → user, edited_at, snapshot | Unique (encounter_id, version). Immutable structured snapshot of clinical fields, procedures and confirmation |
| plans | patient_id, doctor_id, author_id, consultation_id, origin_id?, status, version | Many plans per patient with revision-specific titles |
| plan_items | phase_id, logical_id, service_id, quantity, target_date? | Independent status and follow-up date per item |
| services | name, current_price | Nonnegative price |
| procedures | encounter_id → encounters, service_id → services, completed_at?, service_name_snapshot | Optional allocation through plan_allocations |

Use explicit windows initially. Prevent overlap with standard PostgreSQL transactions and row locks, without requiring extensions. All writers that affect availability must lock the same active Doctor role row for the clinic before checking windows and bookings. Under READ COMMITTED, run a fresh query after acquiring the lock. Reject any other noncancelled booking where existing start is before requested end and existing end is after requested start. Exclude the row being moved. Adjacent slots are valid. Recheck the active role and booking version after waiting. Lock source and destination doctors in stable order. Test with independent concurrent connections.

### Money and audit

| Table | Fields and references | Constraints |
| --- | --- | --- |
| invoices | patient_id → patients, issued_at, discount, total, request_id | Unique request_id. Nonnegative discount and total. Compute at issue from at least one line |
| invoice_lines | invoice_id → invoices, service_id → services, procedure_id? → procedures, service_name, quantity, unit_price | Positive integer quantity and nonnegative price. Snapshot name and price |
| payments | patient_id → patients, received_at, amount, method, kind, recorded_by → user, request_id | Positive receipt. Unique request_id for retry safety |
| allocations | payment_id → payments, invoice_id → invoices, amount, applied_at, request_id | Unique request_id. Positive amount. Each application is a separate entry |
| audit_events | actor_id → user, action, target_type, target_id, occurred_at | Append-only. Polymorphic target validated by the operation, no generic FK. Use the clinic as target for aggregate reports |

Keep invoice settlement derived from allocations. Do not store a second mutable balance or a paid flag. Use [billing rules](BUSINESS_RULES.md) for totals.

### Controlled values

Use text with named check constraints for these logical enums. Invoices use DRAFT, ISSUED and CANCELLED per D-07.

| Field | Values |
| --- | --- |
| patients.status | ACTIVE or ARCHIVED. Both archive fields are required only when archived |
| patients.gender | MALE, FEMALE, OTHER or null |
| clinic_memberships.status | ACTIVE, SUSPENDED, REVOKED |
| clinic_roles.status | ACTIVE, REVOKED |
| clinic_roles.role | ADMIN, DOCTOR, RECEPTIONIST, ASSISTANT, PATIENT |
| link_requests.status | pending, needs_info, approved, rejected, cancelled, expired |
| link_events.kind | submitted, info_requested, responded, approved, rejected, cancelled, expired, granted, revoked, relinquished and scoped reads |
| doctor_schedule_exceptions.kind | FULL_DAY_OFF, BLOCK_INTERVALS, REPLACE_DAY_SCHEDULE |
| appointments.status | booked, confirmed, checked_in, cancelled |
| encounters.status | draft, confirmed |
| plan_executions.status | planned, in progress, deferred, completed, cancelled |
| payments.method | cash, bank_transfer |
| payments.kind | deposit, payment |

## Indexes

Use the primary and unique indexes above first. Prefix the following lookup indexes with `clinic_id`. Avoid duplicating indexes already covered by a leading key.

| Tables | Remaining index columns |
| --- | --- |
| patients | (clinic_id, normalized_phone_number), (clinic_id, status, search_name, id) and (clinic_id, status, created_at, id). Substring searches may scan the scoped rows |
| patient_events | (clinic_id, patient_id, occurred_at, id) |
| link_requests, link_events, patient_grants | (status, created_at), (request_id, occurred_at), (patient_id, user_id) respectively |
| doctor_windows, appointments | (clinicId, doctorId, start) on windows. Future appointment indexes cover doctor and clinic day lists |
| encounters, participants, procedures | (patient_id, started_at), (user_id, encounter_id), (encounter_id, service_id) respectively |
| treatment_plans, plan_items | (clinic_id, patient_id, doctor_id, author_id, created_at, id) and (phase_id, position) |
| invoices, invoice_lines, payments | (patient_id, issued_at), (invoice_id), (received_at) respectively |
| allocations, audit_events | Separate payment_id and invoice_id indexes on allocations, (target_type, target_id, occurred_at) on audit_events |

Use the same normalization on search inputs and indexed expressions. Measure before adding fuzzy search, more indexes or reporting tables.

## Transaction boundaries

Each row below describes one NestJS service transaction through Prisma per action. Check the authenticated actor and clinic before mutation. Validate same-patient relationships inside that transaction and keep parent identities immutable. Write associated history and audit events before commit. Any failure rolls back the entire command.

| Command | Atomic work and concurrency control |
| --- | --- |
| Assign or end role | Check current Admin authority, lock affected role if present, update assignment and audit. Serialize changes affecting the last Admin on the clinic row. End roles without deleting participants or patient grants. Active uniqueness handles concurrent inserts |
| Review or revoke | Lock request for review, check current state and verification, append decision and create grant only on approval. For revocation lock the grant, mark it revoked and append its event |
| Book, move or edit availability | Serialize on the active Doctor role row for that clinic before reading windows. Lock both doctors in stable ID order for a transfer. Lock existing appointment and recheck expected state. Validate full window and overlap after locking. A failed move restores the old slot |
| Check in or cancel | Take doctor lock then lock appointment, validate transition and change status. Later retire obsolete reminders in the same transaction |
| Save or confirm encounter | Verify source, owner and version under the clinic lock. Plan actions are independent transactions and cannot change signed encounters |
| Issue invoice | Validate patient and procedure/service matches, read agreed price snapshots, calculate lines, discount and total, insert header and lines together |
| Record or apply money | Insert receipt once per request ID. For application lock payment then invoice, verify same patient and re-read sums before inserting allocation. If recorded and applied together, commit both or neither |
| Read sensitive data | Authorize, select permitted fields and append access audit before returning. Aggregate each report source independently in one consistent query |

## Authorization and history

NestJS derives the actor and authorized clinic. Scope every Prisma read and mutation by clinic and resource, then apply [operation-specific permissions](PERMISSIONS.md). Exclude direct client access as described in [security](SECURITY.md). Protect clinical revisions like the underlying clinical data, keep linking evidence in restricted review history and keep generic audit records free of clinical payloads. No client may rewrite history.

**OPEN modeling assumptions**. An encounter can qualify several plans. A logical item can receive several procedures across encounters. D-07 permits one active invoice per completed procedure. D-06 and D-07 govern completion and pricing.

## Relationship and retry checks

- Treat participants as historical facts. Under D-03 identify the independent source of clinical authorization, who assigns it and when it ends before adding a duty predicate. Verify that source for encounter creation as well as subsequent access.
- The nullable appointment reference supports care without a booking. It cannot represent someone waiting before treatment. Resolve arrival storage under D-05. A plan date has no appointment FK unless the clinic confirms that requirement under D-06.
- Preserve performed service names and prices when catalog entries change. Keep referenced services intact. Archive catalog entries without removing them.
- Scope financial request IDs by clinic and command type. Check current caller authority before returning an existing result. Compare the original actor and payload, reject mismatches and serialize concurrent retries using the unique key. A new request ID must not bypass procedure billing limits. If split billing is excluded, enforce uniqueness for billed procedure references. Otherwise define and enforce the allowed total under lock before enabling splits.
- For v0.19 only, associate device registrations with the current account and clinic. Model job states as pending, sent, failed or cancelled. Identify a job by source event/version, recipient, destination and reminder offset. Claim it atomically and recheck eligibility before sending. Provider acceptance does not establish delivery to a device.


## Migration policy

Use the standard PostgreSQL connector in Prisma for separate Development and Production Neon projects. Do not depend on provider APIs, extensions, serverless drivers or database-managed login identities. Apply the same reviewed SQL in both environments. Keep role, grant and audit lookups in the application database. Composite tenant foreign keys defend against accidental cross-clinic relationships but cannot authorize reads.

Track schema and ordered SQL in backend/prisma. Generate and inspect migrations in isolated development, including hand-reviewed SQL for partial uniqueness, checks or locking needs that Prisma cannot express directly. Use parameterized queries for row locks inside the same transaction client. Never interpolate client input into SQL. Test migration from empty and from the prior release. Use a direct migration connection and restricted runtime credentials. Run [Prisma migration deployment](https://www.prisma.io/docs/orm/prisma-migrate/workflows/development-and-production) once per approved environment outside application startup. Do not edit applied migrations or use schema push for production.

Prefer additive changes compatible with the previous app revision. Check backup and recovery before destructive changes. A container rollback does not undo a database migration. v0.1.1 rehearses connectivity and tooling only. Identity tables begin in v0.2.0 and clinic tables in v0.3.

### Patient transactions

Migration `202612300001_patients` adds a zero-initialized integer patient_sequence to clinics, plus patients and patient_events. Registration locks the clinic, checks duplicates, increments the counter and writes the profile and audit in one transaction. Codes start at BN000001 per clinic, use a minimum of six digits and grow without truncation. Never decrement on archive or reuse a committed code. Gaps carry no meaning. UUIDs are the stable identifiers for future clinic-scoped links and encounters.

PATCH and archive transitions update only a matching clinic, UUID and version, then increment the version. An edit must also match ACTIVE. Failed transitions roll back events with the row. A repeated archive or restore already in the requested state is a no-op. Historical archive and restoration times and actors remain available in patient_events. Migration SQL uses ordinary PostgreSQL types, row locks and indexes suitable for Cloud SQL.

## Implemented v0.5.0 linking schema

Migration `202612300002_patient_access` is additive. PatientLinkRequest (link_requests) stores the submitted relationship, open evidence, outcome codes, verification JSON, reviewer and timestamps. Approval resolves the clinic-scoped patient UUID. PatientAccess (patient_grants) stores the verified relationship, READ_PROFILE capability, grantor, grant time and paired revocation fields. A composite foreign key binds clinic, source request, recipient and patient. A unique request ID prevents reuse. Partial indexes prevent duplicate open requests by account, clinic, folded name and birth date and duplicate active grants by account and patient.

LinkEvent (link_events) is append-only through the API. It records the actor, time, action and optional code, with matching clinic/request and grant references. Join to the retained source request for requester and resolved patient. The request UUID correlates the workflow. Each mutation locks the clinic in the same order as patient and role writes, rechecks state and commits its audit atomically. UTC instants use timestamptz. Birth dates use DATE. No change to users, memberships, role assignments, patient codes or existing audits.

## Service catalog · v0.6.0

Migration `202612300003_service_catalog` adds a PostgreSQL enum, four tables and a zero-default counter on clinics. Existing clinic, identity, role, patient, grant and audit data remain intact. No seed rows are required.

| Prisma model | Table | Invariants |
| --- | --- | --- |
| ServiceCategory | service_categories | UUID, clinic, display and folded names, optional description and sort order. Unique clinic and folded name across both statuses |
| Service | services | UUID and immutable clinic-local code. Composite clinic/category foreign key. Exact current_price, VND, optional minutes. A submitted retry UUID is unique per clinic and creator |
| ServicePriceHistory | service_price_history | Composite clinic/service foreign key. One initial or changed price per service revision, previous and new bigint amounts, currency, actor and UTC instant |
| CatalogEvent | catalog_events | Clinic, entity UUID, version, actor, request UUID, UTC instant, action, changed field names and applicable price values. Append-only API, indexed per clinic and entity |

Both editable tables track version, actor UUIDs, creation and update instants and paired archive timestamp/actor. PostgreSQL checks bound prices, minutes and ordering. Catalog writes lock the clinic before rechecking authorization and revision. The transaction increments clinics.service_sequence for a new service and formats DV plus at least six decimal digits. Archive never recycles codes. Edits, histories and audit writes share one transaction. Version orders price history even for simultaneous requests. Catalog names use application folding and ordinary PostgreSQL indexes. Substring search may scan clinic rows.

## Doctor schedules · v0.7.0

Additive Prisma migrations `20261230000000_doctor_schedule` and `20261230000100_schedule_timestamps` introduce the following storage. No default working hours or new identities are seeded.

- DoctorWeeklySchedule stores one interval per row in doctor_weekly_schedules, unique by clinic, membership, ISO weekday and start minute. SQL checks local bounds.
- DoctorScheduleException uses a unique clinic, membership and local DATE. DoctorWindow stores positive UTC ranges for block or replacement, with a composite FK to that exception. Removing the definition cascades only to its windows. All three tables carry UTC creation and update timestamps.
- Both parent models reference clinic_memberships by clinic and ID. Membership schedule_version covers the entire template and all dates. Clinics hold slot_interval_minutes and settings_version. The fixed business zone is shared.
- ScheduleEvent follows the domain event pattern, indexed by clinic, time and ID. Its entity ID survives exception removal. Earlier versions retain safe schedule details.

Writers lock the clinic first to serialize against authorization changes. Under READ COMMITTED they lock the active Doctor role, recheck eligibility and version, validate and replace rows, advance the version and insert the event in one transaction. Settings use their own conditional version update and event. A failed audit rolls back the edit. All schedule writers must follow this protocol because overlap is enforced in the locked service without database extensions.

## Appointment storage · v0.8.0

Migration `20261230080000_booking` adds two default-false capabilities on patient_grants, a clinic counter, Appointment and AppointmentEvent. The implemented schema supersedes the preliminary appointment diagram. UUIDs reference the clinic, internal actor and composite clinic/patient, clinic/service and clinic/doctor membership keys. Store UTC timestamptz(3) bounds. SQL enforces 1–1440 minutes, exact end time, nonnegative bigint VND and non-null booking snapshots. The service name, code, duration, price and currency are booking-time values. Patient and doctor display names come from the authorized current records. Doctor, patient and clinic start indexes support range reads.

Under READ COMMITTED, acquire the clinic row FOR UPDATE, then the active doctor role FOR UPDATE, then account rows FOR SHARE ordered by UUID. Read authorization, eligibility, service, hours and reservations again after waiting. Every application writer of grants, memberships, roles, patient eligibility, catalog, schedules and settings shares the clinic lock. The clinic lock serializes patient conflicts across doctors and protects the first booking even when no reservation rows exist. Independent clinics can proceed concurrently. Same-clinic writes can queue. Do not insert reservations directly or add a writer outside the protocol. Future transfers must lock doctors in stable order.

Increment appointment_sequence in the booking transaction. Format LH followed by at least six decimal digits and enforce clinic uniqueness. Never decrement the counter or reuse committed codes. Store the normalized request digest and submission UUID on the appointment with unique (clinic, actor, source, submission) scope. Write APPOINTMENT_CREATED before commit. Audit uses the clinic-scoped appointment foreign key to resolve immutable participant IDs and source. Errors roll back the counter, reservation, replay key and event together.

Use the existing development deployment steps and run `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` in backend. Keep the SQL CHECK constraints in migration history because Prisma schema diffs alone do not verify them. Use clean migration replay on disposable PostgreSQL and the upgrade path on development. No database extensions or provider-specific functions are required on Neon or Cloud SQL.

## Appointment management · v0.9.0

Migration `20261230090000_lifecycle` adds REJECTED, appointment version 1, the default-false management capability, walk-in counter, receipts, arrival and void records. It preserves v0.8 appointment IDs, codes, times, creator, service snapshots, relationships and submission keys. Original APPOINTMENT_CREATED rows retain their original timestamps. The migration copies actor, source, doctor and schedule directly from their clinic-matched v0.8 booking. No synthetic historical event is inserted.

AppointmentEvent stores status and reschedule history together. Each (clinic, appointment, version) is unique. A move records both UTC intervals and both clinic-scoped membership IDs. Previous confirmation remains in earlier events. Actual check-in, start and completion are the timestamps of the corresponding events. PostgreSQL triggers prohibit updates and deletes on event and void history. AppointmentReceipt stores the digest and scoped key, including accepted no-ops. No-op requests add no event.

Under READ COMMITTED take the shared clinic write lock, lock old and target Doctor roles by ascending membership UUID, lock account rows in UUID order and lock the appointment. Recheck authority, version, business clock, effective schedule and overlapping blocking appointments. Exclude only the current booking. One transactional UPDATE moves the reservation, and event and receipt writes commit together. A failure restores all prior state. Clinic locking serializes both doctor and patient races with bookings and schedule edits. v0.8 uses no exclusion constraint. Writers must use this protocol. Interval and estimate CHECK constraints remain active.

WalkInArrival holds registration evidence and the clinic-generated TN code. WalkInVoid records the corrective actor, reason, submission and timestamp. A partial unique index on clinic, patient and Vietnam date protects WAITING rows. Arrival registration, counter and audit metadata share one transaction. Voiding changes status and inserts the unique void row in one transaction. Neither table participates in availability. Use the same portable PostgreSQL migrations for Cloud SQL. No Neon-specific runtime feature or external lock service is required.

Follow the [development infrastructure and migration procedure](INFRASTRUCTURE.md) for target identity, current recovery evidence, approvals and immediate integrity checks.

## Daily operations · v0.10.0

Migration 20261230100000_daily_queue adds three ArrivalStatus values, version, clinic-scoped doctor reference and UTC start/completion times to walk_in_arrivals. walk_in_events doubles as an immutable receipt ledger with unique changed versions. Original registration and separate void evidence remain intact. No dashboard or consultation table. The migration checks for conflicting existing active patients and doctors and aborts without repair. Existing clinic/start and clinic/arrival indexes cover day ranges. Clinic/status/patient and walk-in clinic/doctor/status indexes support guards and filters.

All source writers share the clinic row FOR UPDATE protocol under READ COMMITTED. Acquire doctor roles and accounts in stable order where needed. Revalidate eligibility and version after waiting. Check both sources for active arrivals before check-in or registration and IN_PROGRESS patient or doctor before start. A scheduled redirect creates no walk-in. Completion changes the authoritative status under the same lock, releasing the guard at commit. Rollback leaves no independent guard. This depends on all writers following the lock protocol. Never write around it.

## Clinical records · v0.11.0

The implemented schema supersedes the provisional clinical tables above. Migration `20261230110000_clinical_records` adds two source indexes and six tables without backfilling operational visits. The nullable appointment and arrival UUIDs are individually unique and exactly one must be populated. Composite foreign keys include clinic, patient and responsible membership. Source updates cannot silently change that identity. The source already references the clinic, patient and membership. The encounter author is the authenticated user behind that membership and remains the sole creator, editor and signer.

- `encounters` holds the DRAFT or SIGNED state, version, timestamps, selected dentition, exam and history snapshot. The latest signed row per clinic and patient supplies current history. Only the history fields and allergy rows carry forward, with confirmation reset.
- `allergies`, `findings` and `diagnoses` use encounter and position as their key. The first diagnosis is primary. A tooth number is local to the encounter. There is no mutable shared tooth catalog or procedure reference.
- `addenda` has an independent UUID and unique per-encounter sequence. `clinical_events` records actor, time, target, action, version and addition UUID where applicable. Both reference the same clinic, encounter and author. Draft saves retain version metadata, not prior draft text.

Clinical requests lock the clinic before checking current identity and membership. The same lock serializes completion. Child triggers take the parent row lock before allowing draft changes. Signed rows reject updates and deletion. Child reparenting, edits to signed children and changes to events or additions are rejected. The API validates the clinical content, signatures and source state. Database owners can alter protections. See [infrastructure](INFRASTRUCTURE.md) for migration prerequisites and [progress](../PROGRESS.md) for evidence.

## Dental procedures · v0.12.0

Migration `20261230120000_dental_procedures` adds dental_procedures, procedure_teeth, procedure_diagnoses and procedure_events. Clinic, encounter and immutable author form a composite reference. Patient and doctor membership derive from the encounter. The actor on every event derives from the same immutable author. The scoped service reference carries code and name snapshots. Each tooth has a unique row and a validated set of surfaces. Composite keys restrict links to the same encounter and diagnosis position.

The clinic lock serializes saves, signing and versioned procedure actions. Each action updates the encounter version and records a transactional event. Unique submission receipts live in procedure_events. PostgreSQL triggers lock the parent when editing, prevent unresolved signing and protect clinical links, completed status, cancelled procedures and audit events. The separately approved `20261230120100_procedure_snapshot_guard` corrects the trigger's physical snapshot column names. Both migrations are required. See [progress](../PROGRESS.md#v012-treatment-procedures) for checksums and verification.

## Treatment plans · v0.13.0

The transactional additive migration `20261230130000_treatment_plans` creates ten tables. The plan binds the qualifying encounter, optional origin, patient, clinic, membership and user. Because only the immutable owner writes, revision and item authors derive from the plan. The event records the specific actor and version. Revision title and rationale belong to the frozen content. Unique sequential numbers and partial unique indexes distinguish one accepted revision from at most one pending revision.

Phases and items use ordered positions. Items reference shared plan executions by logical ID. Tooth rows reuse FDI and surface lists. Diagnosis links reference encounter and position. Procedure allocations use the performed procedure as primary key. Doctor-confirmed units remain attached across revisions. Abandoned draft logical IDs are never recycled. Decisions are unique by revision and events by plan and version.

Triggers guard owner identity, revision freezing, scoped clinical references, allocations, execution, decisions and audit retention. The API additionally serializes transitions under the clinical clinic lock, checks optimistic versions and rechecks pending content against live execution on activation. Draft children are replaced in dependency order. Signing and snapshot triggers from v0.12 remain unchanged. See [release evidence](../PROGRESS.md#v013-treatment-plans).

## History query · v0.14.0

No migration or new index. Existing patient and owner indexes, encounter foreign keys and composite keys support the read model. The timeline uses one parameterized PostgreSQL statement with bounded output, independent of page length. The service makes nine fixed database operations including the role lock, membership check, anchor, patient, latest visit, latest signing and two counts plus timeline. The optional medical section adds a batched encounter query. Prisma can issue additional SQL for relations. The guard and separate detail reads are outside the timeline benchmark.

On 2026-12-31, `python3 -B scripts/history_benchmark.py` replayed migrations in disposable PostgreSQL 17. Temporary synthetic tables copied column types and indexes without write guards. One patient had 500 signed visits, 500 diagnoses, 2,000 procedures with tooth associations and 100 accepted plans with 500 items and 300 events. EXPLAIN ANALYZE on the first 15 plus lookahead measured 15.189 ms executor time. Append produced 3,800 candidates, with hash joins, indexed procedure tooth lookups and a 29 kB top-N heapsort. This single sample excludes HTTP, network, authorization and Flutter. Growth in candidate count and revision size increases work, especially for substring search. No production latency guarantee.

## v0.15 internal invoices

The implemented schema supersedes the earlier financial sketch. See [approved rules](BUSINESS_RULES.md#d-07--internal-invoices) and [migration record](INFRASTRUCTURE.md). PostgreSQL bigint and TypeScript bigint represent whole VND. Catalog and override unit prices range from zero to 999,999,999,999. Allow at most 100 lines, quantity 1–999,999 and subtotal at most 999,999,999,999,999,999. Percentage values are integer basis points (0–10,000). For each base B and rate R use integer division of (B × R + 5,000) by 10,000. SQL widens the intermediate to numeric. Fixed discounts must fit the current base.

- invoices stores immutable patient association, replacement origin, optional owner-authorized plan reference, issue identity, version, totals and lifecycle metadata. A replacement starts empty for explicit reselection. No settlement flag.
- invoice_items stores ordered service snapshots, provenance, discounted amounts and optional completed procedure. A partial unique index reserves the procedure while released is false. Cancellation sets released in the same transaction and keeps the historical reference. The immutable event retains removed draft lines.
- invoice_counters allocates the next local-year number with a transactional upsert. Reject exhaustion after 999999. Cancellation never decrements the counter.
- invoice_events binds a clinic request UUID, actor and command fingerprint to one version. Before/after financial snapshots include item IDs and allocation changes. Version one has no prior version. Deferred triggers check totals, reservation state and same-transaction audit. Triggers protect closed invoices, audit history and sequence progression. No clinical writes.

Catalog current_price is required and bounded by the existing schema, including archived services. There is no nullable legacy price path. Reject broken catalog invariants instead of manufacturing a zero. Manual delivery confirmation attests separate work only. It cannot independently establish that a real-world service occurred.

## Payment ledger

Migration 20261231110000_payments supersedes the payment and allocation sketches above. [D-07](BUSINESS_RULES.md#d-07--payments) governs settlement. One financial_entries row represents one positive whole-VND action. Its UUID doubles as the immutable audit event ID. The insert trigger generates timestamp, number and audit before/after values. The transaction cannot omit the audit. UPDATE and DELETE fail. Composite foreign keys and the trigger check actor membership, original transaction, patient and issued invoice. Original links only point from adjustments to eligible sources and from allocations to deposits. See [corrections](releases/v0.16.md).

READ COMMITTED transactions lock active authority for share and serialize request UUIDs per clinic and actor using transaction advisory locks. A fixed-order SHA-256 fingerprint includes operation, target and all permitted fields. Changed payloads conflict. A patient row lock serializes all deposit and source usage, followed by the invoice row lock shared with cancellation. Balance reads use indexed ledger sums and numeric aggregate precision. The final per-clinic advisory lock protects the indexed maximum committed number in the local calendar year. Reject overflow beyond six digits. No guarantee of gaplessness. Prisma P2034 conflicts retry twice. The original post and its stored response survive later invoice cancellation. No invoice items, prices or totals are updated by payment commands.
