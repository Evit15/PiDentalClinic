# Architecture

This is a design for [clinic operations](REQUIREMENTS.md). It does not replace an official EMR. Start with one Android app and one Supabase project per environment. The initial deployment serves one clinic. Use the same tenant boundaries in every environment and test with two synthetic clinics.

## Request path

1. Flutter signs in with Google through Supabase Auth. A session identifies a user. A small bootstrap read returns permitted clinic context and roles. A signed-in newcomer can submit a link request to the configured clinic without browsing its patients.
2. GoRouter observes Riverpod session and context state. Show sign-in, loading, linking or authorized feature screens as appropriate. A user with several roles can reach each permitted workflow. Route checks improve navigation only.
3. A screen watches a Riverpod provider keyed by clinic and relevant record or filter. A controller submits a command through that feature's repository. Reads may use RLS-protected queries for nonsensitive data. Sensitive reads and business writes use narrowly scoped PostgreSQL RPCs.
4. PostgreSQL checks current permissions, validates relationships and commits each command with its audit entries. Return only needed fields. On success refresh affected providers, including dependent lists and totals. On conflict refresh availability or the affected record and show a Vietnamese explanation. After an uncertain payment result, reconcile by request ID before retrying.
5. On sign-out or lost session clear protected navigation and provider state. Clear scoped data on a permission or clinic change. Recheck access when reopening sensitive screens. Keep sensitive results in memory only.

## Flutter layout

| Proposed path | Responsibility |
| --- | --- |
| `lib/app/` | Startup, ProviderScope, GoRouter, Vietnamese localization and theme |
| `lib/core/` | Supabase client, shared error mapping, VND and business-time formatting |
| `lib/features/<feature>/presentation/` | Screens, widgets and Riverpod controllers for loading, errors and actions |
| `lib/features/<feature>/data/` | Repository, Supabase queries and RPC result mapping |
| `lib/features/<feature>/domain/` | Plain Dart models and reusable calculations where useful |

Group by workflow. Start with auth and clinic access when commissioned. Add patients, linking, appointments, treatment, plans, services, billing and reports only as releases need them. Staff history belongs with treatment. Keep simple features small. A controller can call a repository directly. Introduce a separate domain service only for shared or complex logic. Keep Android sharing behind a small adapter. No platform APIs in domain rules.

Use English identifiers and Vietnamese UI text. Format integer VND amounts for Vietnamese readers. Convert local appointment input in `Asia/Ho_Chi_Minh` to UTC instants. Use the clinic time zone even on devices set elsewhere. PostgreSQL owns authoritative totals, day boundaries and scheduling constraints.

## Server responsibilities

Use Supabase PostgreSQL as the single source of truth. Keep transactional work inside one database call. Reserve Edge Functions for external integrations such as later FCM dispatch. No standalone backend, Redis, image store or additional queue service. Prefer free-tier resources where recovery requirements permit. Use versioned SQL migrations when implementation starts.

For later notifications, keep due reminders in PostgreSQL. A scheduled server job invokes an Edge Function to dispatch current reminders. See [notification rules](BUSINESS_RULES.md). Defer OTP, Web, iOS and other future improvements per [requirements](REQUIREMENTS.md). No tenant picker or cross-clinic reporting is needed initially.

## Design map and verification

- [Database](DATABASE.md) defines relationships, constraints and transaction boundaries.
- [Permissions](PERMISSIONS.md) defines the actor and row scope for each operation.
- [Business rules](BUSINESS_RULES.md) defines transitions, calculations and OPEN decisions.
- [Security](SECURITY.md) covers enforcement, audit and recovery.

For each approved release, test plain Dart rules, Riverpod state and Vietnamese screen flows. Exercise RPCs and policies against synthetic data, including concurrent sessions. Run formatting, static analysis and tests and update the changelog and progress after implementation. D-01 sets the [Android sequence](ROADMAP.md). Work on one approved milestone at a time in roughly five-hour sessions.

## Choosing a data path

Use a direct RLS query for simple authorized reads, a narrow RPC for audited reads or atomic business changes, and an Edge Function for external calls. Use a privileged private helper only when ordinary caller privileges cannot perform a required step. Avoid an extra service layer for simple queries. For uncertain financial responses, reconcile the original command ID before retrying.
