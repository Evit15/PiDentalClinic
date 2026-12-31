# PiDental session handoff

v0.17.1 technical acceptance passed. [Progress](../PROGRESS.md), [inventory](INFRASTRUCTURE.md), [technical evidence](releases/v0.17.1-execution-report.md) and [canonical report](../.release-tracking/v0.17.1-final.md). Original start 2026-12-31 06:15:17.512919 UTC. Historical a15da08 and 19eae5b retained. No repeated tests or benchmark needed.

Android 8/8 in 725.498 seconds on existing 5554 and 5556, no fallback. Test stack removed, development API absent at preflight. Both Neon targets matched, recovery not independently verified. No persistent migration authorized or applied.

Every release must preserve the complete substantive console summary in committed .release-tracking/vX.Y.Z-final.md under the [A–Q contract](RELEASE_REPORTING.md). Check Git and journal first. If interrupted between stages, finish only missing cleanup, generation, validation and the canonical-only commit per [release execution](TESTING.md#release-execution). Once both commits exist, wait for explicit scope. No push, deployment or automatic v0.18.
