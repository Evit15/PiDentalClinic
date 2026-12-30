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
  checkedIn('CHECKED_IN', 'Đã đến'),
  inProgress('IN_PROGRESS', 'Đang khám'),
  completed('COMPLETED', 'Đã hoàn tất'),
  cancelled('CANCELLED', 'Đã hủy'),
  noShow('NO_SHOW', 'Vắng mặt');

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
  final AppointmentStatus status;
}
