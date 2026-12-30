import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:timezone/data/latest.dart' as tz;
import 'package:pi_dental_clinic/app/clinic_app.dart';
import 'package:pi_dental_clinic/features/auth/auth_repository.dart';
import 'package:pi_dental_clinic/features/auth/session.dart';
import 'package:pi_dental_clinic/features/roles/roles.dart';
import 'package:pi_dental_clinic/features/doctor_schedule/domain/schedule.dart';
import 'package:pi_dental_clinic/features/doctor_schedule/data/repository.dart';

import 'fake_auth.dart';
import 'services_test.dart' show tap, press;

class Fixture extends FakeAuth {
  Fixture() {
    saved = profile;
  }
  String role = 'DOCTOR';
  bool fail = false;
  Completer<void>? pending;
  Json? sent;
  String pathUsed = '';
  @override
  Future<Object?> request(
    String method,
    String path, [
    Map<String, Object?>? data,
  ]) async {
    if (path == 'clinics') {
      return [
        for (final id in ['a', 'b'])
          {
            'clinic': {'id': id, 'name': id},
            'roles': [role],
            'status': 'ACTIVE',
          },
      ];
    }
    if (method != 'GET') {
      sent = data;
      pathUsed = path;
      return {'version': 2};
    }
    await pending?.future;
    if (fail) throw AuthFailure.network;
    if (path.contains('doctors?')) {
      return {
        'items': [
          {'id': 'other', 'own': false, 'name': 'Khác'},
          {'id': 'mine', 'own': true, 'name': path.split('/')[1]},
        ],
      };
    }
    return {
      'timeZone': 'Asia/Ho_Chi_Minh',
      'version': 1,
      'weekly': [],
      'days': [
        {
          'date': '2026-01-05',
          'kind': null,
          'intervals': [],
          'working': [
            const Shift(480, 720).json(),
            const Shift(780, 1080).json(),
          ],
        },
      ],
      'slots': path.contains('durationMinutes=45')
          ? [
              {'start': '2026-01-05T01:00:00Z', 'end': '2026-01-05T01:45:00Z'},
            ]
          : [],
    };
  }
}

Future<ProviderContainer> launch(WidgetTester t, Fixture f) async {
  final c = ProviderContainer(
    overrides: [repositoryProvider.overrideWithValue(f)],
  );
  addTearDown(c.dispose);
  await t.pumpWidget(
    UncontrolledProviderScope(container: c, child: const ClinicApp()),
  );
  await t.pumpAndSettle();
  GoRouter.of(t.element(find.byType(Scaffold))).go('/schedule');
  await t.pumpAndSettle();
  return c;
}

void main() {
  setUpAll(tz.initializeTimeZones);
  test('clinic midnight, overlap, adjacency, bounds and scoped save', () async {
    expect(
      keyDate(clinicDay(DateTime.parse('2025-12-31T17:00:00Z'))),
      '2026-01-01',
    );
    expect(clock(1440), '24:00');
    expect(valid([const Shift(5, 10), const Shift(0, 5)]), isTrue);
    for (final row in [
      const Shift(0, 0),
      const Shift(3, 2),
      const Shift(0, 1441),
      const Shift(1, 6),
    ]) {
      expect(valid([row, const Shift(5, 10)]), isFalse);
    }
    final f = Fixture();
    await RestSchedules(f, 'a').save('mine', 3, [
      [const Shift(1, 3)],
    ]);
    expect(f.pathUsed, 'clinics/a/doctors/mine/weekly-schedule');
    expect(f.sent!['intervals'], [const Shift(1, 3).json(1)]);
  });
  testWidgets('doctor weekly copy, day off and cancellation', (t) async {
    final f = Fixture();
    await launch(t, f);
    expect(find.text('08:00 – 12:00'), findsOneWidget);
    expect(find.text('13:00 – 18:00'), findsOneWidget);
    await press(t, 'Thiết lập lịch làm việc');
    await tap(t, find.byTooltip('Thêm khoảng giờ').first);
    await tap(t, find.byTooltip('Sao chép').first);
    await tap(t, find.widgetWithText(CheckboxListTile, 'Thứ ba'));
    await press(t, 'Áp dụng');
    expect(find.text('08:00'), findsNWidgets(2));
    await tap(t, find.text('Đặt ngày nghỉ').last);
    await press(t, 'Lưu');
    expect(f.sent!['intervals'], [const Shift(480, 720).json(1)]);
    await press(t, 'Thiết lập lịch làm việc');
    await tap(t, find.byTooltip('Thêm khoảng giờ').first);
    await press(t, 'Hủy');
    expect(find.text('Bỏ thay đổi?'), findsOneWidget);
  });
  testWidgets('exception editing and preview', (t) async {
    final f = Fixture();
    await launch(t, f);
    for (final k in kinds.entries) {
      await tap(t, find.byTooltip('Thay đổi lịch theo ngày'));
      if (k.key != 'FULL_DAY_OFF') {
        await press(t, 'Nghỉ cả ngày');
        await press(t, k.value);
        await tap(t, find.byTooltip('Thêm khoảng giờ'));
      }
      await press(t, 'Lưu');
      expect(f.sent!['kind'], k.key);
      expect(f.sent!['intervals'], hasLength(k.key == 'FULL_DAY_OFF' ? 0 : 1));
    }
    await press(t, 'Khung giờ khả dụng');
    expect(find.text('08:00'), findsOneWidget);
    await t.enterText(find.byType(TextField), '60');
    await press(t, 'Xem khung giờ');
    expect(find.text('Không có khung giờ khả dụng'), findsOneWidget);
  });
  testWidgets('loading, retry, switch and logout', (t) async {
    final f = Fixture()..fail = true;
    final c = await launch(t, f);
    f.fail = false;
    f.pending = Completer();
    await t.tap(find.text('Tải lại'));
    await t.pump();
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    f.pending!.complete();
    await t.pumpAndSettle();
    expect(find.text('a (Tôi)'), findsOneWidget);
    c.read(accessProvider.notifier).select('b');
    await t.pumpAndSettle();
    expect(find.text('a (Tôi)'), findsNothing);
    expect(find.text('b (Tôi)'), findsOneWidget);
    await c.read(sessionProvider.notifier).signOut();
    await t.pumpAndSettle();
    expect(find.text('b (Tôi)'), findsNothing);
  });
  testWidgets('reader cannot edit, revoked staff route rejected', (t) async {
    final f = Fixture()..role = 'ASSISTANT';
    final c = await launch(t, f);
    expect(find.text('Thiết lập lịch làm việc'), findsNothing);
    expect(find.text('Cài đặt lịch khám'), findsNothing);
    f.role = 'PATIENT';
    await c.read(accessProvider.notifier).refresh();
    await t.pumpAndSettle();
    GoRouter.of(t.element(find.byType(Scaffold))).go('/schedule');
    await t.pumpAndSettle();
    expect(find.text('Bạn không có quyền truy cập.'), findsOneWidget);
  });
}
