import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:timezone/data/latest.dart' as tz;
import 'package:pi_dental_clinic/features/appointments/domain/booking.dart';
import 'package:pi_dental_clinic/features/auth/auth_repository.dart';
import 'package:pi_dental_clinic/features/auth/session.dart';
import 'package:pi_dental_clinic/features/roles/roles.dart';
import 'package:pi_dental_clinic/core/clinic_format.dart';

import 'schedule_test.dart' show Fixture, launch;
import 'services_test.dart' show tap, press;

const slot = {'start': '2027-01-01T02:00:00Z', 'end': '2027-01-01T02:30:00Z'};
const patient = {
  'id': 'p',
  'fullName': 'An',
  'patientCode': 'BN01',
  'clinic': 'Pi',
};
const service = {
  'id': 's',
  'name': 'Khám',
  'serviceCode': 'DV01',
  'estimatedDurationMinutes': 30,
  'estimatedPrice': '123456',
  'version': 1,
};
const row = <String, dynamic>{
  ...slot,
  'id': 'a',
  'patient': patient,
  'clinic': {'name': 'Pi'},
  'doctorName': 'Lan',
  'appointmentCode': 'LH000001',
  'serviceName': 'Khám',
  'durationMinutes': 30,
  'estimatedPrice': '123456',
  'createdAt': '2026-12-31T17:00:00Z',
  'status': 'PENDING',
};

class BookingFixture extends Fixture {
  List<Json> patients = [patient];
  List<Json> attempts = [];
  AuthFailure? failure;
  int version = 1;
  Completer<Json>? stale;
  @override
  Future<Object?> request(String method, String path, [Json? data]) async {
    if (path == 'clinics') return super.request(method, path);
    pathUsed = path;
    if (method == 'POST') {
      attempts.add(data!);
      await pending?.future;
      if (failure != null) throw failure!;
      return row;
    }
    if (path.contains('/patients?')) return {'items': patients};
    if (path.contains('search=old')) return stale!.future;
    if (path.contains('/services?')) {
      return {
        'items': [service],
      };
    }
    if (path.contains('/doctors?')) {
      return {
        'today': '2027-01-01',
        'items': [
          {'id': 'd', 'name': 'Lan'},
        ],
      };
    }
    if (path.contains('/availability?')) {
      return {
        'serviceVersion': version,
        'slots': [slot],
      };
    }
    if (path.contains('detail/')) return row;
    return {
      'items': [row],
    };
  }
}

Future<void> open(WidgetTester t, String path) async {
  GoRouter.of(t.element(find.byType(Scaffold))).go(path);
  await t.pumpAndSettle();
}

Future<void> review(WidgetTester t, BookingFixture f) async {
  await launch(t, f);
  await open(t, '/book');
  await press(t, 'Khám');
  await press(t, 'Lan');
  await press(t, '09:00');
  expect(find.text('Xác nhận thông tin đặt lịch'), findsOneWidget);
}

void main() {
  setUpAll(tz.initializeTimeZones);
  test('snapshot estimate and local times', () {
    final a = Appointment(row);
    expect(a.status.label, 'Chờ xác nhận');
    expect(a.price, 123456);
    expect(formatVnd(a.price), contains('123.456'));
    expect(a.slot.label, '01/01/2027 · 09:00 – 09:30');
    expect(clinicTime(a.created), '00:00');
  });
  testWidgets('single grant, duplicate tap, timeout retry, detail and list', (
    t,
  ) async {
    final f = BookingFixture()..failure = AuthFailure.network;
    await review(t, f);
    f.pending = Completer();
    final button = find.text('Đặt lịch khám');
    await t.ensureVisible(button);
    await t.tap(button);
    await t.tap(button);
    await t.pump();
    expect(f.attempts, hasLength(1));
    f.pending!.complete();
    await t.pumpAndSettle();
    f.failure = null;
    await press(t, 'Đặt lịch khám');
    expect(f.attempts.last, f.attempts.first);
    expect(f.attempts.first['submissionId'], isNotEmpty);
    expect(find.text('LH000001'), findsOneWidget);
    await press(t, 'Xem lịch hẹn');
    expect(f.pathUsed, 'me/appointments/detail/a');
    await tap(t, find.byType(BackButton));
    expect(find.textContaining('LH000001'), findsOneWidget);
    await press(t, 'Đã qua');
    expect(f.pathUsed, contains('period=past'));
  });
  testWidgets(
    'conflict refresh, date navigation and changed estimate require reselection',
    (t) async {
      final f = BookingFixture()..failure = AuthFailure.conflict;
      await review(t, f);
      await press(t, 'Đặt lịch khám');
      expect(find.textContaining('Khung giờ này'), findsOneWidget);
      await tap(t, find.byTooltip('Ngày sau'));
      expect(f.pathUsed, contains('date=2027-01-02'));
      f.version = 2;
      await tap(t, find.byTooltip('Làm mới'));
      expect(find.text('Chọn dịch vụ'), findsOneWidget);
      expect(find.text('09:00'), findsNothing);
      expect(f.attempts, hasLength(1));
    },
  );
  testWidgets('multiple grants, stale results, revocation and empty state', (
    t,
  ) async {
    final f = BookingFixture()
      ..patients = [
        patient,
        {...patient, 'id': 'child', 'fullName': 'Bình'},
      ];
    await launch(t, f);
    await open(t, '/book');
    await press(t, 'Bình');
    expect(f.pathUsed, contains('patientId=child'));
    f.stale = Completer();
    await t.enterText(find.byType(TextField), 'old');
    await t.pump();
    await t.enterText(find.byType(TextField), 'new');
    await t.pumpAndSettle();
    f.stale!.complete({'items': []});
    await t.pumpAndSettle();
    expect(find.text('Khám'), findsOneWidget);
    f.patients = [];
    await tap(t, find.byType(BackButton));
    expect(find.text('Liên kết hồ sơ bệnh nhân'), findsOneWidget);
  });
  testWidgets('staff roles, clinic switch and logout', (t) async {
    final f = BookingFixture()..role = 'RECEPTIONIST';
    final c = await launch(t, f);
    await open(t, '/appointments');
    await press(t, 'Tạo lịch hẹn');
    expect(f.pathUsed, startsWith('clinics/a/patients'));
    c.read(accessProvider.notifier).select('b');
    await t.pumpAndSettle();
    expect(f.pathUsed, startsWith('clinics/b/appointments'));
    await c.read(sessionProvider.notifier).signOut();
    await t.pumpAndSettle();
    expect(find.textContaining('LH000001'), findsNothing);
  });
  for (final role in ['DOCTOR', 'ASSISTANT']) {
    testWidgets('$role has no creation action', (t) async {
      await launch(t, BookingFixture()..role = role);
      await open(t, '/appointments');
      expect(find.text('Tạo lịch hẹn'), findsNothing);
      expect(
        find.textContaining('LH000001'),
        role == 'DOCTOR' ? findsOneWidget : findsNothing,
      );
    });
  }
}
