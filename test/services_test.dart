import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:timezone/data/latest.dart' as tz;
import 'package:pi_dental_clinic/app/clinic_app.dart';
import 'package:pi_dental_clinic/core/clinic_format.dart';
import 'package:pi_dental_clinic/features/auth/auth_repository.dart';
import 'package:pi_dental_clinic/features/auth/session.dart';
import 'package:pi_dental_clinic/features/roles/roles.dart';
import 'package:pi_dental_clinic/features/services/domain/catalog.dart';
import 'package:pi_dental_clinic/features/services/data/service_repository.dart';

import 'fake_auth.dart';

class Fixture extends FakeAuth {
  Fixture([this.role = 'ADMIN']) {
    saved = profile;
  }
  String role;
  bool fail = false, conflict = false;
  final paths = <String>[];
  Json? sent;
  Completer<void>? pending;
  final group = <String, dynamic>{
    'id': 'g',
    'name': 'Nhóm A',
    'sortOrder': 1,
    'version': 1,
    'status': 'ACTIVE',
  };
  final row = <String, dynamic>{
    'id': 's',
    'name': 'Trám',
    'serviceCode': 'DV000001',
    'currentPrice': '100',
    'currency': 'VND',
    'categoryId': 'g',
    'categoryName': 'Nhóm A',
    'status': 'ACTIVE',
    'version': 1,
    'estimatedDurationMinutes': 30,
  };
  @override
  Future<Object?> request(
    String method,
    String path, [
    Map<String, Object?>? data,
  ]) async {
    paths.add(path);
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
    final uri = Uri.parse(path);
    if (fail) throw AuthFailure.network;
    if (method != 'GET') {
      sent = data;
      if (conflict) throw AuthFailure.conflict;
      if (path.endsWith('/archive')) row['status'] = 'ARCHIVED';
      if (path.endsWith('/restore')) row['status'] = 'ACTIVE';
      return {...row, ...?data};
    }
    if (path.endsWith('/s')) return row;
    if (path.contains('/price-history')) {
      return {
        'items': [
          {
            'previousPrice': '100',
            'newPrice': '120',
            'currency': 'VND',
            'changedAt': '2026-12-30T01:00:00Z',
            'changedBy': 'actor',
          },
        ],
        'hasMore': false,
      };
    }
    if (path.contains('service-categories')) {
      return {
        'items': [group],
        'hasMore': false,
      };
    }
    await pending?.future;
    return {
      'items': [
        path.startsWith('clinics/b') ? {...row, 'name': 'Clinic B'} : row,
      ],
      'hasMore': uri.queryParameters['page'] == '1',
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
  GoRouter.of(t.element(find.byType(Scaffold))).go('/services');
  await t.pumpAndSettle();
  return c;
}

Future<void> tap(WidgetTester t, Finder f) async {
  await t.ensureVisible(f);
  await t.pumpAndSettle();
  await t.tap(f);
  await t.pumpAndSettle();
}

Future<void> press(WidgetTester t, String label) =>
    tap(t, find.text(label).last);
void main() {
  setUpAll(tz.initializeTimeZones);
  test('exact VND, scoped REST page and invalid currencies', () async {
    final f = Fixture();
    final api = RestServices(f, 'a');
    final page = await api.list(
      false,
      2,
      search: 'trám & răng',
      category: 'g',
      archived: true,
    );
    expect((page.items.single as Service).price, 100);
    expect(Uri.parse(f.paths.single).queryParameters, {
      'search': 'trám & răng',
      'categoryId': 'g',
      'page': '2',
      'status': 'ARCHIVED',
    });
    expect(parsePrice('999999999999'), 999999999999);
    expect(parsePrice('0'), 0);
    for (final value in ['-1', '1.5', '1e2', '1000000000000']) {
      expect(parsePrice(value), isNull);
    }
    expect(formatVnd(120000), contains('120.000'));
    expect(() => Service({...f.row, 'currency': 'USD'}), throwsFormatException);
  });
  testWidgets(
    'load failure, retry, debounce, filter, paging and clinic cleanup',
    (t) async {
      final f = Fixture()..fail = true;
      final c = await launch(t, f);
      f.fail = false;
      f.pending = Completer();
      await t.tap(find.text('Thử lại'));
      await t.pump();
      expect(find.byType(LinearProgressIndicator), findsOneWidget);
      f.pending!.complete();
      await t.pumpAndSettle();
      await t.enterText(find.byType(TextField), 'tram');
      await t.pump(const Duration(milliseconds: 350));
      await t.pumpAndSettle();
      expect(f.paths.last, contains('search=tram'));
      await press(t, 'Tất cả nhóm');
      await press(t, 'Nhóm A');
      expect(f.paths.last, contains('categoryId=g'));
      await tap(t, find.byTooltip('Trang sau'));
      expect(f.paths.last, contains('page=2'));
      c.read(accessProvider.notifier).select('b');
      await t.pumpAndSettle();
      expect(find.text('Trám'), findsNothing);
      expect(find.text('Clinic B'), findsOneWidget);
      await c.read(sessionProvider.notifier).signOut();
      await t.pumpAndSettle();
      expect(find.text('Clinic B'), findsNothing);
    },
  );
  testWidgets('doctor validates and creates, then confirms a price edit', (
    t,
  ) async {
    final f = Fixture('DOCTOR');
    await launch(t, f);
    await press(t, 'Thêm dịch vụ');
    final fields = find.byType(TextFormField);
    await t.enterText(fields.first, 'Tư vấn');
    await tap(t, find.byType(DropdownButtonFormField<String>));
    await press(t, 'Nhóm A');
    await t.enterText(fields.at(1), '-10');
    await t.enterText(fields.at(2), '1441');
    await press(t, 'Lưu');
    expect(f.sent, isNull);
    expect(find.textContaining('Nhập số nguyên'), findsOneWidget);
    expect(find.textContaining('1440 phút'), findsOneWidget);
    await t.enterText(fields.at(1), '0');
    await t.enterText(fields.at(2), '20');
    await press(t, 'Lưu');
    expect(f.sent!['categoryId'], 'g');
    expect(f.sent!['currentPrice'], '0');
    expect(f.sent!['submissionId'], isNotEmpty);
    expect(find.text('Lưu trữ'), findsNothing);
    await press(t, 'Chỉnh sửa');
    await t.enterText(fields.at(1), '120');
    await press(t, 'Lưu');
    expect(find.textContaining('Lịch sử giá'), findsOneWidget);
    await press(t, 'Xác nhận');
    expect(f.sent!['version'], 1);
    expect(f.sent!['currentPrice'], '120');
    await press(t, 'Lịch sử thay đổi giá');
    expect(find.textContaining('actor'), findsOneWidget);
    expect(find.textContaining('→'), findsOneWidget);
  });
  testWidgets('admin archive, restore, stale edit and unsaved warning', (
    t,
  ) async {
    final f = Fixture();
    await launch(t, f);
    await press(t, 'Trám');
    for (final action in ['Lưu trữ', 'Khôi phục']) {
      await press(t, action);
      expect(find.text('$action?'), findsOneWidget);
      await press(t, 'Xác nhận');
    }
    f.conflict = true;
    await press(t, 'Chỉnh sửa');
    await t.enterText(find.byType(TextFormField).first, 'Sửa');
    await press(t, 'Lưu');
    expect(find.textContaining('Dữ liệu đã thay đổi'), findsOneWidget);
    await press(t, 'Hủy');
    expect(find.text('Bỏ thay đổi?'), findsOneWidget);
  });
  testWidgets('reader loses access and patient deep link is denied', (t) async {
    final f = Fixture('ASSISTANT');
    final c = await launch(t, f);
    expect(find.text('Thêm dịch vụ'), findsNothing);
    await press(t, 'Trám');
    expect(find.text('Chỉnh sửa'), findsNothing);
    expect(find.text('Lịch sử thay đổi giá'), findsNothing);
    f.role = 'PATIENT';
    await c.read(accessProvider.notifier).refresh();
    await t.pumpAndSettle();
    expect(find.text('Trám'), findsNothing);
    GoRouter.of(t.element(find.byType(Scaffold))).go('/services');
    await t.pumpAndSettle();
    expect(find.text('Bạn không có quyền truy cập.'), findsOneWidget);
  });
}
