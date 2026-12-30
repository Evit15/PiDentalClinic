# PiDental session handoff

**Current milestone** — v0.11.0 completed on main in `ac5a9a5`. The usage-aware checkpointing follow-up belongs to the same milestone. No v0.12.0 work is authorized.

**Next action** — Follow [session startup](../AGENTS.md#session-start-and-usage-checkpoints) and check `git status -sb` and `git log -2 --oneline`. If the checkpointing follow-up is present, no release task remains. Otherwise review the checker, tests and documentation against [the evidence](../PROGRESS.md#usage-aware-checkpointing--v0110), finish any pending verification and commit only those changes. Never amend the clinical commit or push.

**Verified state** — The full application gate and Android checks passed. [Checkpoint 12](../PROGRESS.md#checkpoint-12--local-release) and preceding entries hold the evidence. Migration `20261230110000_clinical_records` was separately approved, applied and verified at checkpoints 6–7. Both connections reconfirmed its checksum and 11 applied migrations. Do not reapply. See [infrastructure](INFRASTRUCTURE.md) before future work.

**Runtime** — Last observed emulator-5554 online, development app PID 15020 and backend PID 65228 on port 8080. Recheck before reuse. The disposable stack was removed. No outstanding release blockers. Current Neon recovery availability has not been independently verified. No recovery-dependent action is pending.
