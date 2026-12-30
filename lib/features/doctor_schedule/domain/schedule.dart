import 'package:timezone/timezone.dart' as tz;

import '../../roles/roles.dart';

extension ScheduleAccess on Access {
  bool get schedule =>
      clinic != null &&
      const {
        Role.admin,
        Role.doctor,
        Role.assistant,
        Role.receptionist,
      }.contains(role);
}

const kinds = {
  'FULL_DAY_OFF': 'Nghỉ cả ngày',
  'BLOCK_INTERVALS': 'Nghỉ một phần trong ngày',
  'REPLACE_DAY_SCHEDULE': 'Thay đổi giờ làm việc',
};
const weekdays = [
  'Thứ hai',
  'Thứ ba',
  'Thứ tư',
  'Thứ năm',
  'Thứ sáu',
  'Thứ bảy',
  'Chủ nhật',
];
String two(int n) => n.toString().padLeft(2, '0');
String clock(int minutes) => '${two(minutes ~/ 60)}:${two(minutes % 60)}';
String keyDate(DateTime d) => '${d.year}-${two(d.month)}-${two(d.day)}';
DateTime clinicDay(DateTime instant) {
  final local = tz.TZDateTime.from(instant, tz.getLocation('Asia/Ho_Chi_Minh'));
  return DateTime.utc(local.year, local.month, local.day);
}

class Doctor {
  Doctor(Json r) : id = r['id'], name = r['name'], own = r['own'];
  final String id, name;
  final bool own;
}

class Shift {
  const Shift(this.start, this.end);
  final int start, end;
  Shift.parse(Json r) : this(r['startMinute'], r['endMinute']);
  Json json([int? day]) => {
    'startMinute': start,
    'endMinute': end,
    'weekday': ?day,
  };
  @override
  String toString() => '${clock(start)} – ${clock(end)}';
}

bool valid(List<Shift> rows) {
  var end = 0;
  for (final r in [...rows]..sort((a, b) => a.start.compareTo(b.start))) {
    if (r.start < end || r.end <= r.start || r.end > 1440) return false;
    end = r.end;
  }
  return true;
}

List<Shift> shifts(List rows) => rows.cast<Json>().map(Shift.parse).toList();

class ScheduleDay {
  ScheduleDay(Json r)
    : date = DateTime.parse("${r['date']}T00:00:00Z"),
      kind = r['kind'],
      changes = shifts(r['intervals']),
      working = shifts(r['working']);
  final DateTime date;
  final String? kind;
  final List<Shift> changes, working;
}

class Slot {
  Slot(Json r, String zone)
    : start = tz.TZDateTime.from(
        DateTime.parse(r['start']),
        tz.getLocation(zone),
      ),
      end = DateTime.parse(r['end']);
  final DateTime start, end;
  String get label => clock(start.hour * 60 + start.minute);
}

class Settings {
  Settings(Json r)
    : zone = r['timeZone'],
      step = r['slotIntervalMinutes'],
      version = r['version'];
  final String zone;
  final int step, version;
}

class Schedule {
  Schedule(Json r)
    : version = r['version'],
      days = (r['days'] as List).cast<Json>().map(ScheduleDay.new).toList(),
      weekly = List.generate(
        7,
        (i) => shifts(
          (r['weekly'] as List).where((s) => s['weekday'] == i + 1).toList(),
        ),
      ),
      slots = [for (final Json s in r['slots']) Slot(s, r['timeZone'])];
  final int version;
  final List<ScheduleDay> days;
  final List<List<Shift>> weekly;
  final List<Slot> slots;
}
