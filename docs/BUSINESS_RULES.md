# Business rules

These rules interpret [the requirements](REQUIREMENTS.md) for the [database design](DATABASE.md). Apply the [permission matrix](PERMISSIONS.md) before every action. Proposed defaults below are design choices pending the listed decisions.

## Identity and linking · AUTH, ROLE, PAT, LINK

v0.3.0 requires explicit [first administrator setup](../README.md#clinic-roles-and-first-administrator). New users remain unassigned. Only a clinic administrator may enroll an account and grant any of the five roles, including PATIENT. No self-grants. Suspension pauses role grants and reactivation restores outstanding roles. Permanent membership revocation ends every role grant. Both suspension and revocation block personal reads under D-04. Rejoining after permanent revocation remains OPEN. Revoking one role leaves all others intact. A Patient role grants no patient record access.

Firebase provider linking adds a verified sign-in method to an existing account. NestJS maps the verified Firebase identity to a stable internal UUID. A provider change grants no role, clinic membership or patient permission. Never merge accounts or attach a patient by matching a phone number, name or birth date. If an identity belongs to another account, stop without transferring permissions. Staff can register two patients sharing a phone without creating either login. Use the clinic's patient code to distinguish them.

| Current state | Action | Result |
| --- | --- | --- |
| New | Submit self or family details | Pending request and submission event, no grant |
| Pending | Reviewer asks for information | Needs information, question retained |
| Needs information | Requester responds | Pending again, response retained |
| Pending | Reviewer verifies identity and consent or legal guardianship and approves | Approved, one grant for the selected patient and requester |
| Pending | Reviewer rejects | Rejected, no grant |
| Active grant | Authorized revocation | Grant ends, prior approval remains in history |

Require name, phone, birth date and relationship. Identity number is optional. Notes are optional codes. Do not approve incomplete requests. Block review of one’s own request even when the requester also holds a reviewer role. Record the verified relationship and approved actions independently of the submitted claim. Do not infer booking authority from permission to read. A second review of the same terminal request cannot create a grant. Reapproval after revocation should use a fresh request to preserve the chain of decisions.

## Scheduling · APT

- A booking covers the start instant up to but excluding the end. A 09:00–09:30 booking permits 09:30–10:00 and blocks 09:15–09:45 for that doctor. Check the whole duration against working time and any day off. Availability shown by the UI is provisional until commit.
- Proposed sequence is booked → confirmed → checked in. Rescheduling updates the same appointment. Cancellation releases the slot and preserves the row. Allowed shortcuts, changes after check-in and conflict handling for new days off are OPEN D-05.
- A walk-in can proceed directly to an encounter. If a doctor slot is reserved, use the same availability checks. Neither check-in nor the passage of time establishes treatment.

## Clinical work · TRT, PLAN, HIST

For v0.11.0, **Khám bệnh** opens one examination per ongoing source. Opening an existing record never creates another. Completion without an encounter remains valid. An existing draft blocks normal completion until signed. No retrospective creation, cancellation change or exceptional completion is introduced.

Save partial drafts with the current version. To sign, require complaint, assessment, at least one diagnosis description and a confirmed allergy state. UNKNOWN is an explicit choice, NONE means no known allergies reported, and KNOWN requires a substance. An empty list alone means nothing. Copy current clinic-patient history from the most recently signed visit once. Reconfirm on each visit. Signing freezes the snapshot. Corrections are separate chronological signed additions with a reason, without automatic changes to current history. An unavailable signer cannot be replaced in this release.

Use FDI quadrants 1–4 with positions 1–8 for permanent teeth and 5–8 with positions 1–5 for primary teeth. Patient right appears on the left. Mixed mode permits both sets. Unrecorded teeth have no implied finding. SOUND, MISSING and NOT_ASSESSED each stand alone. Incisal applies to positions 1–3 and occlusal to posterior teeth. Findings describe observations only. Diagnoses can be uncertain or explicitly deferred, general or linked to one tooth per entry. Free-text classification codes have no terminology validation.

A plan groups work over time. A planned date alone does not reserve a slot. A plan item can move from planned to completed or cancelled independently. Link performed work only to the matching plan, patient and service. One completed item does not close the entire plan. For [patient history](releases/v0.14.md), filter the doctor's own encounters by clinic date and service existence once per visit. Keep conflicting snapshots dated separately. Missing information is distinct from explicitly unknown or negative findings. Never infer resolution, current tooth state or current allergies. Show signed corrections separately.

## Catalog and money · SVC, BILL

See approved D-07 internal invoices below. See D-07 payments below.

| Measure | Calculation |
| --- | --- |
| Invoice total | Sum of quantity × snapshot unit price less the invoice discount |
| Receipts | Sum of payment amounts by receipt time, including deposits |
| Unapplied payment | Payment amount less all its allocations |
| Invoice outstanding | Issued total less allocations to this invoice |

Reject negative totals and allocations exceeding either remaining amount. Use a stable command ID for each invoice issue, receipt and allocation. Record cash or bank transfer once. Repeating the same request ID and payload returns the existing receipt. Reject reuse with different data. Applying a deposit moves credit against an invoice without generating a receipt. Keep payment history intact.

**Example.** Two items of 100,000 and 200,000 VND less 30,000 VND give a 270,000 VND invoice. A 50,000 VND deposit received yesterday and 100,000 VND received today, both applied, leave 120,000 VND due. Today's receipts are 100,000 VND even if both allocations were made today.

## Daily reports · RPT

Use `Asia/Ho_Chi_Minh` for business dates. Store timestamps in UTC. Convert consecutive local midnights into a half-open UTC interval. For example, 1 January 2026 runs from 31 December 2025 at 17:00 UTC through, but excluding, 1 January at 17:00 UTC. Tomorrow is the next local calendar day.

D-06 and D-09 resolved 2026-12-31. Apply the [approved dictionary](REPORT_METRICS.md). Count signed encounters independently of completed appointments and walk-ins. Count procedures by completion. Aggregate each source independently. Report current clinic debt and available deposits separately at calculation time.

Apply [S01–S36](#report-sharing--v0180) to Vietnamese text and PNG summaries through the Android chooser.

## Later reminders · NTF

Schedule in PostgreSQL through NestJS. A future authenticated Cloud Scheduler invocation triggers FCM dispatch. Default offsets are 15 minutes before for the Doctor and 24 hours and 3 hours before for the Patient. Use configured offsets when available. On a move, retire old reminders and create replacements atomically. On cancellation retire all pending reminders. Before dispatch recheck the appointment version, recipient eligibility and due time. Notify affected users of changes and requesters of approval or rejection. Keep lock-screen text generic.

## Decision register

The [requirements register](REQUIREMENTS.md#decisions-requiring-clarification) is authoritative. D-01 is resolved by the roadmap. D-09 uses Asia/Ho_Chi_Minh. Resolved portions are marked below. Other questions remain **OPEN**.

| ID | Decision needed before affected implementation |
| --- | --- |
| D-02 | Session lifetime, Firebase phone OTP configuration, shared phones and conflicting identities |
| D-03 | Clinical duty evidence and future patient onboarding |
| D-04 | Personal access resolved below. See explicit appointment grants below |
| D-05 | Schedule ownership, duration, transition permissions, walk-ins and conflicting days off |
| D-06 | Reporting resolved. [Approved reporting rules](REPORT_METRICS.md). Prior clinical and planning decisions remain in force. |
| D-07 | Catalog permissions resolved below. Invoice policy approved below. Payments approved below |
| D-08 | Resolved under v0.19.0 notifications |
| D-09 | Reporting resolved. [Approved reporting rules](REPORT_METRICS.md). Prior clinical and planning decisions remain in force. |
| D-10 | [Approved operational and recovery targets](MACHINE_RECOVERY.md#d-10-targets). Audit readers require least privilege and privacy review. |

## Decisions that affect workflow design

These are questions for the clinic, not additional release features. Leave undecided actions disabled.

- **D-03** Decide who establishes clinical duties before a first encounter, which history they cover and when they expire. End staff authority independently of retained participation history and unrelated patient grants. The last active Admin is protected by a transactional check. Resolve outstanding work on departure before clinical workflows. Patient search and duplicate handling are specified below. Shared numbers remain valid.
- **D-05** Decide who may confirm, move, cancel and check in at each stage, including late arrival and missed visits. Define duration, past booking rules and patient overlaps. A reserved walk-in can use a doctor slot. If arrival must precede assignment, decide how to persist arrival independently of appointments and encounters before v0.9.
- **D-06** One examination per source. Target dates have no appointment requirement. See treatment planning below for explicit completion rules.
See approved D-07 internal invoices below. See D-07 payments below.
- **D-08** See v0.19.0 notification decisions and execution contract. A patient without a registered eligible device has no FCM destination. Never redirect to someone sharing a phone number. Recheck eligibility on retries.
- **D-09** Use gross issued lines linked to completed work. Never estimate unbilled work or distribute invoice discounts. Report invoice flows by event date and cash by ledger posting date. See [metric dictionary](REPORT_METRICS.md).

## v0.4.0 registration and maintenance

Only the full name is required (nonblank, up to 150 characters). Keep the entered name for display. Use Vietnamese accent folding, including Đ, lowercase and collapsed spaces for search. A birth date is a valid YYYY-MM-DD calendar date through today in Asia/Ho_Chi_Minh. Gender is optional (MALE, FEMALE, OTHER). Phones allow 7–15 digits, an optional initial plus, spaces, dots, parentheses and hyphens. Strip formatting for comparison and translate Vietnamese 84 prefixes with 9–10 following digits to a leading zero. Validate email up to 254 characters, address up to 300, emergency name up to 150 and administrative notes up to 1000. Do not enter national identity numbers or medical information.

A shared normalized phone, an equal folded name, or a matching birth date with the supplied name contained in the stored name raises a possible match in that clinic. Only Admins can see archived candidates. Return at most five candidates for review. Confirmation permits creation even for identical names or contacts. This heuristic can miss matches or flag unrelated people. Never merge, reject on shared contact alone or grant account access.

Keep codes immutable. Archive preserves all profile fields and records the actor and time. Restoration clears the current archive markers and records its own event. Repeating the same status is a no-op. Ordinary changes require an ACTIVE profile and matching revision. Reload after conflicts. Future linking must use separate, verified permissions against the clinic and patient UUID.

## D-04 · approved v0.5.0 policy

An active account may request access without enrollment. A single READ_PROFILE grant for that user, clinic and active patient is sufficient unless an existing clinic membership is inactive, suspended or revoked. PATIENT alone never authorizes a read. Profile access alone never assigns a role, changes staff rights or permits booking.

A different active Admin or Receptionist confirms the signed-in request, checks original documents at the clinic and records IN_PERSON, identity, patient match and relationship as VERIFIED. Match the normalized patient name and any recorded birth date. Confirm the correct patient code even when phones are shared. Use the representative’s contact for a child. Optional notes are predefined codes only.

| Verified relationship | Basis | Consent | Authority |
| --- | --- | --- | --- |
| SELF | IDENTITY | NOT_APPLICABLE | NOT_APPLICABLE |
| PARENT | PARENTAL_AUTHORITY | NOT_APPLICABLE | VERIFIED |
| LEGAL_GUARDIAN | GUARDIANSHIP | NOT_APPLICABLE | VERIFIED |
| SPOUSE or OTHER_AUTHORIZED_PERSON | CONSENT | VERIFIED | NOT_APPLICABLE |

A parent must prove current authority. Marriage or kinship alone grants nothing. A reviewer may request additional evidence (NEEDS_INFO), receive a coded reply (PENDING), or reject with a predefined reason and NOT_VERIFIED outcome. The requester can cancel either open state. Reviewers can expire open requests after 30 days. Only PENDING can become APPROVED. Terminal decisions are final. Each active grant can be relinquished by its recipient or revoked by authorized clinic staff. Any subsequent grant requires a fresh review. There is no automatic restoration.

### D-07 · approved catalog scope in v0.6.0

Admin and Doctor maintain the catalog under the [role matrix](PERMISSIONS.md). Trim names and collapse whitespace. Preserve display accents. Fold case, combining marks and Đ for search and category uniqueness, including archived categories. Names require 1–150 characters, descriptions allow 1000 and category order is 0–999999. Ties sort by folded name then UUID. Service names may repeat. Identify services by UUID, with DV codes for staff.

Require an active category and a whole price between 0 and 999,999,999,999 VND. Optional estimates of 1–1440 minutes are informational. They do not reserve or guarantee a slot. A new list price takes effect at commit. Retain the initial price and every actual change. A change from 100 to 120 leaves an existing copy at 100. Future procedures and invoice lines must store their own service and price snapshots. See D-07 below.

Archive preserves history and blocks edits. Move or archive active services before archiving their category. Restore the category first, then restore individual services. Repeating the current status makes no change. Stale conflicting writes require a reload.

## Doctor working time · v0.7.0

D-05 is settled for staff schedule ownership and preview only. [Permissions](PERMISSIONS.md) apply. The clinic uses Asia/Ho_Chi_Minh throughout the supported years 2000–2099. Its midnight is 17:00 UTC on the previous date. Time zone editing is disabled to prevent silent changes to saved hours. Weekly hours are recurring local minutes on ISO weekdays 1 (Monday) to 7 (Sunday). An empty day means no work. Split overnight work at 24:00. Each half-open interval satisfies 0 ≤ start < end ≤ 1440. Reject overlaps, allow adjacency and merge adjacent effective hours before fitting durations. The API accepts up to 112 weekly intervals. The editor offers 16 per day.

For each local date start with the current template. Apply at most one exception.

- FULL_DAY_OFF clears the day and accepts no intervals.
- BLOCK_INTERVALS subtracts the union of the supplied breaks from the template.
- REPLACE_DAY_SCHEDULE uses only the supplied working hours, even on a normally closed day.

Both interval types require 1–16 non-overlapping ranges. Removing an exception restores the current template. A past date shows the rule effective under today's template, not a snapshot of earlier edits. Consult the audit trail for prior changes.

Align candidate starts to multiples of the clinic step from midnight (5, 10, 15, 20, 30 or 60 minutes, initially 15). Round the working start up, advance by one step and include a start only if it has not elapsed and the full requested 1–1440 minutes fit by the end of that continuous interval. A 45-minute visit in 08:00–12:00 at 15-minute steps ends exactly at noon for the last start of 11:15. Keep gaps empty. Do not persist candidates.

Availability is provisional. Booking must authorize PatientAccess, resolve an active service, snapshot duration on the appointment, subtract reservations and revalidate under the doctor lock. Later service edits must leave prior durations intact. See the booking rules below for reservation protection.

## Booking rules · v0.8.0

D-04 permits self, parent, guardian and other verified representatives to book only with explicit appointment authority for the exact patient. Verify the same in-person evidence plus authority to view and create appointments. A profile approval alone grants neither action. Revocation removes subsequent personal access, including replay. It does not cancel reservations or erase history.

D-05 now permits a single active clinic service with a configured 1–1440 minute duration and an active category. Any eligible active Doctor in that clinic may be selected. There are no service-specific qualification assertions. A schedule preview remains informational. Booking uses the effective windows, clinic step from local midnight and server time in Asia/Ho_Chi_Minh. Query one date from today through today + 30 calendar days inclusive. Lead time is zero and start must be strictly future. Configurable lead times and horizons are deferred.

Availability results are not reservations. Require the full half-open interval to fit. Reject a doctor or patient overlap when existing start precedes requested end and existing end follows requested start. Adjacency is allowed. Protect future and ongoing reservations against incompatible weekly, exception and step changes. Reject the edit atomically. Ineligibility prevents new bookings and never moves existing ones.

PENDING appointments reserve their time immediately. CONFIRMED, CHECKED_IN, IN_PROGRESS and COMPLETED also block. CANCELLED and NO_SHOW are reserved for future nonblocking states. Only PENDING can be created. No transitions, reminders, automatic expiry or walk-ins are available. Appointment creation is not treatment. Appointment creation is not billing. Prices are estimates. Future charges must use separately authorized procedure and billing records.

## Appointment management · v0.9.0

D-05 resolves scheduled arrivals, changes and walk-ins. These rules supersede the earlier proposed transitions. Staff means active Admin or Receptionist here.

| Starting state | Action | Result | Condition |
| --- | --- | --- | --- |
| PENDING | Confirm | CONFIRMED | Staff, active patient and eligible doctor, before scheduled end |
| PENDING | Reject | REJECTED | Staff and approved reason, including expired requests |
| PENDING or CONFIRMED | Cancel | CANCELLED | Staff with reason or authorized personal grant |
| PENDING or CONFIRMED | Move or change doctor | PENDING | Same authority as cancellation, successful slot validation |
| CONFIRMED | Check in | CHECKED_IN | Staff, any time on scheduled Asia/Ho_Chi_Minh date |
| CONFIRMED | Mark absent | NO_SHOW | Staff at or after scheduled end, including the exact instant |
| CHECKED_IN | Start | IN_PROGRESS | Assigned eligible Doctor |
| IN_PROGRESS | Complete | COMPLETED | Assigned eligible Doctor |

All other transitions fail. COMPLETED, REJECTED, CANCELLED and NO_SHOW are terminal. Only the last three release scheduled time. Confirmation keeps the original reservation. The system never expires or marks appointments absent automatically. Actual start and completion do not extend or shorten scheduled intervals. Completion creates no medical record, treatment, invoice or payment.

Use server time. A personal cancellation or move is allowed when the old start is at least 120 minutes away, including exactly 120 minutes. Staff may bypass the cutoff with DOCTOR_UNAVAILABLE, CLINIC_UNAVAILABLE, PATIENT_REQUEST, SERVICE_UNAVAILABLE or OTHER. Rejection and walk-in void also require a reason from this list. There are no free-text reasons or fees.

Moving preserves the appointment ID, code, patient, original actor, source, creation time and immutable service snapshots. A doctor change counts as a move. Recompute end using original duration, even after a price or duration edit. Target times follow the booking horizon, local step, effective windows, exceptions, strictly future start and doctor and patient overlap rules. An identical doctor and start leave status and history unchanged. A failed move keeps the original reservation. For a different patient or service, cancel and book again. Archived services or categories require staff help. PatientAccess revocation never cancels a reservation.

A walk-in requires an existing active patient. An unexpired pending, confirmed, checked-in or ongoing appointment on that local date takes precedence. Review it and confirm if necessary before check-in. Otherwise staff can register WAITING without service, doctor, patient account, grant or appointment. One waiting arrival per patient per clinic-local date is active. A later day permits another visit while preserving the earlier history. A void permits same-day correction. No assignment, queue priority or clinical work occurs.

## Daily operations · v0.10.0

Use the approved fixed Asia/Ho_Chi_Minh calendar. A local day includes its midnight and excludes the following midnight. Include bookings starting before day end and ending after day start, and walk-ins arriving within the day. Today additionally includes unresolved earlier CHECKED_IN, WAITING, ASSIGNED and IN_PROGRESS items, marked once as carry-over. Never auto-close them. The view reflects current state, not historical snapshots.

After authorized filters, each source total counts all matching rows including terminal states. Each status count partitions its source, with missing counts equal to zero. Waiting counts CHECKED_IN appointments and WAITING or ASSIGNED walk-ins. Current counts IN_PROGRESS only. Completed counts COMPLETED only. These are operational visit counts. Formal reporting remains v0.17.0. The assignment picker shows live doctor activity and assigned walk-in backlog independent of the search.

Order waiting by check-in event or arrival time, then source and ID. No triage. Elapsed seconds run from actual arrival to server time or actual start, clamped to zero. Changes of doctor never reset the clock. WAITING can be assigned or voided. ASSIGNED can be reassigned, unassigned to WAITING, voided or started. IN_PROGRESS can only complete. COMPLETED and VOIDED are final. Only void requires a reason. Assignment outside working hours or to a busy doctor is allowed with warning.

Walk-ins remain separate from scheduled appointments. Assignment never reserves time. Multiple people can wait for one doctor. A busy doctor may have a concurrent scheduled reservation. Show the conflict without extending, cancelling or moving reservations. Completion creates no clinical record or invoice. A future encounter will need independent authorization and explicit creation.

## Dental procedures · v0.12.0

DRAFT can start, complete directly or cancel. IN_PROGRESS can complete or cancel. COMPLETED documents performance only. The doctor may correct documentation while the encounter remains editable. Service changes require a procedure draft and an active replacement service. Preserve historical code and name through catalog changes. CANCELLED retains the reason and optional explanation. Neither terminal state can be reversed.

Resolve all procedures before signing. After signing only append signed additions. Neither recording work nor linking teeth changes the odontogram or generates diagnoses. Linked diagnoses must retain their encounter-local position. No plans, financial amounts, inventory or patient publication.

### D-06 plan ownership · approved 2026-12-30

Apply the [owner-only decision](PERMISSIONS.md#treatment-plans--d-06-approved-2026-12-30) to independent plans across visits. Only creation requires an ongoing consultation. Unrelated reporting decisions remain open.

### Treatment planning · v0.13.0

Multiple independent plans may span visits. A target date reserves no slot. Draft phases and items are ordered by the doctor. Service code and name are captured at selection and retained across unchanged revisions even after archival. Only active services in active categories may be newly selected. A plan neither diagnoses nor changes observed tooth findings.

Draft → proposed → accepted → in progress → completed. Initial refusal ends the plan. Cancellation closes unfinished scope. A replacement draft or proposal never interrupts an accepted plan. Refusing a replacement leaves the active revision unchanged. A new proposal requires its own decision. A staff record of a patient's response is neither a signature nor legal informed consent.

Planned items can start, defer or cancel. Deferred work resumes into execution. Only an effective item in progress can receive a completed procedure with matching service, teeth and surfaces. One procedure supports one logical item at a time. The doctor explicitly records whole units, including zero for an intermediate step. The sum cannot exceed planned quantity. Completion requires the full quantity and a separate clinical action. Linking leaves the encounter untouched. Correct an erroneous link before completion with an audited unlink. Cancellation retains all prior units.

Count completed items over all non-cancelled items in the effective revision or phase. Deferred items remain unfinished. Zero actionable items yield no ratio and cannot complete. Report all status counts, planned units and performed units including work on cancelled items. Plan completion requires at least one completed item, no remaining actionable work, no pending revision and an explicit action. No financial interpretation applies.

## D-07 · Internal invoices

Product owner approved these release-local BILL labels and [D-03 financial permissions](PERMISSIONS.md) for v0.15.0 on 2026-12-31. They supersede earlier billing proposals. Carry forward until explicitly changed.

1. BILL-01 Use exact bounded whole nonnegative VND. Reject overflow and excess precision.
2. BILL-02 Round each percentage half up to whole VND. Apply line discounts first, then invoice discount on remaining net. Server totals govern previews.
3. BILL-03 Allocate INV-YYYY-000001 transactionally per clinic and Asia/Ho_Chi_Minh calendar year at issue only. Never reuse cancelled numbers or promise gaplessness.
4. BILL-04 Snapshot service ID, code, name, catalog unit price and source on addition. No automatic refresh.
5. BILL-05 Admin alone may override or refresh draft prices with reason. Audit old and new values, actor and time and recalculate.
6. BILL-06 Admin alone may add, change or remove fixed or percentage discounts at either level with reason and immutable change history. Maximum 100% or eligible amount. Never clamp.
7. BILL-07 Issue zero only with eligible items and authorized free pricing or discounts with applicable evidence. Reject empty issue. No synthetic receipt.
8. BILL-08 Reserve each COMPLETED procedure once across active drafts and issued invoices using transactional database uniqueness. Leave clinical records intact.
9. BILL-09 One unit per procedure regardless of teeth or surfaces. No splits. Manual quantities are positive integers.
10. BILL-10 Inactive historical procedures retain original service code and name. Use configured billing price or require reasoned Admin price confirmation if absent. Never substitute.
11. BILL-11 Distinguish manual charges. Require active catalog selection and recorded confirmation of separate delivered work. No free text, fabricated procedures or duplicate allocation bypass. Confirmation cannot prove real-world delivery.
12. BILL-12 No advance billing. Plans and clinical completion create no automatic liability.
13. BILL-13 Receptionist or Admin may cancel drafts with reason. Preserve invoice and audit and release reservations atomically.
14. BILL-14 Only Admin may explicitly confirm issued cancellation with reason. Preserve number, lines, discounts, amounts, snapshots and issuance metadata. Record actor and time. No refund.
15. BILL-15 Admin may start a new draft linked to a cancelled original for the same clinic and patient. Revalidate eligibility, reservations, prices and discounts. No cycles, conflicting active replacements or automatic issuance. Number independently.
16. BILL-16 Release allocations on cancellation transactionally with immutable association and release history. Permit eligible rebilling without clinical edits.
17. BILL-17 Allow multiple encounters for one patient and clinic. No mandatory appointment.
18. BILL-18 Freeze patient code and name at issue. Avoid other identity copies.
19. BILL-19 Allow only opaque procedure and patient references, service code and name, completion date, billing price, eligibility and allocation status. Exclude clinical content, teeth, diagnoses, findings, histories, allergies, notes, addenda and plan details from all financial surfaces including errors, logs and audit. Preserve D-06.
20. BILL-20 Internal clinic documents only. No tax compliance or exemption claim, VAT, electronic tax invoices, printing, PDF, delivery, insurance or accounting. Defer payments, deposits, refunds and balances to separate future scope (payments v0.16, reporting v0.17).

## D-07 · Payments

Owner approved v0.16.0, 2026-12-31. Preserve BILL-01–20. These decisions supersede earlier payment sketches and require no reconfirmation.

- P01 Whole VND only, exact arithmetic.
- P02 Only ISSUED invoices accept settlement.
- P03 Allow full, partial and multiple payments.
- P04 Direct payments and allocations cannot exceed current outstanding.
- P05 Record excess separately as an explicit deposit.
- P06 Staff record CASH, BANK_TRANSFER, CARD or OTHER manually.
- P07 Require transfer and card references. Never retain payment credentials.
- P08 Posted transactions are immutable.
- P09 Never hard-delete transactions.
- P10 Correct errors with linked compensating entries.
- P11 Only Admin may reverse, with reason.
- P12 Only Admin may refund, with reason.
- P13 Allow full or partial refunds within remaining eligibility. Prevent duplicates.
- P14 Direct refunds reopen corresponding invoice debt.
- P15 Accept deposits before invoicing.
- P16 Each deposit has one clinic and one patient.
- P17 No transfers across patients, family or clinics.
- P18 Explicit partial or full allocation requires available funds and a matching issued invoice.
- P19 Available deposit cannot be negative.
- P20 Only Admin may refund unused deposits, with reason.
- P21 Block issued cancellation until all effective settlement is resolved.
- P22 Replacements inherit no settlement.
- P23 Derive UNPAID, PARTIALLY_PAID or PAID from effective settlement only.
- P24 Zero-total issued invoices are PAID without a transaction.
- P25 Sum outstanding issued invoices only.
- P26 Show available deposits separately without automatic netting.
- P27 Unique PAY-YYYY-NNNNNN per clinic and Asia/Ho_Chi_Minh year. Never reuse committed numbers.
- P28 Server timestamps only. No backdating.
- P29 Require immutable audit for every mutation.
- P30 Require idempotent financial mutations.
- P31 Serialize competing settlement, deposit use, adjustments, cancellation, numbering and retries in database transactions.
- P32 Minimum financial projections only. Preserve clinical boundaries.
- P33 No patient or family financial access.
- P34 No external integrations or automatic verification.
- P35 Internal records only. No tax or certification claims.
- P36 No write-offs, bad debt accounting, installments or debt transfers.

## Approved reporting policies · v0.17.0

Recovered 2026-12-31. Reporting D-06 and D-09 resolved. [Metric definitions](REPORT_METRICS.md) and [report access](PERMISSIONS.md#reporting-access) govern RPT-01 and RPT-02. Preserve all earlier non-reporting decisions.

- R01 Integer VND only. R02 Authoritative invoices and ledger. R03 Separate invoiced value and receipts.
- R04 Attribute issuance by issuedAt. R05 Exclude drafts. R06 Show cancellation by cancelledAt separately and subtract period cancellations from period issuance.
- R07 Use postedAt for movements. R08 Include advance deposits in external receipts without assuming revenue. R09 Allocation is internal.
- R10 Show actual refunds separately and reduce net receipts. R11 Show erroneous reversals as corrections, never as refunds.
- R12 Reuse v0.16 current outstanding calculations. R13 Show unused deposits separately without netting.
- R14 No profit. R15 Internal management only, no accounting or tax claim.
- R16 Keep appointments and WalkInArrival separate, no duplicate visits. R17 Use real lifecycle states for completed, cancelled and no-show counts.
- R18 Require an eligible clinical encounter and actual consultation completion. D-06 signing and procedure completion have separate clocks. Never count addenda.
- R19 New patients by clinic record creation. R20 Returning patients require an earlier eligible visit. R21 Deduplicate unique patients.
- R22 Only completed eligible procedures. R23 Attribute visits and procedures to doctors, no payroll or commissions. R24 Never infer quality from volume. R25 Preserve historical service names and amounts.
- R26 Asia/Ho_Chi_Minh. R27 Today, yesterday, trailing seven days, current and prior month and custom dates. R28 Operations default today. R29 Finance defaults current month.
- R30 Backend computes all results. R31 Active clinic membership and authorization. R32 Admin gains no clinical access. R33 Doctor self only. R34 No patient or family reporting.
- R35 Timestamp current balances, never historical closing figures. R36 No fabricated empty data. R37 Loading, empty, error and refresh. R38 Bound ranges and paginate details.
- R39 Prefer read-only aggregation, migrate only when necessary. R40 No Excel, PDF, print or automatic delivery.

## Report sharing · v0.18.0

Owner approved. Applies to RPT-03 and the [sharing contract](releases/v0.18.md).

- S01 Native Android sharing. S02 User selects the destination, no app list. S03 Plain text or PNG.
- S04 Aggregate summaries only. S05 Details stay in PiDental. S06 Use existing authoritative report results without local calculations.
- S07 Inherit the reporting matrix. S08 No additional permissions. S09 No patient identifiers or contact details. S10 No clinical records. S11 No individual financial records. S12 Finance requires aggregate finance access.
- S13 Preview the exact content. S14 Explicit confirmation. S15 Warn that recipients may save and forward it.
- S16 Use pidental URIs. S17 Navigation only. S18 Authentication required. S19 Resume after login. S20 Recheck current membership, roles and scope. S21 Never substitute a different clinic. S22 Safe denial without report values.
- S23 Read current results, no snapshot. S24 Resolve relative dates explicitly. S25 Asia/Ho_Chi_Minh. S26 Vietnamese labels, dates and exact VND.
- S27 Private temporary files with safe URI grants. S28 No storage permission. S29 No persistent migration by default. S30 No paid dependencies.
- S31 Custom links may be plain text. S32 Separate external representation for future verified links. S33 Attach the link as text with PNG where supported. S34 Keep summaries usable alone. S35 Opening a chooser proves no delivery. S36 Preserve the complete canonical owner report.

## Notifications · v0.19.0 · D-08

Owner baseline. See [release gates and recipient matrix](releases/v0.19.md#execution-contract).

- N01–04 In-app history is authoritative. Android FCM is optional. No other messaging, broadcasts or marketing.
- N05–08 Only committed backend events generate entries. Flutter cannot create them. Scope by recipient and clinic using current assignments and exact grants.
- N09–11 Notifications grant nothing. Authenticate and reauthorize every open, including suspension, revocation and reassignment.
- N12–15 Use generic Vietnamese text. No identity, contact, clinical or financial details in payloads, logs, analytics or lock screens. No copied records.
- N16–18 Asia/Ho_Chi_Minh, UTC storage, authoritative appointment start. Owner resolved N18 in favor of NTF-01. Patients default to 24 hours and 3 hours, Doctors to 15 minutes. Each user may replace personal offsets. Recompute pending work on preference changes, moves and cancellations. Never duplicate or send expired reminders.
- N19–22 Suppress ineligible, cancelled, completed, no-show and expired reminders. Replace on move. Idempotent processing and unique logical notifications.
- N23–26 Multiple devices. Protect tokens, rotate, atomically reassign on account change, deregister on logout and disable permanently invalid tokens. No fallback by phone.
- N27–29 Commit durable work with the event. Provider failure cannot undo business writes. Bound retries with observable outcomes.
- N30–33 Optional category push controls and separate Android consent never disable history. Idempotent read timestamps, stable pagination.
- N34–36 Strict read-only destinations, no authorization tokens, public APIs or anonymous access.
- N37–40 Isolated synthetic tests only. Never contact patients. Provider acceptance proves neither receipt nor read. Preserve tracking and canonical reporting.

## Staff identity · v0.19.1

The operator creates only a pending initial invitation. Its recipient must complete onboarding to receive the first assignment. Google sign-in alone establishes patient-level identity without the clinic PATIENT assignment or any connection to a record. Staff suspension via the Web revokes staff assignments while keeping unrelated patient grants. D-04 still applies to whole-membership suspension or revocation. See [staff permissions](PERMISSIONS.md#staff-web-access--v0191).
