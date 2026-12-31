# Canonical release summary

Every PiDental release must preserve its complete substantive final console completion summary in the committed canonical file .release-tracking/vX.Y.Z-final.md. Write for the owner in Vietnamese. Use the same content, tables, explanations and level of detail for chat. Only the final report commit hash, duration, observed elapsed time and final status may be appended after committing. Never amend or generate recursive commits.

Use the existing journal and release_report interval ledger. Keep docs/releases/vX.Y.Z-execution-report.md as the detailed Stage A snapshot. Supply reviewed narrative in docs/releases/vX.Y.Z-owner.md before Stage A, using one heading per letter below. Run python3 -B scripts/release_tracker.py report after complete, inspect the canonical output and run python3 -B scripts/owner_report.py --check vX.Y.Z before Stage B. Preserve raw evidence locally. Never include credentials, patient data, service logs, personal identifiers, host details or command arguments. Use only verified facts. Report N/A for inapplicable items and unavailable for missing observations. No historical tests for documentation. Validate content with lightweight report checks and review narrative against evidence.

| Section | Required content |
| --- | --- |
| A | Version, title, status, objective, previous release, original start, implementation completion, generation time, sessions, acceptance |
| B | Features, affected modules, engineering, architecture, infrastructure, policy, documentation, exclusions |
| C | Calendar, active, inspection, decisions, implementation by layer, investigation, fixes, verification by layer, benchmark, build, writing, Git, cleanup, waits, usage gaps, approval and unknown time. Separate nested views from exclusive totals |
| D | Numbered chronological ledger with session, ICT start/end, duration, activity, description, result, evidence and original attempts, including usage checkpoints, interruptions and resumes |
| E | Session start/end, active, waiting, work, pending scope, stop cause, resume status, usage context, five-hour and weekly limits |
| F–H | Backend, Flutter and database attempts, scope, times, counts, failures, fixes, retests, replay, upgrades, integrity, concurrency, isolation and persistent authorization |
| I | Every Android attempt, requested/effective devices, IDs, provisioning, startup, readiness, builds, reuse, installation, fixtures, auth, workflow/device runtimes, union, actual overlap and ratios, wall, inactivity, dependency/resource waits, fallback, counts, failures and retries |
| J | Workflow assignment, attempt, cost, dependencies, parallel eligibility, real overlap, exclusive writes, imbalance, longest workflow and measured critical path if available |
| K | Historical and current wall, runtime, overlap, utilization, inactivity, imbalance, longest workflow, builds, install, fixtures, retries and verification total. Show deltas, comparable boundaries, targets and limits |
| L | Every issue, detection, root cause, fix, verification, time, status |
| M | Requirement, status, evidence and limitation matrix. PASS, FAIL, NOT RUN, NOT APPLICABLE, BLOCKED or INCOMPLETE. Never pass an unverified gate |
| N | Authentication, RBAC, tenants, clinical privacy, financial integrity, fixtures, clocks, sensitive data and production behavior |
| O | Previous, documentation and implementation commits, time, branch, tree, tracking, migration, push, deployment and cleanup |
| P | Limitations, missing evidence and recommendations for performance, engineering time, verification and tokens. No implicit new scope |
| Q | Vietnamese decision, measured development and verification time, performance, Git status, limitations and suggested next release |

Use actual scenario intervals on distinct devices. Inactivity is time without a scenario, never inferred CPU idle time. Retain all unsuccessful and incomplete attempts. Historical reconstruction must be labelled and preserve original timestamps, definitions, evidence and analysis. Cross-check the console against the canonical file before sending. Stop finalization on missing mandatory evidence.

## Permanent impact evidence

Apply [DEC-11](TESTING.md#permanent-impact-based-testing) at selection and Stage A. Include the baseline revision, final classifications, dependency analysis, escalation, selected suites and measured attempts in the technical and owner reports. For every omitted suite distinguish VALID PRIOR EVIDENCE — REUSED with run ID and unchanged inputs from NOT REQUIRED — NO IMPACT with rationale. Preserve failures, unmeasured intervals and deferred manual gates. Record browser engine, viewport, workflow and requested, effective and observed concurrency separately. Never sum nested or simultaneous spans.
