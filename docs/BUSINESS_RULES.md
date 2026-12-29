# Business rules

These rules interpret [the requirements](REQUIREMENTS.md) for the [database design](DATABASE.md). Apply the [permission matrix](PERMISSIONS.md) before every action. Proposed defaults below are design choices pending the listed decisions.

## Identity and linking · AUTH, ROLE, PAT, LINK

Provider linking adds a verified sign-in method to an existing account. Never merge accounts or attach a patient by matching a phone number, name or birth date. If an identity belongs to another account, stop without transferring permissions. Staff can register two patients sharing a phone without creating either login. Use the clinic's patient code to distinguish them.

| Current state | Action | Result |
| --- | --- | --- |
| New | Submit self or family details | Pending request and submission event, no grant |
| Pending | Reviewer asks for information | Needs information, question retained |
| Needs information | Requester responds | Pending again, response retained |
| Pending | Reviewer verifies identity and consent or legal guardianship and approves | Approved, one grant for the selected patient and requester |
| Pending | Reviewer rejects | Rejected, no grant |
| Active grant | Authorized revocation | Grant ends, prior approval remains in history |

Require name, phone, birth date and relationship. Identity number is optional. Notes policy is OPEN. Do not approve incomplete requests. A second review of the same terminal request cannot create a grant. Reapproval after revocation should use a fresh request to preserve the chain of decisions.

## Scheduling · APT

- A booking covers the start instant up to but excluding the end. A 09:00–09:30 booking permits 09:30–10:00 and blocks 09:15–09:45 for that doctor. Check the whole duration against working time and any day off. Availability shown by the UI is provisional until commit.
- Proposed sequence is booked → confirmed → checked in. Rescheduling updates the same appointment. Cancellation releases the slot and preserves the row. Allowed shortcuts, changes after check-in and conflict handling for new days off are OPEN D-05.
- A walk-in can proceed directly to an encounter. If a doctor slot is reserved, use the same availability checks. Neither check-in nor the passage of time establishes treatment.

## Clinical work · TRT, PLAN, HIST

Record actual work in an encounter for one patient. Capture diagnosis, notes, history and allergies with that encounter. Record each procedure separately. A save appends a revision with the actor and timestamp. Reject stale versions so one edit cannot silently replace another. Only an authorized Doctor can confirm. Proposed reporting rule counts a confirmed encounter once. Keep amendments to confirmed records disabled pending D-06.

A plan groups work over time. A planned date alone does not reserve a slot. A plan item can move from planned to completed or cancelled independently. Link performed work only to the matching plan, patient and service. One completed item does not close the entire plan. For personal history, select encounters by participant, then filter by local date and existence of a matching procedure. Return each encounter once.

## Catalog and money · SVC, BILL

Use integer VND throughout. Validate amounts and calculate totals on the server. Proposed D-07 default is to copy the catalog price when recording a procedure and carry that price into its invoice line. For a standalone line, snapshot the price at issue. Never reprice old work or issued lines on catalog edit.

| Measure | Calculation |
| --- | --- |
| Invoice total | Sum of quantity × snapshot unit price less the invoice discount |
| Receipts | Sum of payment amounts by receipt time, including deposits |
| Unapplied payment | Payment amount less all its allocations |
| Invoice outstanding | Issued total less allocations to this invoice |

Reject negative totals and allocations exceeding either remaining amount. Record cash or bank transfer once. Repeating the same request ID and payload returns the existing receipt. Reject reuse with different data. Applying a deposit moves credit against an invoice without generating a receipt. Keep payment history intact.

**Example.** Two items of 100,000 and 200,000 VND less 30,000 VND give a 270,000 VND invoice. A 50,000 VND deposit received yesterday and 100,000 VND received today, both applied, leave 120,000 VND due. Today's receipts are 100,000 VND even if both allocations were made today.

## Daily reports · RPT

Use `Asia/Ho_Chi_Minh` for business dates. Store timestamps in UTC. Convert consecutive local midnights into a half-open UTC interval. For example, 1 January 2026 runs from 31 December 2025 at 17:00 UTC through, but excluding, 1 January at 17:00 UTC. Tomorrow is the next local calendar day.

Count appointments by start time for each day. Count completed encounters separately from services performed. Aggregate procedure values from historical prices and receipts from payment rows. Compute balances from invoices and allocations up to the reporting cutoff. Avoid joining raw lines, procedures and payments together because that multiplies totals. A single encounter with two procedures and two payments still counts as one encounter and two procedures.

Compose the Vietnamese share text from aggregate fields only. Preview it before opening the Android share sheet for user selection of Zalo. Exclude patient identifiers, individual amounts, notes and contact details. No Zalo OA connection is required.

## Later reminders · NTF

Schedule on the server. Default offsets are 15 minutes before for the Doctor and 24 hours and 3 hours before for the Patient. Use configured offsets when available. On a move, retire old reminders and create replacements atomically. On cancellation retire all pending reminders. Before dispatch recheck the appointment version, recipient eligibility and due time. Notify affected users of changes and requesters of approval or rejection. Keep lock-screen text generic.

## Decision register

The [original decisions](REQUIREMENTS.md#decisions-requiring-clarification) remain authoritative. The time zone portion of D-09 is resolved by this design request. The following questions remain **OPEN**.

| ID | Decision needed before affected implementation |
| --- | --- |
| D-01 | Release order and scope |
| D-02 | Session lifetime, OTP provider, shared phones and conflicting identities |
| D-03 | First Admin, role assignment scope, profile and billing roles, clinical duty evidence and Patient role provisioning |
| D-04 | Notes requirement, verification evidence, self-review, revocation authority and guardian booking |
| D-05 | Schedule ownership, duration, transition permissions, walk-ins and conflicting days off |
| D-06 | Participation, draft visibility, amendments, plan ownership, completion criteria and reporting timestamp. Confirm the proposed clinical cardinalities in DATABASE.md |
| D-07 | Price lock point, catalog edits, discount rules, deposit allocation and split billing |
| D-08 | Reminder configuration, recipients and offsets already past when booked |
| D-09 | Counted appointment statuses, gross or discounted service value and balance population at cutoff |
| D-10 | Auditable actions, log readers, retention, backup frequency, acceptable loss and recovery time |
