# PiDental session handoff

v0.15.1 complete on main. See [acceptance](../PROGRESS.md#v0151--adaptive-parallel-android-test-infrastructure) and [benchmark](releases/v0.15.1.md). Full gate ddd2f8b green. Check git log and status at resume. Local only, no push or deployment. Wait for explicit scope.

[Development inventory](INFRASTRUCTURE.md) matched both connections with 15 completed migrations. Last migration 20261231090000_internal_invoices was applied in v0.15.0. Never reapply. No new migration or approval. Recovery not independently verified.

User PiDentalGoogle emulator-5554 and normal debug installation preserved. Development API absent at preflight. Managed PiDental_API35_1 stopped, reusable. No runner-owned services or packages remain. From v0.16 use [adaptive verification](TESTING.md#adaptive-android) via ./scripts/test-all.sh. Preferred target two, measured default one. Retain managed devices between active batches and close on terminal events.
