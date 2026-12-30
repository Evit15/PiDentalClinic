import 'package:timezone/timezone.dart' as tz;

import '../../../core/clinic_format.dart';
import '../../doctor_schedule/domain/schedule.dart' show clock;
import '../../roles/roles.dart';

extension AppointmentRoles on Access {
  bool get staffAppointments =>
      clinic != null &&
      {Role.admin, Role.doctor, Role.receptionist}.contains(role);
}

enum AppointmentStatus {
  pending('PENDING', 'Chờ xác nhận'),
  confirmed('CONFIRMED', 'Đã xác nhận'),
  checkedIn('CHECKED_IN', 'Đã đến phòng khám'),
  inProgress('IN_PROGRESS', 'Đang khám'),
  completed('COMPLETED', 'Đã hoàn thành'),
  cancelled('CANCELLED', 'Đã hủy'),
  rejected('REJECTED', 'Đã từ chối'),
  noShow('NO_SHOW', 'Không đến');

  const AppointmentStatus(this.code, this.label);
  final String code, label;
}

String clinicTime(DateTime instant) {
  final d = tz.TZDateTime.from(instant, tz.getLocation('Asia/Ho_Chi_Minh'));
  return clock(d.hour * 60 + d.minute);
}

class Slot {
  Slot(Json row)
    : start = DateTime.parse(row['start']),
      end = DateTime.parse(row['end']);
  final DateTime start, end;
  String get label =>
      '${formatClinicDate(start)} · ${clinicTime(start)} – ${clinicTime(end)}';
}

class BookingService {
  BookingService(Json row)
    : id = row['id'],
      name = row['name'],
      code = row['serviceCode'],
      version = row['version'],
      duration = row['estimatedDurationMinutes'],
      price = int.parse(row['estimatedPrice']);
  final String id, name, code;
  final int version, duration, price;
  String get estimate => '$duration phút · Ước tính ${formatVnd(price)}';
}

class BookingDoctor {
  BookingDoctor(Json row) : id = row['id'], name = row['name'];
  final String id, name;
}

class Appointment {
  Appointment(Json row)
    : id = row['id'],
      version = row['version'] ?? 1,
      doctorId = row['doctorId'],
      cutoff = row['cutoffMinutes'],
      actual = (row['actual'] as List? ?? [])
          .cast<Json>()
          .map(AppointmentEvent.new)
          .toList(),
      actions = AppointmentAction.values
          .where((k) => (row['allowedActions'] as List? ?? []).contains(k.code))
          .toList(),
      code = row['appointmentCode'],
      clinic = row['clinic']['name'],
      patient = row['patient']['fullName'],
      doctor = row['doctorName'],
      service = row['serviceName'],
      duration = row['durationMinutes'],
      price = int.parse(row['estimatedPrice']),
      slot = Slot(row),
      created = DateTime.parse(row['createdAt']),
      status = AppointmentStatus.values.firstWhere(
        (s) => s.code == row['status'],
      );
  final String id, code, clinic, patient, doctor, service;
  final int duration, price;
  final Slot slot;
  final DateTime created;
  final int version;
  final String? doctorId;
  final int? cutoff;
  final List<AppointmentAction> actions;
  final List<AppointmentEvent> actual;
  final AppointmentStatus status;
}

enum AppointmentAction {
  confirm('CONFIRM', 'Xác nhận lịch hẹn'),
  reject('REJECT', 'Từ chối lịch hẹn'),
  cancel('CANCEL', 'Hủy lịch hẹn'),
  move('RESCHEDULE', 'Đổi lịch hẹn'),
  checkIn('CHECK_IN', 'Check-in'),
  start('START', 'Bắt đầu khám'),
  complete('COMPLETE', 'Hoàn thành buổi khám'),
  absent('MARK_NO_SHOW', 'Đánh dấu không đến');

  const AppointmentAction(this.code, this.label);
  final String code, label;
  String get path =>
      code.replaceFirst('MARK_', '').replaceAll('_', '-').toLowerCase();
  bool get doctor => this == start || this == complete;
  bool get needsReason => this == move || this == reject || this == cancel;
}

String stamp(DateTime d) => '${formatClinicDate(d)} · ${clinicTime(d)}';

class AppointmentEvent {
  AppointmentEvent(Json e)
    : time = DateTime.parse(e['occurredAt']),
      label = switch (e['action']) {
        'APPOINTMENT_CREATED' => 'Đã đặt lịch',
        'APPOINTMENT_RESCHEDULED' => 'Đã đổi lịch',
        'APPOINTMENT_STARTED' => 'Bắt đầu khám',
        'APPOINTMENT_COMPLETED' => 'Đã hoàn thành',
        'APPOINTMENT_CHECKED_IN' => 'Đã đến phòng khám',
        _ =>
          AppointmentStatus.values
              .firstWhere((s) => s.code == e['status'])
              .label,
      },
      change = e['oldStart'] == null
          ? null
          : "${e['oldDoctor'] ?? 'Bác sĩ'} · ${stamp(DateTime.parse(e['oldStart']))} → ${e['newDoctor'] ?? 'Bác sĩ'} · ${stamp(DateTime.parse(e['newStart']))}";
  final String label;
  final DateTime time;
  final String? change;
}
