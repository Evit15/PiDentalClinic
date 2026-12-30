import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:timezone/data/latest.dart' as tz;
import 'package:pi_dental_clinic/features/appointments/domain/booking.dart';
import 'package:pi_dental_clinic/features/auth/auth_repository.dart';
import 'package:pi_dental_clinic/features/roles/roles.dart';

import 'booking_test.dart' show BookingFixture, row, patient, open;
import 'schedule_test.dart' show launch;
import 'services_test.dart' show press, tap;

class Management extends BookingFixture {
  List<String> actions = ['CANCEL', 'RESCHEDULE'];
  String? posted;
  @override
  Future<Object?> request(String method, String path, [Json? data]) async {
    if (method == 'POST') {
      posted = path;
      return super.request(method, path, data);
    }
    if (path.contains('detail/')) {
      return {
        ...row,
        'version': 3,
        'allowedActions': actions,
        'cutoffMinutes': 120,
      };
    }
    if (path.contains('reschedule-doctors')) {
      return {
        'today': '2027-01-01',
        'items': [
          {'id': 'd2', 'name': 'Hà'},
        ],
      };
    }
    if (path.contains('reschedule-availability')) {
      return {
        'slots': [
          {'start': '2027-01-01T03:00:00Z', 'end': '2027-01-01T03:30:00Z'},
        ],
      };
    }
    if (path.contains('/walk-ins')) {
      return {
        'items': [
          {
            'patient': patient,
            'id': 'w',
            'arrivalCode': 'TN000001',
            'status': 'WAITING',
            'arrivedAt': row['start'],
          },
        ],
      };
    }
    if (path.contains('/history')) {
      return {
        'items': [
          {
            'action': 'APPOINTMENT_RESCHEDULED',
            'occurredAt': row['createdAt'],
            'oldDoctor': 'Lan',
            'newDoctor': 'Hà',
            'oldStart': row['start'],
            'newStart': '2027-01-01T03:00:00Z',
          },
        ],
      };
    }
    return super.request(method, path, data);
  }
}

Future<void> detail(
  WidgetTester t,
  Management f, {
  bool personal = false,
}) async {
  await launch(t, f);
  await open(t, personal ? '/my-appointments' : '/appointments');
  await press(t, 'LH000001 · An');
}

Future<void> reason(WidgetTester t) async {
  expect(
    t
        .widget<FilledButton>(find.widgetWithText(FilledButton, 'Đồng ý'))
        .onPressed,
    isNull,
  );
  await tap(t, find.byType(DropdownButtonFormField<String>));
  await tap(t, find.text('Lý do khác').last);
  await press(t, 'Đồng ý');
}

void main() {
  setUpAll(tz.initializeTimeZones);
  test('parse status and tolerate unknown actions', () {
    for (final s in AppointmentStatus.values) {
      final a = Appointment({
        ...row,
        'status': s.code,
        'allowedActions': ['UNKNOWN', 'START'],
      });
      expect(a.status, s);
      expect(a.actions, [AppointmentAction.start]);
    }
    expect(AppointmentStatus.rejected.label, 'Đã từ chối');
    expect(AppointmentStatus.noShow.label, 'Không đến');
  });
  for (final k in AppointmentAction.values.where(
    (k) => k != AppointmentAction.move,
  )) {
    testWidgets('scoped confirmation ${k.code}', (t) async {
      final f = Management()
        ..role = k.doctor ? 'DOCTOR' : 'RECEPTIONIST'
        ..actions = [k.code, k.doctor ? 'CONFIRM' : 'START'];
      await detail(t, f);
      expect(
        find.text(k.doctor ? 'Xác nhận lịch hẹn' : 'Bắt đầu khám'),
        findsNothing,
      );
      await press(t, k.label);
      if (k.needsReason) {
        await reason(t);
      } else {
        await press(t, 'Đồng ý');
      }
      expect(f.posted, endsWith('/a/${k.path}'));
      expect(f.attempts.single['version'], 3);
      expect(f.attempts.single['submissionId'], isNotEmpty);
      if (k.needsReason) expect(f.attempts.single['reason'], 'OTHER');
    });
  }
  testWidgets('personal cutoff, frozen estimate, move conflict and recovery', (
    t,
  ) async {
    final f = Management()..failure = AuthFailure.conflict;
    await detail(t, f, personal: true);
    expect(find.textContaining('120 phút'), findsOneWidget);
    await press(t, 'Đổi lịch hẹn');
    await press(t, 'Hà');
    await press(t, '10:00');
    expect(find.textContaining('123.456'), findsOneWidget);
    await press(t, 'Xác nhận đổi lịch');
    expect(find.textContaining('Từ Lan'), findsOneWidget);
    await press(t, 'Đồng ý');
    expect(find.textContaining('Lịch cũ được giữ nguyên'), findsOneWidget);
    f.failure = null;
    await press(t, '10:00');
    await press(t, 'Xác nhận đổi lịch');
    await press(t, 'Đồng ý');
    expect(f.attempts.first, f.attempts.last);
    expect(f.attempts.last['doctorId'], 'd2');
    expect(f.attempts.last.containsKey('serviceId'), isFalse);
    await press(t, 'Lịch sử lịch hẹn');
    expect(find.text('Đã đổi lịch'), findsOneWidget);
    expect(find.textContaining('→ Hà'), findsOneWidget);
  });
  testWidgets('walk-in viewing, reason and void', (t) async {
    final f = Management()..role = 'ADMIN';
    await launch(t, f);
    await open(t, '/appointments');
    await press(t, 'Tiếp nhận bệnh nhân');
    expect(find.textContaining('Chờ phân công'), findsOneWidget);
    await press(t, 'Hủy tiếp nhận');
    await reason(t);
    expect(f.posted, endsWith('/walk-ins/w/void'));
  });
  testWidgets('search limited to appointment code', (t) async {
    final f = Management()..role = 'RECEPTIONIST';
    await launch(t, f);
    await open(t, '/appointments');
    await press(t, 'Tìm và lọc lịch hẹn');
    await t.enterText(find.byType(TextField), 'LH000001');
    await t.pumpAndSettle();
    expect(f.pathUsed, contains('code=LH000001'));
  });
}
