import '../../roles/roles.dart';
import 'booking.dart';

const walkLabels = {
  'WAITING': 'Chờ phân công',
  'ASSIGNED': 'Đang chờ khám',
  'VOIDED': 'Đã hủy',
};
String operationalLabel(String status) =>
    walkLabels[status] ??
    AppointmentStatus.values.firstWhere((s) => s.code == status).label;
const walkActions = {
  'assign': 'Phân công bác sĩ',
  'reassign': 'Đổi bác sĩ',
  'unassign': 'Bỏ phân công',
  'start': 'Bắt đầu khám',
  'complete': 'Hoàn thành buổi khám',
  'void': 'Hủy tiếp nhận',
};

class DailyVisit {
  DailyVisit(this.data);
  final Json data;
  String get id => data['id'];
  bool get scheduled => data['source'] == 'APPOINTMENT';
  String get key => "${data['source']}:$id";
  String get status => data['status'];
  List<String> get actions => (data['allowedActions'] as List).cast<String>();
  int? minutes(Duration elapsed) {
    final seconds = data['waitingSeconds'] as int?;
    if (seconds == null) return null;
    return (seconds + (data['startedAt'] == null ? elapsed.inSeconds : 0)) ~/
        60;
  }
}

class DailySchedule {
  DailySchedule(Json data)
    : date = data['date'],
      today = data['today'],
      now = DateTime.parse(data['serverNow']),
      summary = data['summary'],
      doctors = (data['doctors'] as List).cast<Json>(),
      items = (data['items'] as List)
          .cast<Json>()
          .map(DailyVisit.new)
          .toList() {
    final byKey = {for (final v in items) v.key: v};
    List<DailyVisit> resolve(String field) => [
      for (final key in data[field]) byKey[key]!,
    ];
    waiting = resolve('waiting');
    current = resolve('current');
  }
  final String date, today;
  final DateTime now;
  final Json summary;
  final List<Json> doctors;
  final List<DailyVisit> items;
  late final List<DailyVisit> waiting, current;
}
