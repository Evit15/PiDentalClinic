# Permissions

Apply this matrix on the server for each operation. It maps [requirements](REQUIREMENTS.md) to [database rows](DATABASE.md). An omitted permission is denied. **OPEN** means no permission should be enabled until the clinic decides. Admin has no blanket access to clinical records.

## Access checks

1. A NestJS guard verifies the Firebase ID token with Firebase Admin SDK and resolves the unique internal user UUID. Anonymous callers have no access to clinic data.
2. Use the server-configured clinic initially. Derive permitted scopes from current roles, clinical duties or grants. Ignore client role claims. Reject inconsistent clinic selectors, including headers, body and route values. Never authorize from a supplied clinic ID. For initial onboarding, allow only the configured clinic and the caller's own request. Never expose patient search during onboarding.
3. Evaluate one complete authorization path for the action. For staff operations require an ACTIVE user, ACTIVE clinic_memberships row and ACTIVE clinic_roles grant in the requested clinic. Clinical duties require an additional approved scope check. A personal patient read requires an active patient_grants row matching clinic, account and patient, including for self. A Patient role alone conveys no record access.
4. Apply the same check through the parent for procedures, lines and other child rows. Return only fields required for the action. Recheck on every request, regardless of the selected UI role.

The guard authenticates. NestJS services enforce the complete policy, including for internal calls. Qualify Prisma queries before reading, aggregating or updating records. Recheck mutation authority in the transaction. The only public production routes in v0.1.1 are minimal liveness and database readiness. Neither exposes clinic data. A later Scheduler handler requires a separate verified machine identity limited to dispatch. It has no staff role.

## Operation matrix

| Operation | Allowed actor and scope | Boundary or OPEN decision |
| --- | --- | --- |
| Sign in, link provider, sign out | Account owner through Firebase Authentication | Provider conflict handling D-02 |
| Bootstrap account | Verified Firebase identity through GET /api/v1/auth/me | Only this operation can initialize an unmapped caller. No patient or role grants |
| Read own account context | Verified caller through /api/v1/auth/me | Resolve internal UUID from token. No arbitrary account lookup or role assignment |
| Assign or end staff roles | Authorized Admin in that clinic | Server-only first setup. No self-grants or loss of the last active Admin. Ended roles confer no authority even in an existing session |
| Create or search patient profiles | See the v0.4.0 matrix below | Creation is limited to ADMIN and RECEPTIONIST. Search excludes clinical details |
| Submit, view or supplement a link request | Authenticated requester for own request | No reviewer-only notes, candidate profiles or other requests |
| Review, request information, approve or reject | Admin or Receptionist in request clinic | Verification required. Reviewer access to matching demographics only. Block own review, including through another role. Follow D-04 in-person verification |
| Revoke a grant | Active clinic Admin or Receptionist, or the recipient relinquishing their own grant | Scope to one grant |
| Read personal profile | Active user with an active READ_PROFILE grant for the exact clinic and active patient | No membership needed. Deny any existing non-active membership. No staff projection |
| Read patient treatment records | No patient publication | PatientAccess unchanged |
| Book appointment | Explicit personal booking grant, Admin or Receptionist within clinic | See v0.8 below. Show available slots without other patient identities |
| Register walk-in | Admin or Receptionist within clinic | No clinical write implied |
| View daily schedule | Admin or Receptionist within clinic, Doctor for assigned visits | See v0.10 below. Assistant and personal grants alone are denied |
| Maintain availability, confirm, move, cancel or check in | OPEN D-05 | Booking permission alone does not resolve these actions |
| Read or enter encounter and procedure data | Responsible active Doctor only | See v0.11 below. Procedures deferred |
| Confirm treatment | Doctor within clinical scope | An Assistant role alone cannot confirm |
| Amend confirmed records | Original Doctor may append signed additions | No replacement signer |
| View patient treatment history | Active responsible Doctor | Independently owned sources only |
| Create and edit services, categories and prices | Doctor or Admin in clinic | See catalog matrix below |
| Receive or allocate payments | Receptionist or Admin | Report access does not confer billing rights |
| Generate reports | [View-specific access](#reporting-access) | Aggregates only, no sharing |
| Assign or end clinical duties | OPEN D-03 | Require independent authority, a patient or encounter scope and a validity rule |
| View catalog | Admin, Doctor, Receptionist or Assistant | Active only for Receptionist and Assistant |
| Read booking availability | Authorized personal booker, Admin or Receptionist in clinic | Available times only |
| Read appointment details | See appointment permissions below | No family access by inference |
| Read payment history | Receptionist or Admin | Limit to permitted patients. Reporting alone grants no detail access |
| Register or unlink device | Signed-in account for its own device association | Never expose another account’s tokens. Dispatch is server-only |
| Change reminder offsets | Active account | Own offsets only under D-08 |
| Read audit trail | OPEN D-10 | No client role may alter or erase entries |

## Multi-role examples

- A Doctor in clinic A with a family grant in clinic B can read the linked patient's permitted records in B. The Doctor role in A cannot authorize clinical edits in B.
- Revoking one guardian's grant leaves the second guardian and all unrelated grants intact. An independently authorized clinical action must still pass its own duty check.
- A Receptionist can verify a request using demographic data. The same request does not authorize access to treatment notes.

See [security verification](SECURITY.md) for direct API checks.

No demographic edits, financial corrections, refunds or other unlisted operations are authorized by this matrix. Decide the operational response to errors before enabling affected workflows. A recorded participant, assigned appointment or past duty alone is insufficient proof of current clinical authority.

## v0.3.0 clinic authorization

| Context within selected clinic | Own profile and active clinics | Role home | Member search, details, enrollment and status | Grant, revoke and read history |
| --- | --- | --- | --- | --- |
| ADMIN | Yes | Quản trị phòng khám | Yes | Yes, no self-grants |
| DOCTOR | Yes | Bác sĩ | No | No |
| RECEPTIONIST | Yes | Lễ tân | No | No |
| ASSISTANT | Yes | Trợ thủ | No | No |
| PATIENT | Yes | Bệnh nhân | No | No |
| No active role | Yes | Account only | No | No |

Each row presumes no additional grants. An active ADMIN grant authorizes administration in that clinic regardless of UI selection. Other homes are placeholders. No role gives patient record access. Accounts can join multiple clinics. An administrator needs the exact internal UUID to enroll an authenticated user. There is no global directory or email lookup. Enrollment alone grants no permissions.

Use `@UseGuards(AuthGuard, ClinicGuard)` with `@RequireRoles('ADMIN')` on scoped routes. ClinicGuard denies missing policy and checks any listed role against active membership and active account. Use the authenticated actor and validated clinic from the request context, then scope every resource lookup and recheck permissions inside the transaction. Never take an actor or permission set from a DTO.

## v0.4.0 patient access

| Active role in clinic | Active directory and basic detail | Administrative detail, duplicates, create and edit | Archive, archived profiles, restore and change history |
| --- | --- | --- | --- |
| ADMIN | Yes | Yes | Yes |
| RECEPTIONIST | Yes | Yes | No |
| DOCTOR | Yes | No | No |
| ASSISTANT | Yes | No | No |
| PATIENT or unassigned | No | No | No |

Basic detail contains the ID, code, name, birth date, phone, gender and status. The directory omits gender. Administrative detail adds email, address, emergency contact, administrative notes and revision. A grant in one clinic never applies to another. Multiple active grants combine only within their own clinic. The selected role limits the Flutter controls. No account gains patient self-service or clinical data access.

## D-04 · independent authority

An active account may submit, read, respond to or cancel its own request. An authorized Admin or Receptionist at that clinic may inspect another account’s request, ask a question, approve, reject, expire or revoke. Require original documents and the [in-person evidence matrix](BUSINESS_RULES.md) before approval. Deny self-review through every role. Doctors, Assistants, PATIENT and unassigned accounts have no review authority through those roles.

Personal profile access requires the narrow active grant even for staff. Disabled accounts, archived targets, ended grants and any non-active memberships fail closed. A missing membership is allowed. Review never changes clinic membership or role assignments. Receptionists cannot assign PATIENT or any staff role. Only administrators retain assignment authority.

## Dental service catalog · v0.6.0

| Active role in the clinic | Active categories and services | Archived reads, creation, edits, prices and price history | Archive, restore and audit history |
| --- | --- | --- | --- |
| Admin | Yes | Yes | Yes |
| Doctor | Yes | Yes | No |
| Receptionist or Assistant | Yes | No | No |
| Patient or unassigned | No | No | No |

Any active permitted role can authorize its action. A personal PatientAccess grant confers no staff permission. The app uses the selected role for display. The management catalog stays private. Booking exposes a separate minimal projection.

## Doctor working schedules · v0.7.0

The following matrix resolves the working-hours portion of D-05. See the separate v0.8 matrix for appointment operations.

| Active clinic role | List eligible doctors, view hours, exceptions, step and preview | Write weekly hours and exceptions | Change step and read audit |
| --- | --- | --- | --- |
| Admin | Yes | Any eligible doctor in clinic | Yes |
| Doctor | Yes | Own membership only | No |
| Receptionist or Assistant | Yes | No | No |
| Patient or unassigned | No | No | No |

The server evaluates active assignments. The app limits actions to the selected role. A personal access grant never confers staff access.

## Appointment permissions · v0.8.0

| Authority | Booking catalog, slots and creation | List and detail | Appointment audit |
| --- | --- | --- | --- |
| Admin or Receptionist | Active clinic patients including those without accounts | Clinic | Admin only |
| Doctor | No staff creation. Existing staff schedule preview remains available | Assigned doctor membership only | No |
| Assistant or PATIENT alone | No | No | No |
| Active PatientAccess | APPOINTMENT_CREATE for the selected patient | APPOINTMENT_READ for each patient | No |

The personal row applies independently to all accounts, including unassigned users. Apply the D-04 active account, patient, grant and membership checks. In-person approval can explicitly add both actions with `appointments: true`. They default to false. A verified relationship or READ_PROFILE alone conveys no appointment authority. Staff creation grants no patient access. Clinic roles combine on the server, and the selected Flutter role controls navigation only.

## Appointment management · v0.9.0

| Authority | Actions | Read boundary |
| --- | --- | --- |
| Admin | Confirm, reject, cancel, move including doctor change, check in, mark no-show, register and void walk-ins | Clinic list, operational history, arrivals and appointment audit |
| Receptionist | Same operational actions | Clinic list, operational history and arrivals |
| Doctor | Start and complete assigned bookings | Assigned bookings and limited operational history |
| Assistant or Patient role alone | None | None |
| Active personal grant | Cancel and move with appointmentManage | appointmentRead for the exact patient including family bookings, redacted timeline |

Combine active staff roles independently. Admin alone cannot start or complete. Personal access requires an active account, active patient, approved request and active grant. Membership is optional but any existing non-active membership denies that clinic. Personal endpoints never inherit staff authority. The in-person reviewer must verify the authority to cancel and move and explicitly submit both appointments and manageAppointments. Existing grants keep their old permissions. Withdraw and review again to change authority. No unrelated access follows from this approval.

## Daily operations · v0.10.0

| Active authority | Dashboard and history | Walk-in actions |
| --- | --- | --- |
| Admin or Receptionist | Clinic, doctor filters, operational history | Register, assign, reassign, unassign and void before start |
| Doctor | Own scheduled and assigned patients, own counts and limited operational history | Start and complete own visits |
| Assistant, Patient or personal grant alone | None | None |

The v0.9 appointment rules still apply. Only Admin has clinic audit authority. Existing personal grants remain unchanged.

## Examination authorization · v0.11.0

| Current authority | Clinical scope |
| --- | --- |
| Active responsible Doctor | Open assigned ongoing source, retrieve own record, save own draft, sign, read after completion and append signed corrections |
| Another Doctor | No direct record access. When responsible for a new visit, receives only current patient history and allergy information to reconfirm |
| Admin, Receptionist | Existing operational permissions only |
| Assistant, Patient, self or family grant | No examination access |

An assignment alone is insufficient. Creation requires an ongoing consultation and active doctor role. Later access requires the same membership, active role and original user. There is no replacement signer, reassignment or exception for an unavailable doctor. Multiple roles do not grant proxy rights.

## Dental procedures · v0.12.0

The examination matrix also governs every procedure, link, history entry and signed correction. The current responsible Doctor is the only performer and editor. No delegation. Service catalog access, appointment permissions, other staff roles and patient or family grants confer no procedure rights. Queue and catalog projections exclude procedure content.

## Treatment plans · D-06 approved 2026-12-30

Creation requires the authenticated active Doctor's own ongoing appointment or walk-in consultation. Validate and audit its encounter even when the optional origin is omitted. Derive the responsible membership and user on the server. Only that original active user with that same active membership and active Doctor grant in the original clinic may list, read history, revise, record decisions or manage execution for that patient across visits. Later operations need no ongoing visit. Suspension or revocation denies access immediately. No inheritance, transfer or delegation.

Each origin, diagnosis and procedure must independently belong to that doctor's authorized encounters for the same patient and clinic. Ownership adds no record access. No other staff, administrative, patient or family authority grants plan access.

## Patient treatment history

Apply the examination and D-06 rules independently on every history request. A qualifying encounter supplies only the patient scope. Check active account, membership and Doctor assignment again in the transaction. Match both original user and membership on every root. Filter linked plan references through the same owned plans. Never inherit authority from another visit, a plan, a directory record, a patient grant or administrative duties. No Assistant, Receptionist, Admin-only, Patient or family access. Do not project clinical history into directory, appointment or queue responses.

## D-03 · owner-approved v0.15.0 billing

Require authenticated identity, active clinic membership and same-clinic patient and sources on every operation. Combine active roles only. Suspension or revocation removes the corresponding authority immediately.

Receptionist and Admin may search clinic invoices, read patient billing history and totals, create and edit drafts, select completed procedures through the limited projection, add delivered active catalog services, change manual quantities, remove permitted items, issue and cancel drafts with reasons. Reject indirect changes to privileged decisions, including replacement or quantity changes, until Admin revalidates.

Only Admin may set, change or remove discounts, override or refresh draft prices, confirm issued cancellation, initiate replacements or read financial audit. Doctor, Assistant, Patient and family grants confer no billing rights. Financial roles convey no clinical access. Preserve D-06 owner checks independently for optional plan links. No payment permissions follow. Reuse [approved decisions](BUSINESS_RULES.md#d-07--internal-invoices) without reconfirmation.

## D-03 · Payments

Owner approved v0.16.0. Recheck authenticated active membership and union of active roles on every request including retries. Deny suspended or revoked authority, hide foreign resources and verify patient and clinic associations.

| Role | Grants |
| --- | --- |
| Receptionist | Read patient summary, invoice status, outstanding amounts, available deposits and history. Post direct payments, deposits and allocations. |
| Admin | All Receptionist grants plus reasoned direct and unused deposit refunds, transaction and allocation reversals and privileged audit reads. |
| Doctor, Assistant, Patient, family grant | None. Preserve independent clinical and personal rights. |

No other grants. Nobody may edit or delete posts, set status, bypass integrity or obtain clinical access through finance. No financial fields on personal routes.

## Reporting access

Approved v0.17.0. Check active account, clinic membership and active assignments on every request including pagination. Multi-role users may request only views authorized by a current assignment. The selected Flutter role narrows navigation. Revocation and suspension apply on the next request.

| View | Allowed scope |
|---|---|
| operations | Admin and Receptionist, clinic appointments, walk-ins, operational visits and patient aggregates |
| finance | Admin only, clinic invoices, work value, ledger and current debt and credit |
| doctors, services | Admin only, clinic activity aggregates |
| personal | Doctor only, own appointments, visits and procedures determined from server membership |

Admin has the full management dashboard. Receptionists have no aggregate finance, balance, doctor or service access. Doctor membership grants no clinic totals, financial, patient, service or peer activity access. Assistant, Patient and Family grants provide no reports. Existing patient-level finance and personal/family permissions remain unchanged. No clinical detail access through reports. Sharing inherits this matrix under [S01–S36](BUSINESS_RULES.md#report-sharing--v0180).

Admin-only management combines the authorized clinic summaries. Admin-only outstanding pages may show patient codes, totals and counts. Use the separate existing billing workflow for patient-level detail. Only Admin may select an individual doctor's activity or filter historical services. Doctor personal scope is fixed by the server. No new financial access follows from appointment or family permissions.

## Notification access

Only the authenticated recipient can list, count, mark or resolve their own entries. Validate the clinic and current authority on every request and before push. Apply D-04 to personal users without membership. Deny inactive membership and disabled accounts. Bind devices to the authenticated account only. Preferences never confer authority. No send endpoint. See [recipient matrix](releases/v0.19.md#execution-contract).

## Staff Web access · v0.19.1

The [identity decision](releases/v0.19.1.md) supersedes the v0.3 first setup rule. PATIENT is a ceiling before assignment. A new Google UUID has zero clinic memberships, roles, grants and chart access. FAMILY is a verified grant relationship. No new role is introduced.

| Local state | Permitted scope |
| --- | --- |
| Pending | Status, logout and current onboarding step only |
| Challenge or required enrollment | Status, logout and required challenge or enrollment |
| Active ADMIN | Home clinic staff accounts, staff roles, audit, local policy and personal settings |
| Active DOCTOR, RECEPTIONIST or ASSISTANT | Personal security and sessions only |
| Patient or family only, disabled user, suspended or revoked home membership | No protected staff Web access |

The local account has one home clinic. Any active staff clinic requiring MFA makes it mandatory across that local credential. Only the home clinic is administered from that credential. Revoke staff grants separately from patient rights. No self-grant, administrator reset by peer, cross-tenant credential reset or loss of the last usable local administrator. Existing clinical and billing permissions still apply on Mobile.

## Home clinic Web workspace

From v0.20.0 apply DEC-03–05 after local activation, MFA and active home membership. Combine only qualifying active home roles. Personal security remains available to active staff including ASSISTANT. Android privileges elsewhere do not enlarge the Web workspace.

| Workflow | Web access |
| --- | --- |
| Active patients | ADMIN and RECEPTIONIST administrative fields and edits, DOCTOR basic view only |
| Archived profiles, lifecycle and patient history | ADMIN |
| Link review, consent and independent grants | ADMIN and RECEPTIONIST, existing self-review restrictions apply |
| Active catalog | ADMIN, DOCTOR and RECEPTIONIST |
| Catalog edits, archived reads and prices | ADMIN and DOCTOR |
| Archive, restore and catalog audit | ADMIN |
| Membership and role directory, changes and audit | ADMIN, recent authentication for changes |

Temporary invitation, role intent, personal account, family grant or email match alone gives no business rights. Clinical and financial permissions remain separate.

### Database verification boundary

The isolated staff HTTP harness uses pidental_runtime with the [test ACL](../backend/verification/runtime-grants.sql). Fixture setup keeps its own owner connection. Database permissions do not represent human roles. Every request still requires the applicable clinic and resource checks above.
