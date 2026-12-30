import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:timezone/data/latest.dart' as tz;
import 'package:pi_dental_clinic/features/appointments/data/repository.dart';
import 'package:pi_dental_clinic/features/appointments/domain/booking.dart';
import 'package:pi_dental_clinic/features/appointments/domain/daily.dart';
import 'package:pi_dental_clinic/features/appointments/presentation/daily.dart';
import 'package:pi_dental_clinic/features/auth/auth_repository.dart';
import 'package:pi_dental_clinic/features/roles/roles.dart';

class Api implements AppointmentRepository {
  final paths = <String>[], posts = <Json>[];
  Object? error;
  Completer<Json>? pending;
  bool conflict = false;
  List<String> actions = ['assign'];
  String status = 'WAITING';
  Json response() => {
    'serverNow': '2026-12-30T03:00:00Z',
    'date': '2026-12-30',
    'today': '2026-12-30',
    'doctors': [
      for (final id in ['Anh', 'Lan'])
        {
          'id': id,
          'name': id,
          'working': [
            {'startMinute': 480, 'endMinute': 720},
          ],
          'windows': [],
          'busy': false,
          'waiting': 1,
        },
    ],
    'summary': {
      'appointments': {
        'total': 1,
        'statuses': {'CHECKED_IN': 1},
      },
      'walkIns': {
        'total': 1,
        'statuses': {status: 1},
      },
      'waiting': 2,
      'current': 0,
      'completed': 0,
    },
    'items': [
      {
        'source': 'APPOINTMENT',
        'id': 'a',
        'code': 'LH01',
        'patient': 'An',
        'doctor': 'Anh',
        'doctorId': 'Anh',
        'start': '2026-12-30T03:00:00Z',
        'end': '2026-12-30T03:30:00Z',
        'status': 'CHECKED_IN',
        'carryOver': false,
        'service': 'Khám',
        'allowedActions': [],
      },
      {
        'source': 'WALK_IN',
        'id': 'a',
        'code': 'TN01',
        'patient': 'Mai',
        'status': status,
        'arrivedAt': '2026-12-30T02:40:00Z',
        'waitingSeconds': 1200,
        'carryOver': false,
        'version': 1,
        'allowedActions': actions,
      },
    ],
    'waiting': ['WALK_IN:a', 'APPOINTMENT:a'],
    'current': [if (status == 'IN_PROGRESS') 'WALK_IN:a'],
  };
  @override
  Future<Json> get(String path) async {
    paths.add(path);
    if (error != null) throw error!;
    return pending?.future ?? Future.value(response());
  }

  @override
  Future<Json> post(String path, Json data) async {
    posts.add({'path': path, ...data});
    if (conflict) throw AuthFailure.conflict;
    return {};
  }

  @override
  Future<Appointment> reserve(Json data) => throw UnimplementedError();
}

Future<void> launch(
  WidgetTester t,
  Api api, {
  bool desk = true,
  VoidCallback? denied,
  String key = 'clinic',
}) async {
  await t.pumpWidget(
    MaterialApp(
      home: DailyDashboard(
        key: ValueKey(key),
        api: api,
        selection: DailySelection(),
        desk: desk,
        onExit: () {},
        onBook: () {},
        onRegister: () {},
        onDetail: (_) {},
        onDenied: denied ?? () {},
      ),
    ),
  );
  await t.pump();
}

Future<void> tap(WidgetTester t, Finder f) async {
  await t.ensureVisible(f);
  await t.pumpAndSettle();
  await t.tap(f);
  await t.pumpAndSettle();
}

void main() {
  setUpAll(tz.initializeTimeZones);
  test('source-safe keys, summary, local clock and elapsed wait', () {
    final s = DailySchedule(Api().response());
    expect(s.waiting.map((v) => v.key), ['WALK_IN:a', 'APPOINTMENT:a']);
    expect(s.summary['waiting'], 2);
    expect(clinicTime(s.now), '10:00');
    expect(s.waiting.first.minutes(const Duration(minutes: 3)), 23);
    expect(operationalLabel('ASSIGNED'), 'Đang chờ khám');
  });
  testWidgets('only doctor dashboard opens an active examination', (t) async {
    final api = Api()..status = 'IN_PROGRESS';
    await launch(t, api);
    expect(find.text('Khám bệnh'), findsNothing);
    await launch(t, api, desk: false, key: 'doctor');
    expect(find.text('Khám bệnh'), findsOneWidget);
    await t.pumpWidget(const SizedBox());
  });
  testWidgets('small screen list, timeline, date, queue and doctor filter', (
    t,
  ) async {
    await t.binding.setSurfaceSize(const Size(320, 620));
    addTearDown(() => t.binding.setSurfaceSize(null));
    final api = Api();
    await launch(t, api);
    expect(find.textContaining('Chờ 20 phút'), findsOneWidget);
    await tap(t, find.byTooltip('Ngày sau'));
    expect(api.paths.last, contains('date=2026-12-31'));
    await tap(t, find.text('Dòng thời gian'));
    expect(find.textContaining('Bây giờ'), findsNWidgets(2));
    await tap(t, find.byType(DropdownButtonFormField<String>).first);
    await tap(t, find.text('Lan').last);
    expect(api.paths.last, contains('doctorId=Lan'));
    await tap(t, find.text('Danh sách chờ').last);
    expect(
      t.getTopLeft(find.textContaining('TN01')).dy,
      lessThan(t.getTopLeft(find.textContaining('LH01')).dy),
    );
    expect(t.takeException(), isNull);
  });
  testWidgets('foreground poll, stale retention, backoff and logout', (
    t,
  ) async {
    final api = Api();
    await launch(t, api);
    api.error = AuthFailure.network;
    await t.pump(const Duration(seconds: 30));
    await t.pump();
    expect(find.textContaining('có thể đã cũ'), findsOneWidget);
    expect(find.textContaining('TN01'), findsOneWidget);
    await t.pump(const Duration(seconds: 30));
    expect(api.paths, hasLength(2));
    t.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    t.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
    t.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    await t.pump(const Duration(minutes: 3));
    expect(api.paths, hasLength(2));
    api.error = null;
    t.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
    t.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    t.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await t.pump();
    expect(api.paths, hasLength(3));
    await t.pumpWidget(const SizedBox());
    await t.pump(const Duration(minutes: 2));
    expect(api.paths, hasLength(3));
  });
  testWidgets('clinic switch discards old requests and clears on denial', (
    t,
  ) async {
    final api = Api()..pending = Completer();
    await launch(t, api);
    expect(find.byType(LinearProgressIndicator), findsOneWidget);
    final next = Api()..error = AuthFailure.network;
    var denied = false;
    await launch(t, next, key: 'other', denied: () => denied = true);
    api.pending!.complete(api.response());
    await t.pump();
    expect(find.textContaining('TN01'), findsNothing);
    next.error = AuthFailure.forbidden;
    await tap(t, find.text('Thử lại'));
    expect(denied, isTrue);
  });
  testWidgets(
    'date changes supersede a pending poll without overlapping requests',
    (t) async {
      final api = Api();
      await launch(t, api);
      api.pending = Completer();
      await t.pump(const Duration(seconds: 30));
      await t.tap(find.byTooltip('Ngày sau'));
      await t.pump();
      expect(api.paths, hasLength(2));
      final old = api.pending!;
      api.pending = null;
      old.complete(api.response()..['date'] = '2026-12-29');
      await t.pump();
      await t.pump();
      expect(find.text('2026-12-29'), findsNothing);
      expect(api.paths.last, contains('date=2026-12-31'));
      expect(api.paths, hasLength(3));
    },
  );
  testWidgets('empty day with no actions', (t) async {
    final api = Api()..pending = Completer();
    await launch(t, api);
    api.pending!.complete(
      api.response()
        ..['items'] = []
        ..['waiting'] = [],
    );
    await t.pumpAndSettle();
    expect(find.text('Không có lượt khám'), findsOneWidget);
    expect(find.text('Bắt đầu khám'), findsNothing);
  });
  for (final op in walkActions.keys.where((k) => k != 'void')) {
    testWidgets('allowed $op with confirmed idempotent retry', (t) async {
      final api = Api()
        ..actions = [op]
        ..conflict = true;
      await launch(t, api, desk: !['start', 'complete'].contains(op));
      for (var n = 0; n < 2; n++) {
        await tap(t, find.text(walkActions[op]!));
        if (['assign', 'reassign'].contains(op)) {
          await tap(t, find.widgetWithText(ListTile, 'Lan'));
        }
        await tap(t, find.text('Đồng ý'));
        expect(find.textContaining('Dữ liệu đã thay đổi'), findsOneWidget);
      }
      expect(api.posts.first['path'], 'walk-ins/a/$op');
      expect(api.posts.last, api.posts.first);
    });
  }
}
