# Security and recovery

Protect clinic records at the database boundary. Treat every client input, including clinic, role and patient identifiers, as untrusted. [Permissions](PERMISSIONS.md) defines intended access. [Database](DATABASE.md) defines storage and transactions.

## Identity and secrets

Use Supabase Auth for Google sign-in and session management. Keep session credentials in platform-protected storage. Clear session and sensitive state on logout. Do not rely on logout alone for immediate removal of a role or grant. Check current database rows even with a still-valid token. Never derive authorization from editable user metadata, a matching phone or navigation state.

The Android build receives only the project URL and publishable client key. Never include service-role keys, database credentials or provider secrets in app assets, build output, source control or logs. Keep any later integration secrets server-side. Use synthetic data in development, testing, screenshots and examples.

## Database enforcement

1. Enable [PostgreSQL RLS in Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security) on every application table. Start with no access. Grant only needed schema, table, column and function privileges. Deny anonymous clinic access. Keep sensitive tables outside exposed schemas.
2. Permit narrow direct reads such as own active roles and authorized catalog entries. For roles, restrict reads by caller ID without querying the same policy recursively. For dependent rows, require the same clinic and a permitted parent. Apply predicates to existing rows and proposed new values. Never combine a permissive clinic-only policy with a separate role-only policy that could pass independently.
3. Deny direct client writes to business tables and direct reads of sensitive data, including through views. Expose narrowly scoped security-invoker RPCs. When extra privileges are needed, delegate to a private, unexposed security-definer function owned by a dedicated non-login role without table ownership or RLS bypass. Give it only required privileges and matching policies. Set an empty search path, qualify object names and restrict execution, including revoking default public execution. Recheck the caller inside each privileged operation. See [Supabase function privileges](https://supabase.com/docs/guides/database/functions).
4. Use the authenticated user ID for authorization and audit, never the function owner's identity. Each operation validates the clinic, action and target together. For example, a clinical read requires current clinical duties or an active grant permitting that read for the exact patient. A patient grant cannot satisfy the clinical write predicate. Reject cross-clinic references even when the caller works at both clinics.
5. Return only necessary fields. Use generic unavailable responses for inaccessible profiles. Do not expose candidate matches through linking, raw database errors or occupied appointment details. Recheck permissions on refresh and discard stale protected state on denial.

## Audit and privacy

Record successful sensitive reads inside the RPC that selects the data. A write trigger alone cannot capture reads. For searches, record the clinic, actor, time and action without search text. Decide under D-10 whether individual result IDs are required. Keep individual targets for sensitive record reads and changes. Record writes, role changes, link decisions, revocations and report generation in the transaction that performs the action. Fail closed if a required audit write fails. A rolled-back transaction cannot preserve its own denial event. If denial logging is required under D-10, use separate restricted server logs.

Keep actor, clinic, action, target and server UTC time in append-only audit events. Keep actual clinical revisions and verification messages in their separately protected histories. Exclude tokens, OTPs, identity numbers, free text and medical content from operational logs and analytics. Limit audit readers and retention per D-10. Do not infer that a report was sent merely because the share sheet opened. Share only the [approved aggregate fields](BUSINESS_RULES.md).

## Backup and recovery plan

Assess backup feasibility in v0.1, agree recovery targets before billing, rehearse restoration in v0.20 and resolve D-10 before live use and verify [backup coverage for the selected Supabase plan](https://supabase.com/docs/guides/platform/backups). Choose a managed backup or scheduled encrypted export meeting those targets. Do not assume a free plan includes the required retention. Document who can restore, where separate encrypted copies and recovery keys reside, and how failed backups are detected.

1. Inventory application data, Auth identities and references, roles, RLS policies, functions, extensions, migrations and external Auth configuration. Verify coverage explicitly. Securely maintain separate recovery instructions for anything omitted by the backup method.
2. Rehearse with a synthetic backup in an isolated environment. Disable outbound notifications. Restore compatible configuration and schema, identities and dependent data according to the chosen restore method. Apply only missing migrations.
3. Compare row counts, FK integrity, historical revisions, invoice and allocation totals, active and revoked grants. Test login, clinic isolation and denied direct reads. Record actual recovery time and backup age against agreed targets.
4. For a live incident, restrict writes, preserve the failed state and restore into a restricted recovery environment. Reconcile permission revocations, bookings and receipts since the recovery point before reopening access. Never copy production patient data into development or test environments.

## Verification before release

| Synthetic test | Expected outcome |
| --- | --- |
| Anonymous, cross-clinic and forged child references through direct API and RPC | No protected result or mutation |
| Same phone, two patients and two guardians, one grant revoked while signed in | Only independently authorized reads succeed |
| Assistant attempts confirmation or user assigns own staff role | Denied, no partial changes |
| Inject failure between approval and grant creation | Neither approval nor grant persists |
| Concurrent overlapping bookings or competing allocations | No double booking or excess allocation |
| Sensitive read followed by edit | Separate access and modification events, prior clinical revision preserved |
| Report preview and client artifact review | No patient details in shared text and no privileged secrets in the build |

## Access changes and verification

Check current role, independent duty scope and action-specific grants on the server even if a token remains valid. Ending a staff role must immediately deny subsequent role-dependent requests without destroying unrelated patient access. Test the last-Admin policy under concurrent changes. Reject review of the caller’s own link request. Test a participant without a current duty and a family reader attempting a booking.

Clear protected state and detach account-specific notification destinations on sign-out or account change. Revalidate destination ownership before dispatch. Under D-02 decide when sensitive operations need an active session check beyond token expiry. See [Supabase session behavior](https://supabase.com/docs/guides/auth/sessions).
