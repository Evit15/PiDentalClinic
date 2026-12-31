# Dental Clinic Management System

This system supports clinic operations and treatment tracking. It does not replace an official electronic medical record (EMR) system.

## Reading this document

Each row has a unique ID, a priority, a business rule and an observable acceptance criterion. All examples use synthetic data.

- **Core** covers required product capabilities across releases. It does not imply delivery in the first release.
- **Later** identifies deferred requirements for phone authentication and notifications, following the project guidance on FCM.
- **Future** identifies improvements outside the initial scope. Their criteria describe the intended outcome if commissioned.
- **OPEN** marks a decision that needs clarification before implementing the affected behavior.

Implement one release at a time, targeting roughly five hours of development per release. The [Android roadmap](ROADMAP.md) sets the milestone sequence. Larger milestones span independently testable five-hour sessions. This document does not authorize future releases.

## Product scope

| ID | Priority | Business rule | Acceptance criteria |
| --- | --- | --- | --- |
| SCP-01 | Core | Deliver Android first with Vietnamese UI and platform-independent Flutter/Dart business logic. | The release workflows run in Vietnamese on Android. Business rules can be tested without Android APIs. |
| SCP-02 | Core | Initially store structured data only, including text fields for notes. | Staff can complete patient and treatment workflows without camera access or image attachments. No image upload or storage is available. |

## 1. Authentication

| ID | Priority | Business rule | Acceptance criteria |
| --- | --- | --- | --- |
| AUTH-01 | Core | Support Google sign-in through Firebase Authentication. | Successful sign-in establishes a session. Firebase Admin SDK verifies the ID token in NestJS. Repeated sign-in returns the same internal UUID independent of Firebase UID. |
| AUTH-02 | Core | Manage sessions and allow logout. | A valid session allows authorized actions. After logout or loss of a valid session, the client requires authentication for protected actions. |
| AUTH-03 | Core | Linking a provider must preserve one user account. A patient phone number alone cannot establish account ownership. | After linking, either provider opens the same account with the same permissions. An identity already linked elsewhere does not create a duplicate or silently transfer access. |
| AUTH-04 | Later | Support phone number login by one-time password (OTP). | A valid OTP authenticates the associated account. Invalid or expired codes fail. |

## 2. Roles

| ID | Priority | Business rule | Acceptance criteria |
| --- | --- | --- | --- |
| ROLE-01 | Core | Support Admin, Doctor, Receptionist, Assistant and Patient. One user may hold multiple roles. | A Doctor who is also a Patient can use both sets of authorized actions from one account. Clinical access restrictions still apply. |
| ROLE-02 | Core | Only authorized Admins may assign or end staff roles, including Admin. | An authorized Admin can grant a staff role. An unauthorized user attempting the same operation directly through the API is denied. |

## 3. Patient management

| ID | Priority | Business rule | Acceptance criteria |
| --- | --- | --- | --- |
| PAT-01 | Core | Keep patient profiles separate from login accounts. Staff can register patients without accounts. | Staff can save and retrieve a patient profile without creating a login or granting anyone patient access. |
| PAT-02 | Core | Staff can search by name, phone number or patient code. Patients may share a phone number. | Two profiles with the same phone remain distinct. Phone search returns both. Each can also be located by name and patient code. |

## 4. Patient profile linking

A provider link connects a sign-in method to an account. A patient access permission connects an account to a patient profile. Signing in alone grants no access to a matching profile.

| ID | Priority | Business rule | Acceptance criteria |
| --- | --- | --- | --- |
| LINK-01 | Core | Users may request access for themselves or family members. Collect name, phone number, date of birth, relationship and notes, with an optional identity number. | Both self and family requests can be submitted without an identity number. The reviewer sees the submitted details. Submission grants no access. |
| LINK-02 | Core | Admins and Receptionists can verify a request, ask for more information, approve or reject it. | Either reviewer role can request clarification and review the response. Pending, incomplete and rejected requests create no permission. Other roles alone cannot approve. |
| LINK-03 | Core | Verify consent or legal guardianship before approval. Independent approval records the verified relationship and allowed actions for the specific account and patient. | Self-approval and approval without verification fail. Successful approval grants access to the selected profile only, even when others share its phone number. |
| LINK-04 | Core | Support multiple linked family members and multiple authorized guardians per patient. Allow individual permissions to be revoked. | One account can access two approved profiles and two guardians can access the same profile. Revoking one grant blocks subsequent reads through that grant and leaves the others intact. |
| LINK-05 | Core | Preserve review history and audit permission changes. | Reviewers can trace requests for information, approvals, rejections and revocations to the relevant request or grant, actor and time. Revocation preserves prior decisions. |

## 5. Appointment management

| ID | Priority | Business rule | Acceptance criteria |
| --- | --- | --- | --- |
| APT-01 | Core | Patients can book appointments. Receptionists can create appointments and register walk-ins. | A patient and a Receptionist can each make a booking. A Receptionist can register an arrival without a prior booking. |
| APT-02 | Core | Respect doctor schedules and days off. Prevent overlapping bookings for the same doctor. | Booking or moving an appointment outside working hours, onto a day off or into an occupied interval fails. Of two concurrent requests for the same available doctor and time, only one succeeds. |
| APT-03 | Core | Support confirmation, cancellation, rescheduling and check-in. | Confirmation and check-in are visible on the appointment. Cancellation releases the slot. A successful move releases the old slot. A failed move preserves the original booking. |
| APT-04 | Core | Doctors and Assistants can view daily schedules within their authorized scope. | Both roles can see the selected day's appointments with updated times and statuses. |

## 6. Treatment records

| ID | Priority | Business rule | Acceptance criteria |
| --- | --- | --- | --- |
| TRT-01 | Core | Keep scheduled appointments separate from actual treatment encounters. | Booking, check-in and cancellation alone never count as completed treatment. A walk-in can receive a treatment record without a prior booking. |
| TRT-02 | Core | Patients may read only their own authorized records and those covered by active linked permissions. | A patient can open an authorized record. Direct requests for an unrelated record or one whose only grant was revoked fail. |
| TRT-03 | Core | Doctors and Assistants may read and enter treatment information only within their clinic and clinical duties. | Each role can read and enter information for an authorized encounter. Both read and write attempts outside the clinic or duty scope fail. |
| TRT-04 | Core | Support diagnosis, notes, medical history, allergies and multiple procedures per encounter. | Reopening a saved encounter shows the clinical information and two separately recorded procedures under one encounter. |
| TRT-05 | Core | Doctors confirm completed treatment records. Preserve modification history. | A Doctor can confirm completion. An Assistant acting alone cannot. After an authorized edit, the prior and revised information, editor and time remain traceable. |

## 7. Treatment plans

| ID | Priority | Business rule | Acceptance criteria |
| --- | --- | --- | --- |
| PLAN-01 | Core | A patient can have multiple plans. Each plan can span multiple encounters and follow-up visits over several months. | Two plans for one patient remain distinct. One plan can show two encounters and a follow-up scheduled months later. |
| PLAN-02 | Core | Track planned, completed and cancelled items independently. | Completing one item and cancelling another leaves a third planned item unchanged. All three statuses are visible. |

## 8. Service management

| ID | Priority | Business rule | Acceptance criteria |
| --- | --- | --- | --- |
| SVC-01 | Core | Maintain a configurable dental service catalog. Doctors and Admins can create services. | Both roles can add services with prices. The catalog can represent fillings, scaling, extractions and consultations without code changes. |
| SVC-02 | Core | Store historical prices independently of current catalog prices. | Changing a catalog price from 100 to 120 leaves previously recorded items priced at 100 and their historical totals unchanged. |

## 9. Billing and payments

| ID | Priority | Business rule | Acceptance criteria |
| --- | --- | --- | --- |
| BILL-01 | Core | Invoices support multiple service items and discounts. | Items worth 100 and 200 with a discount of 30 produce an invoice total of 270. Issuing the invoice records no payment. |
| BILL-02 | Core | Record cash and bank transfers, including deposits and partial payments. Preserve payment history. No online gateway is required initially. | A cash deposit and a later bank transfer remain separately identifiable by amount, method and date. Neither requires an online payment. |
| BILL-03 | Core | Distinguish invoice totals, actual receipts and outstanding balances. Count applied deposits only once. | For an invoice of 270, an applied deposit of 50 and a partial payment of 100 yield receipts of 150 and a balance of 120. The invoice total remains 270. |

## 10. Patient treatment history

| ID | Priority | Business rule | Acceptance criteria |
| --- | --- | --- | --- |
| HIST-01 | Core | Doctors can review authorized patient history across visits and owned treatment plans. | Filter by clinic day, service, event, status or FDI target. Apply [independent source authorization](PERMISSIONS.md#patient-treatment-history) before projection and paging. |

## 11. Notifications

| ID | Priority | Business rule | Acceptance criteria |
| --- | --- | --- | --- |
| NTF-01 | Later | Schedule configurable reminders server-side using FCM for delivery. Defaults are 15 minutes before for the Doctor and 24 hours and 3 hours before for the Patient. | For an appointment booked well in advance, the server schedules all three default reminders without relying on an open app. Configured offsets replace the defaults. |
| NTF-02 | Later | Retire obsolete reminders when appointments move or are cancelled. | After rescheduling, only reminders for the new time remain active. Cancellation leaves no pending reminders for that appointment. |
| NTF-03 | Later | Notify affected users of appointment changes and requesters of patient linking results. | A changed appointment generates an update for the intended recipients. Approval and rejection each generate the corresponding result for the requester. |

## 12. Daily reports

| ID | Priority | Business rule | Acceptance criteria |
| --- | --- | --- | --- |
| RPT-01 | Core | Admin and Receptionist share operational and patient statistics. Admin also sees service and doctor groups. Doctor sees own activity only. Apply [R01–R40](BUSINESS_RULES.md#approved-reporting-policies--v0170). | Shared counts agree. Restricted projections are denied. One completed encounter with two procedures counts once and shows both services. Tomorrow's appointments are counted separately. |
| RPT-02 | Core | Admin only. Separate billed completed work, invoicing, ledger movements, timestamped current balances and deposits per [dictionary](REPORT_METRICS.md). | A payment received today for an earlier invoice contributes to today's receipts without increasing today's service value. Unpaid amounts remain distinguishable from receipts. |
| RPT-03 | Core | Share an aggregate text summary to Zalo through the Android share sheet. Exclude sensitive patient information. | With Zalo installed, the user can select it and preview aggregate figures without patient names, identifiers, contact details, clinical notes or individual patient details. No Zalo OA integration is needed. |

## 13. Security and recovery

| ID | Priority | Business rule | Acceptance criteria |
| --- | --- | --- | --- |
| SEC-01 | Core | Enforce clinic isolation, RBAC and resource-level access in NestJS. Flutter uses the REST API only. | A user authorized only for clinic A cannot read or modify clinic B data by forging roles, clinic IDs or resource IDs. Client artifacts contain no database or Admin credentials. |
| SEC-02 | Core | Enforce permissions and transactional business operations on the server through NestJS services and Prisma transactions. | A forced failure while creating a grant leaves neither a new grant nor an approved request. Concurrent bookings satisfy APT-02. |
| SEC-03 | Core | Audit sensitive access and changes. | An authorized sensitive record read and a modification each produce an audit entry identifying the actor, action, target, clinic and time. |
| SEC-04 | Core | Maintain a backup and restore strategy. | Document backup and restoration steps. Restore a synthetic backup in isolation and verify records, relationships and clinic access boundaries. |
| SEC-05 | Core | Never use real patient data in development or testing. Never commit secrets or real patient data. | Development and test fixtures contain only synthetic patient data. Repository review finds no committed credentials or real patient information. |

## 14. Future improvements

| ID | Priority | Business rule | Acceptance criteria if commissioned |
| --- | --- | --- | --- |
| FUT-01 | Future | Web is the second platform. Wait for an explicit request. | Agreed workflows run in a browser using shared business logic. |
| FUT-02 | Future | iOS follows Web. Wait for an explicit request. | Agreed workflows run on iOS using shared business logic. |
| FUT-03 | Future | Add camera capture, image upload and storage. | An authorized user can capture, upload and retrieve an image for the intended record. Unauthorized access fails. |
| FUT-04 | Future | Add an odontogram. | An authorized clinician can record and revisit tooth-specific findings on a dental chart. |
| FUT-05 | Future | Add PDF receipts. | A generated PDF receipt reflects the recorded payment amount. |
| FUT-06 | Future | Add online payments. | A successful online payment appears in payment history and updates the balance once. |
| FUT-07 | Future | Integrate Zalo Official Account (OA). | The agreed communication workflow succeeds through a test OA. The workflow remains OPEN. |

## Decisions requiring clarification

| Decision | Status | Related requirements | Question |
| --- | --- | --- | --- |
| D-01 | Resolved | All | Insert v0.1.1 before v0.2.0 and follow the remaining milestones through v1.0 in roadmap order. Estimates remain revisable. |
| D-02 | OPEN | AUTH-02–04 | What session lifetime, logout validation, Firebase phone OTP configuration and verification process apply when a provider identity already belongs to another account or a phone is shared? |
| D-03 | Payment authority approved, other open items tracked separately | ROLE-02, PAT-01, TRT-03, BILL-01–03 | How is the first Admin established? Which staff roles manage profiles, and who establishes, verifies and ends clinical duties? How are Patient roles provisioned, staff roles ended and the last Admin protected? What search normalization should staff expect? |
| D-04 | Approved for v0.5.0 | LINK-01–05 | See [in-person checks and independent grants](BUSINESS_RULES.md). Guardian booking requires explicit appointment authority in v0.8. |
| D-05 | Partially resolved | APT-01–04 | See v0.7 and v0.8 for scheduling, booking and reads. Walk-ins, status changes, late arrival and no-show handling remain open. |
| D-06 | Reporting resolved | TRT-05, PLAN-01–02, HIST-01, RPT-01–02 | [Approved reporting rules](REPORT_METRICS.md). Preserve plan ownership below and prior clinical decisions. Reporting does not settle unrelated participation, draft visibility, correction, allergy, history or cardinality questions. |
| D-07 | Catalog and invoices approved (see BUSINESS_RULES.md), payments approved | SVC-02, BILL-01–03 | When is the historical price fixed? How are deposits allocated and which discount rules apply? See [approved catalog permissions](PERMISSIONS.md). Decide duplicate and split billing, standalone lines and the process for incorrect financial entries. |
| D-08 | OPEN | NTF-01–03 | Who configures offsets and receives appointment updates? How should the server handle reminder times already past at booking? Decide guardian eligibility, accounts without devices, shared devices and failed deliveries. |
| D-09 | Resolved | RPT-01–02 | [Approved reporting rules](REPORT_METRICS.md). Prior clinical and planning decisions remain in force. |
| D-10 | OPEN | SEC-03–04 | What search audit detail is required, which actions require auditing, who can review logs and how long are they retained? What backup frequency, retention, acceptable data loss and restore time are required? |

### D-06 plan ownership · approved 2026-12-30

Apply the [owner-only decision](PERMISSIONS.md#treatment-plans--d-06-approved-2026-12-30) to independent plans across visits. Only creation requires an ongoing consultation. Unrelated reporting decisions remain open.
