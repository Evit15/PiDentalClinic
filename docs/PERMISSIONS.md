# Permissions

Apply this matrix on the server for each operation. It maps [requirements](REQUIREMENTS.md) to [database rows](DATABASE.md). An omitted permission is denied. **OPEN** means no permission should be enabled until the clinic decides. Admin has no blanket access to clinical records.

## Access checks

1. Identify the caller from Supabase Auth. Anonymous callers have no access to clinic data.
2. Validate the requested clinic against the target rows. For initial onboarding, allow only the configured clinic and the caller's own request. Never expose patient search during onboarding.
3. Evaluate one complete authorization path for the action. An active staff role is a clinic_roles row with no ended_at. Clinical duties require an additional approved scope check. A patient read requires an active patient_grants row matching clinic, account and patient, including for self. A Patient role alone conveys no record access.
4. Apply the same check through the parent for procedures, lines and other child rows. Return only fields required for the action. Recheck on every request, regardless of the selected UI role.

## Operation matrix

| Operation | Allowed actor and scope | Boundary or OPEN decision |
| --- | --- | --- |
| Sign in, link provider, sign out | Account owner through Auth | Provider conflict handling D-02 |
| Assign staff roles | Authorized Admin in that clinic | First Admin and delegation scope D-03 |
| Create or search patient profiles | Staff within clinic | Exact staff subset D-03. Search excludes clinical details |
| Submit, view or supplement a link request | Authenticated requester for own request | No reviewer-only notes, candidate profiles or other requests |
| Review, request information, approve or reject | Admin or Receptionist in request clinic | Verification required. Reviewer access to matching demographics only. Self-review policy OPEN, block pending decision |
| Revoke a grant | OPEN D-04 | Scope to one grant |
| Read patient treatment records | Patient access path through active self or family grant | No access to staff audit, internal revisions or unrelated profiles. Draft visibility OPEN |
| Book appointment | Patient with verified self access, or Receptionist within clinic | Family booking OPEN D-04. Show available slots without other patient identities |
| Register walk-in | Receptionist within clinic | No clinical write implied |
| View daily schedule | Doctor or Assistant within authorized schedule scope | Exact scope D-03/D-05 |
| Maintain availability, confirm, move, cancel or check in | OPEN D-05 | Booking permission alone does not resolve these actions |
| Read or enter encounter and procedure data | Doctor or Assistant in clinic with verified clinical duties | D-03 defines duty evidence. No self-assignment to obtain access |
| Confirm treatment | Doctor within clinical scope | An Assistant role alone cannot confirm |
| Amend confirmed records or manage plans | OPEN D-06 | Preserve revisions and restrict to patient scope |
| View personal treatment history | Doctor or Assistant in scope, matching own participant row | Filter by service and date. No other staff member's history |
| Create service | Doctor or Admin in clinic | Catalog editing and price-change authority OPEN D-07 |
| Issue invoices, discount, receive or allocate payments | OPEN D-03/D-07 | Report access does not confer billing rights |
| Generate and share daily report | Receptionist or Admin in clinic | Aggregate data only |
| Read audit trail | OPEN D-10 | No client role may alter or erase entries |

## Multi-role examples

- A Doctor in clinic A with a family grant in clinic B can read the linked patient's permitted records in B. The Doctor role in A cannot authorize clinical edits in B.
- Revoking one guardian's grant leaves the second guardian and all unrelated grants intact. An independently authorized clinical action must still pass its own duty check.
- A Receptionist can verify a request using demographic data. The same request does not authorize access to treatment notes.

See [security verification](SECURITY.md) for direct API checks.
