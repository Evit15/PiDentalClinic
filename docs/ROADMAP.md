# Android roadmap

**Planning only.** The requested sequence sets the Android milestones for D-01. No release has started. Work on one explicitly requested version at a time. A completed milestone does not authorize the next one.

## Estimates and order

The 21 milestones contain 68 independently checkable tasks across 26 planned five-hour sessions, approximately 130 development hours. A ten-hour entry preserves the requested version and splits the work into sessions A and B. Each session ends with its listed tests. Use fixtures to test tasks before downstream screens exist. Keep incomplete workflows inaccessible until integrated. Estimates assume decisions and test credentials are available. If work exceeds a session, record remaining checks and split the task further without dropping security or testing.

| Android milestone | Hours | Primary requirements |
| --- | ---: | --- |
| [v0.1 Project Foundation](releases/v0.1.md) | 5 | SCP-01 SCP-02 SEC-05 |
| [v0.2 Authentication](releases/v0.2.md) | 5 | AUTH-01 AUTH-02 AUTH-03 |
| [v0.3 Role Management](releases/v0.3.md) | 5 | ROLE-01 ROLE-02 SEC-01 SEC-03 |
| [v0.4 Patient Management](releases/v0.4.md) | 5 | PAT-01 PAT-02 |
| [v0.5 Patient Linking](releases/v0.5.md) | 10 | LINK-01 LINK-02 LINK-03 LINK-04 LINK-05 SEC-02 |
| [v0.6 Service Management](releases/v0.6.md) | 5 | SVC-01 SVC-02 |
| [v0.7 Doctor Schedule](releases/v0.7.md) | 5 | APT-02 |
| [v0.8 Appointment Booking](releases/v0.8.md) | 5 | APT-01 APT-02 SEC-02 |
| [v0.9 Appointment Management](releases/v0.9.md) | 5 | APT-01 APT-03 TRT-01 |
| [v0.10 Daily Schedule](releases/v0.10.md) | 5 | APT-04 |
| [v0.11 Treatment Records](releases/v0.11.md) | 10 | TRT-01 TRT-02 TRT-03 TRT-04 TRT-05 |
| [v0.12 Treatment Procedures](releases/v0.12.md) | 5 | TRT-04 TRT-05 SVC-02 |
| [v0.13 Treatment Plans](releases/v0.13.md) | 5 | PLAN-01 PLAN-02 |
| [v0.14 Staff History](releases/v0.14.md) | 5 | HIST-01 |
| [v0.15 Billing](releases/v0.15.md) | 5 | BILL-01 BILL-03 SVC-02 |
| [v0.16 Payment History](releases/v0.16.md) | 10 | BILL-02 BILL-03 |
| [v0.17 Daily Report](releases/v0.17.md) | 5 | RPT-01 RPT-02 |
| [v0.18 Share Zalo](releases/v0.18.md) | 5 | RPT-03 |
| [v0.19 Notification](releases/v0.19.md) | 10 | NTF-01 NTF-02 NTF-03 |
| [v0.20 Security and QA](releases/v0.20.md) | 10 | SEC-01 SEC-02 SEC-03 SEC-04 SEC-05 |
| [v1.0 Android Release](releases/v1.0.md) | 5 | SCP-01 SCP-02 SEC-05 |

## Shared release checks

- Match the [requirements](REQUIREMENTS.md) and [business rules](BUSINESS_RULES.md). Resolve applicable OPEN decisions with the clinic before implementing dependent behavior. Keep unapproved permissions denied. The business timezone portion of D-09 is settled.
- Follow the [architecture](ARCHITECTURE.md). Use Flutter feature folders, Riverpod, GoRouter and Supabase. Keep domain logic platform-independent, identifiers English and Android UI Vietnamese. Store structured data only, monetary values in whole VND and instants in UTC. Use Asia/Ho_Chi_Minh for business dates.
- Apply [database](DATABASE.md), [permission](PERMISSIONS.md) and [security](SECURITY.md) rules from the first affected task. Version every database change as a SQL migration. Check clean migration and upgrade where applicable. Test RLS, direct API denial across two synthetic clinics, transactional rollback and sensitive access auditing as relevant. v0.20 verifies protections already built.
- Run Dart formatting, Flutter static analysis and tests. Record results for task scenarios and an Android smoke check. Use synthetic data only. Never commit secrets or expose service-role keys.
- Update [PROGRESS.md](../PROGRESS.md) and [CHANGELOG.md](../CHANGELOG.md) with actual outcomes and remaining issues. No commit, push or deployment without explicit approval.

## Future phases

Web (FUT-01) follows Android and iOS (FUT-02) follows Web, each only on explicit request. Phone OTP (AUTH-04) is deferred without an assigned version. Verify additional provider linking under AUTH-03 when that provider is introduced. Camera and image storage, odontogram, PDF receipts, online payments and Zalo OA (FUT-03 through FUT-07) remain outside this roadmap. v0.18 uses the Android share sheet only.
