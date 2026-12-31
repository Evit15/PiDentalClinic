# Daily report metric dictionary

Owner decisions D-06 and D-09 resolved 2026-12-31. Supplement existing reporting and [permission rules](PERMISSIONS.md). Apply [view permissions](PERMISSIONS.md#reporting-access) to audited aggregate reads in the active clinic. Use consecutive Asia/Ho_Chi_Minh midnights, inclusive start and exclusive end. Use whole VND.

| Measure | Source and attribution |
|---|---|
| Operational appointments today and tomorrow | Scheduled start, PENDING, CONFIRMED, CHECKED_IN, IN_PROGRESS and COMPLETED only. Full breakdown includes CANCELLED, REJECTED and NO_SHOW separately (R17). |
| Walk-ins | Count arrivals separately by arrival time and status. |
| Completed treatment visits | Signed encounter linked to an appointment completion transition or walk-in completedAt. Keep sources separate. Signing alone never establishes visit completion. |
| Signed encounters | One per signedAt, separate appointment and walk-in. Addenda never increment visits or encounters. |
| Completed procedures | Each completed procedure by completedAt, independent of visit count. |
| Billed completed work | Sum gross issued line snapshots linked to completed work by completion date. Exclude invoices cancelled or voided before cutoff. Count replacements once. Before line and invoice discounts, no invented discount allocation. Neither cash nor statutory revenue. |
| Unbilled completed work | Count separately without a catalog estimate. |
| Invoice flows (R04–R06) | Issued totals by issuedAt, cancellations separately by cancelledAt. Preserve both events. |
| External movements | Ledger postedAt. Separate invoice receipts, deposits, refunds and corrections. Deposit allocations and their reversals are internal. |
| Current balances | All issued clinic debt after settlements and available deposits separately at explicit calculation time, never a historical closing balance. |

## Field contract

The identifiers below are stable response paths. Labels match the Vietnamese dashboard. Each row inherits the following rules unless explicitly overridden.

- P denotes the selected inclusive calendar dates, limited to 366 days from 2000–2099. Today and current month default for operations and finance respectively. The next-day block follows the last selected day. Calendar presets use the database transaction clock. Periods can include future dates. Empty sets yield zero or no rows.
- O means clinic operations for Admin and Receptionist. S means self only for Doctor, scoped by server membership ID on Appointment, WalkInArrival or Encounter. F, D and V mean Admin-only finance, doctors and services. All rows exclude other clinics. Counts are nonmonetary, one per eligible source primary key unless otherwise stated. No histories are inferred from missing records.
- Status counts use current lifecycle state, not reconstructed previous states. No reschedule history, addenda, draft encounters or inferred consultations. A visit is a signed Encounter with one completed source. Its clock is the first APPOINTMENT_COMPLETED AppointmentEvent.occurredAt or COMPLETED WalkInArrival.completedAt. Count once per Encounter. The source links are unique. A later signing can change a previous period.
- Money is integer VND returned as decimal strings. Sum each eligible record once, without joining independent child sets. Financial rows are P except explicitly current rows. Activity volume cannot establish quality, compensation, profit or taxable revenue.

### Operations and personal activity

| Identifier | Vietnamese label | Scope | Source, eligibility, calculation and limits |
|---|---|---|---|
| appointments.operational | Lịch vận hành | O S | Appointment.start in P. Five included statuses above, no rejected, cancelled or missed bookings. |
| tomorrow.operational | Lịch vận hành · ngày kế tiếp | O S | Same rule for the following local day only. |
| appointments.statuses.*, tomorrow.statuses.* | Lịch hẹn trong kỳ, Lịch hẹn ngày kế tiếp | O S | Same start windows, each Appointment in exactly one bucket including exceptions. |
| arrivals.* | Đến trực tiếp | O S | WalkInArrival.arrivedAt in P, one per status, including voids. No scheduled appointments. Unassigned arrivals have no personal attribution. |
| signedAppointments | Hồ sơ đã ký · đặt lịch | O S | SIGNED Encounter.signedAt in P with appointmentId. No completion prerequisite. |
| signedWalkIns | Hồ sơ đã ký · trực tiếp | O S | Same signing rule with arrivalId. |
| completedAppointments | Lượt khám xong · đặt lịch | O S | Eligible visits in P with appointment source. |
| completedWalkIns | Lượt khám xong · trực tiếp | O S | Eligible visits in P with arrival source. |
| newPatients | Bệnh nhân mới | O | Patient.createdAt in P, one clinic record including subsequently archived records. No visit prerequisite. |
| uniquePatients | Bệnh nhân đã khám | O | Distinct Encounter.patientId across eligible visits in P. Cannot merge duplicate patient registrations. |
| returningPatients | Bệnh nhân quay lại | O | Distinct patients with a visit in P and strictly earlier eligible visit, including earlier in P. Equal timestamps alone do not prove order. New and returning can overlap. |
| procedures | Thủ thuật hoàn tất | S F | DentalProcedure.status COMPLETED and completedAt in P, one per procedure, independent of billing and signing. S uses Encounter.doctorId. |
| doctors.items.visits | Lượt khám xong | D | Eligible visits in P grouped by Encounter.doctorId. |
| doctors.items.procedures | Thủ thuật hoàn tất | D | Same procedure rule by Encounter.doctorId, combined with visits after independent counting. Current User.displayName may be missing or shared. |
| services.items.procedures | Thủ thuật hoàn tất | V | Same procedure rule by DentalProcedure.serviceCode and serviceName snapshots. Changes split groups. No current catalog substitution. |

Both grouped lists omit inactive groups with zero activity and show 25 groups per page. Page requests can see later commits.

| Status suffix | Label | Source |
|---|---|---|
| PENDING | Chờ duyệt | Appointment |
| CONFIRMED | Đã xác nhận | Appointment |
| CHECKED_IN | Đã đến | Appointment |
| IN_PROGRESS | Đang khám | Both sources separately |
| COMPLETED | Hoàn tất | Both sources separately |
| CANCELLED | Đã hủy | Appointment |
| REJECTED | Từ chối | Appointment |
| NO_SHOW | Vắng mặt | Appointment |
| WAITING | Đang chờ | WalkInArrival |
| ASSIGNED | Đã phân công | WalkInArrival |
| VOIDED | Đã hủy lượt | WalkInArrival |

### Finance · F only

All ledger kinds below sum positive FinancialEntry.amount by exact kind and postedAt in P. Ignore all other kinds in each individual bucket. Corrections are internal reversals of erroneous entries, never evidence of cash handed back. These are recorded transactions, without external bank reconciliation.

| Identifier | Vietnamese label | Source, eligibility, calculation and limitations |
|---|---|---|
| gross | Giá trị gộp đã lập hóa đơn | Completed procedures in P. Sum linked InvoiceItem.gross before all discounts where Invoice.issuedAt precedes exclusive end and cancelledAt is absent or at/after end. Exclude manual lines, drafts, superseded cancelled lines and later issuance. Historical values can differ from current billing. |
| unbilled | Chưa xuất hóa đơn | Count completed procedures in P with no qualifying line. Zero-priced lines still count as billed. No estimate. |
| invoiceCount, issued | Số phát hành, Giá trị phát hành | Count and sum Invoice.total after discounts by issuedAt in P including subsequently cancelled issues. Never drafts. |
| cancellationCount, cancelled | Số hủy, Giá trị hủy | Count and sum Invoice.total where CANCELLED with prior issuance and cancelledAt in P. Never cancelled drafts. |
| netInvoiced | Giá trị hóa đơn ròng | issued less cancelled. Can be negative across periods. |
| PAYMENT | Thu thanh toán | Invoice payment inflow regardless of service date. |
| DEPOSIT | Thu đặt cọc | Advance inflow including unused deposits. |
| receipts | Tổng tiền nhận | PAYMENT plus DEPOSIT. |
| PAYMENT_REFUND | Hoàn thanh toán | External payment refunds. |
| DEPOSIT_REFUND | Hoàn đặt cọc | External deposit refunds. |
| refunds | Tổng hoàn thực tế | Both refund kinds. |
| PAYMENT_REVERSAL | Đảo thanh toán | Payment corrections. |
| DEPOSIT_REVERSAL | Đảo đặt cọc | Deposit corrections. |
| corrections | Tổng điều chỉnh thu | Both receipt reversal kinds. |
| netReceipts | Thu ròng sau điều chỉnh | receipts less refunds and corrections. No allocations. |
| ALLOCATION | Phân bổ cọc | Internal deposit application. |
| ALLOCATION_REVERSAL | Đảo phân bổ | Internal restoration of applied credit. |
| outstanding | Còn phải thu | Current only. Sum Invoice.total less payment_settled(id) for each ISSUED invoice across the clinic. No unused deposit offset. |
| available | Cọc khả dụng | Current only. Sum payment_remaining(id) for every clinic DEPOSIT after applications, reversals and refunds. |
| calculatedAt | Tính lúc | Current PostgreSQL transaction_timestamp for both balances, displayed in ICT. No approved historical reconstruction. |

### Management, details and trends

All views share the same P window, except current balances. O, S, D, V and F below have the access limits defined above. Management is Admin only. It reuses operations and finance identifiers under the corresponding names plus up to three alphabetically ordered doctor groups and three service groups by code. These preview sizes are display limits, never denominators. No amount is computed from the preview. Outstanding pages are Admin only.

| Identifier | Vietnamese label | Scope, source, timestamp, eligibility, aggregation and limitation |
|---|---|---|
| appointments.scheduled, tomorrow.scheduled | Tổng lịch hẹn | O S · Appointment.start, all current statuses including exceptions, one per booking in P or next day respectively. |
| arrivalCount | Tổng lượt đến | O S · One WalkInArrival per arrivedAt in P, including voids. |
| completedEvents, cancelledEvents | Lịch hoàn tất, Lịch đã hủy | O S · AppointmentEvent.occurredAt in P for APPOINTMENT_COMPLETED or APPOINTMENT_CANCELLED. Count each transition once. Distinct from start-date status cohorts and encounter eligibility. |
| doctors.items.assigned | Lịch được phân công | D · All Appointment.start in P by current doctorId, including terminal states. Historical reassignment is not reconstructed. |
| doctors.items.served | Bệnh nhân đã phục vụ | D · Distinct Encounter.patientId per responsible doctor with eligible visit in P. A patient may appear under multiple doctors. Never sum these counts for clinic totals. |
| doctors.activity | Hoạt động khám | D · Individual filter reuses S activity definitions for the selected membership. No patient-level records. |
| services.items.quantity | Số lượng đã lập hóa đơn | V · Sum InvoiceItem.quantity by invoice issuedAt in P for allocations live before end. Includes manual charges. |
| services.items.manual, services.items.manualGross | Số lượng nhập thủ công, Giá trị gộp thủ công | V · Same eligible items restricted to MANUAL_SERVICE. Sum quantity and gross VND. These are subsets of billed lines and have no completed-work attribution. |
| services.items.lineGross, services.items.lineNet | Dòng gộp theo ngày phát hành, Sau giảm giá dòng | V · Sum eligible lines' gross and net VND by issuedAt. No allocation of invoice-level discounts. No cancellation events subtracted separately here. |
| services.items.gross, services.items.unbilled | Công việc gộp theo ngày hoàn tất, Chưa xuất hóa đơn | V · Same cutoff and exclusion rules as F gross/unbilled, grouped by procedure snapshot, independent of line issuance period. |
| correctionEffect | Điều chỉnh giao dịch | F · Negative of corrections, same postedAt. Add signed effect exactly once to receipts less refunds. |
| methods[].amount | Theo phương thức | F · Sum posted amount per exact method and kind, PAYMENT, DEPOSIT and their refunds. CASH, CARD, BANK_TRANSFER, OTHER map to Tiền mặt, Thẻ, Chuyển khoản, Khác. Exclude internal and methodless adjustments. |
| debtPatients, debtInvoices | Bệnh nhân còn nợ, Hóa đơn còn nợ | F current · Distinct patient IDs and invoice rows in outstanding with strictly positive balance. No aging or credit offset. |
| outstanding.items.amount, outstanding.items.invoiceCount | Còn phải thu, Hóa đơn còn nợ | F current · Group positive issued balances by unique clinic patient code. Show code, VND total and count only. Order by code, 25 rows. |
| trends.scheduled | Lịch hẹn | O S D · Same cohort as appointments.scheduled by scheduled start. |
| trends.registrations | Đăng ký mới | O · Same clinic registrations as newPatients by createdAt. |
| trends.visits | Lượt khám xong | O S D · Eligible visit count by source completion instant, once per signed encounter. |
| trends.procedures | Thủ thuật | S D V · Completed procedure count by completedAt. Selected doctor uses recorded author and selected service uses serviceId. |

Trend rows carry bucket, metric suffix and integer count. Bucket dates are local day or Monday of the local week. Filter P before bucketing, so edge weeks may be partial. Zero buckets are omitted. Historical service grouping uses stable serviceId plus stored code and name, including inactive services. Changed names can form separate rows for one ID. Billing and work names come from their respective snapshots. Staff attribution uses assigned Appointment.doctorId, responsible Encounter.doctorId and DentalProcedure.authorId mapped through clinic membership. The schema binds procedure author to the encounter author. A different unrecorded performer cannot be inferred. No volume measure is a quality indicator.
