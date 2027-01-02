# v0.22.0 sizing notebook

2027-01-02 ICT. Local synthetic evidence, no external load. Run scripts/container_probe.sh for a fresh image and networkless PG18.7. One vCPU, 512 MiB, 18 migrations. Non-root, missing settings rejected. Test application creation through listen took 987 ms from process start, first readiness 412 ms then 20 sequential calls median 2 ms and p95 71 ms. Process peak RSS 186156 KiB, user/system 1.125/0.515 CPU seconds. Excludes platform scheduling, image pull, production ADC, TLS and Neon resume. Process timing includes imports.

Run node --import ./verification/measure.mjs verification/staff.mjs --browser in backend. First Chromium desktop baseline under concurrent local regression, prior to role restriction. Successful server request durations in ms by workspace area. These are mixed reads and writes, not isolated operation timings.

| Area | n | First | Median | p95 |
|---|---:|---:|---:|---:|
| Patients | 32 | 16 | 15 | 39 |
| Schedules | 28 | 31 | 31 | 69 |
| Appointments | 68 | 45 | 36 | 88 |
| Clinical | 44 | 31 | 25 | 56 |
| Billing | 48 | 24 | 16 | 28 |
| Reports | 34 | 22 | 38 | 64 |
| Inbox | 14 | 17 | 13 | 21 |

Node test process including fixture and Vite peaked at 418608 KiB, CPU 6.595 user and 1.011 system seconds. Largest observed pg pool size 2. Excludes browser and database processes. Do not infer sustained throughput. Queue, payments and worker delivery require separate sampling for precise attribution.

Start with request billing, API 1 vCPU/512 MiB, min 0, max 3, concurrency 3 and 30 s timeout. Argon2id uses 64 MiB per hash, so 20 simultaneous requests could exceed memory even with a worker pool and ordinary overhead. Verify login bursts and cold starts before raising concurrency. Five pool connections per process gives 15 steady application connections at three instances. Reserve capacity for revision overlap, startup probes, jobs and operators. Verify actual pool and direct limits before enabling. Web candidate 1 vCPU/256 MiB, 0–2 instances, 40 concurrent streaming requests initially, timeout 35 s. Benchmark at 80 before increasing. Never buffer protected bodies or keep instances warm with synthetic visits.

## Monthly USD sensitivity

Run python3 -B scripts/forecast.py. Planning inputs use request count, effective active seconds, 60% Web proxy participation and 20% additional active time. No overlap savings. Neon CU-hours are assumptions independent of HTTP CPU. Estimate Launch on-demand pricing as a sensitivity even if a free plan is available. Do not change plan.

| Scenario | Requests / seconds each | CU hours / GB | Outbound / images / logs GB | Run | Neon | Other | Total |
|---|---|---|---|---:|---:|---:|---:|
| Low | 10000 / .10 | 10 / .5 | .5 / 1 / .3 | .05 | 1.24 | .58 | 1.87 |
| Expected | 100000 / .15 | 60 / 2 | 5 / 3 / 3 | .78 | 7.06 | 2.67 | 10.51 |
| Elevated | 1000000 / .25 | 200 / 10 | 50 / 10 / 30 | 12.65 | 24.70 | 22.27 | 59.62 |

Gross estimates before tax, credits or shared free allowances. Consulted 2027-01-02 ICT. [Cloud Run](https://cloud.google.com/run/pricing) reference 0.000024/vCPU-second, 0.0000025/GiB-second and 0.40/million requests, confirm Singapore SKU and billing currency at approval. [Neon](https://neon.com/pricing) Launch 0.106/CU-hour, 0.35/GB-month, included transfer up to 500 GB. Excludes history storage and overages. Allow 0.12/GB as a sensitivity for outbound cross-provider and client traffic, validate actual destination tiers. [Artifact Registry](https://cloud.google.com/artifact-registry/pricing) 0.10/GB-month, prune unreferenced builds after rollback window. [Logging](https://cloud.google.com/logging/pricing) 0.50/GiB planning rate before free allowance. [Secret Manager](https://cloud.google.com/secret-manager/pricing) four versions at 0.06 plus 10000 accesses at 0.03. Extra versions during rotation add cost.

Optional Jobs excluded from totals. At 15 minutes, 2880 executions per 30 days with a one-minute minimum can consume 172800 vCPU-seconds plus memory and keep Neon awake. At 0.25 CU continuously, 180 CU-hours alone costs about 19.08. Evaluate batching before approving. [Scheduler](https://cloud.google.com/scheduler/pricing) budget 0.10 per job before shared free quota. FCM transport assumed free, delivery compute separate. Firebase Hosting excluded. [Azure](https://azure.microsoft.com/en-us/pricing/details/devops/azure-devops-services/) free hosted allowance where granted 1800 minutes and one parallel job. Self-hosted agent hardware, secure storage, retention and extra concurrency require separate costing. Use short artifact retention and cap parallelism. No promo credits assumed.

Propose a USD 5 project budget with 50%, 80%, 100% actual and 100% forecast alerts to operator and billing owner. Alerts are delayed and never a cap. Track Neon and Azure separately. Compare SKU export weekly, investigate high transfer and always-active compute, pause optional schedules only with approval.

Pinned image repeat with active emulator load, same 21 probes. Boot 2050 ms, first 507 ms, warm median 2.85 ms and p95 69.78 ms. Peak RSS 219132 KiB, CPU user 1.715 and system 1.138 seconds. Restricted Chromium rerun after grant correction returned p95 91 ms for 68 appointment requests, 80 ms for 44 clinical, 97 ms for 48 billing and 89 ms for 34 reports. Host contention varies. Production Web JS 437.43 kB (135.15 gzip), CSS 5.95 kB (2.05 gzip), HTML 0.47 kB (0.31 gzip).

Final code, no concurrent Android load, same container probe conditions. Boot 686.50 ms, first ready 283.08 ms, warm median 1.26 ms and p95 4.30 ms. User/system CPU 0.847/0.294 s and peak RSS 215752 KiB. Android final batch used 25.08 s for emulator startup, 163.40 s for builds and 559.75 s execution. These are runner measurements, not end-user launch latency.

Supplementary restricted Chromium sample separates operations by an explicit route allowlist. Successful server responses only. Appointment creation n=6 median/p95 17/30 ms, daily queue n=22 18/25 ms, clinical signing n=2 22/22 ms, other clinical n=42 23/33 ms, payment n=4 23/24 ms, remaining billing including invoices n=44 18/29 ms, reports n=34 27/55 ms. The small sign and payment samples cannot establish a service objective. The harness uses the upper middle observation for even samples. A temporary instrumented copy of scripts/notifications/integration.mjs timed six batch() calls with synthetic provider including concurrent runs, 18, 29, 5, 14, 5 and 5 ms. Verification of delivery retries and invalidation passed. A pg client concurrency deprecation warning was observed in the browser fixture. Resolve before a future pg 9 upgrade.
