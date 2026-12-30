import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pi_dental_clinic/app/clinic_app.dart';
import 'package:pi_dental_clinic/features/patients/domain/patient.dart';
import 'package:pi_dental_clinic/features/patients/data/patient_api.dart';
import 'package:pi_dental_clinic/features/roles/roles.dart';
import 'package:pi_dental_clinic/features/auth/auth_repository.dart';
import 'package:pi_dental_clinic/features/auth/session.dart';

import 'fake_auth.dart';

class Fixture extends FakeAuth {
  Fixture(this.role) {
    saved = profile;
  }
  Role role;
  bool error = false, duplicate = false;
  Completer<void>? pending;
  Json row = {
    'id': 'p',
    'fullName': 'Hồ Sơ Mẫu',
    'version': 1,
    'patientCode': 'BN000001',
    'status': 'ACTIVE',
    'dateOfBirth': '2000-02-29',
    'gender': 'FEMALE',
  };
  final requests = <String>[];
  Json? submitted;
  @override
  Future<Object?> request(
    String method,
    String path, [
    Map<String, Object?>? data,
  ]) async {
    requests.add('$method $path');
    if (path == 'clinics') {
      return [
        for (final id in ['a', 'b'])
          {
            'status': 'ACTIVE',
            'clinic': {'id': id, 'name': id},
            'roles': [role.code],
          },
      ];
    }
    if (error) throw AuthFailure.network;
    if (path.contains('/access?')) return {'items': <Json>[], 'hasMore': false};
    if (path.contains('?')) {
      await pending?.future;
      return {
        'items': [if (path.contains('/a/') && !path.contains('page=2')) row],
        'hasMore': !path.contains('page=2'),
      };
    }
    if (path.endsWith('duplicates')) return [if (duplicate) row];
    if (method != 'GET') {
      submitted = data;
      if (path.endsWith('/archive') || path.endsWith('/restore')) {
        row = {
          ...row,
          'status': path.endsWith('/archive') ? 'ARCHIVED' : 'ACTIVE',
        };
      } else {
        row = {...row, ...?data};
      }
    }
    return row;
  }
}

void main() {
  test('date-only, age boundaries, optional phone and patient status', () {
    final p = Patient.fromJson(Fixture(Role.admin).row);
    expect(p.fields['phoneNumber'], isNull);
    expect(p.archived, isFalse);
    expect(p.birth, '2000-02-29');
    expect(ageAt(DateTime(2001, 3, 2), DateTime(2020, 3, 1)), 18);
    expect(ageAt(DateTime(2001, 3, 2), DateTime(2020, 3, 2)), 19);
    expect(validateBirth('2001-02-29'), isNotNull);
    expect(validateBirth('2999-02-01'), isNotNull);
    expect(validateBirth(''), isNull);
  });
  test('repository scopes and encodes query, submits version', () async {
    final f = Fixture(Role.admin);
    final repo = PatientApi(f, 'a');
    final page = await repo.list('+84 &', 1, false);
    expect(
      f.requests.last,
      contains(
        'clinics/a/patients?page=1&pageSize=20&status=ACTIVE&search=%2B84+%26',
      ),
    );
    await repo.save({'email': null}, current: page.items.single);
    expect(f.submitted, {'email': null, 'version': 1});
  });
  Future<ProviderContainer> launch(WidgetTester t, Fixture f) async {
    final c = ProviderContainer(
      overrides: [repositoryProvider.overrideWithValue(f)],
    );
    addTearDown(c.dispose);
    await t.pumpWidget(
      UncontrolledProviderScope(container: c, child: const ClinicApp()),
    );
    await t.pumpAndSettle();
    GoRouter.of(t.element(find.byType(Scaffold))).go('/patients');
    if (f.pending == null) {
      await t.pumpAndSettle();
    } else {
      await t.pump();
      await t.pump(const Duration(milliseconds: 500));
    }
    return c;
  }

  Future<void> tap(WidgetTester t, String text) async {
    final f = find.text(text);
    await t.ensureVisible(f);
    await t.tap(f);
    await t.pumpAndSettle();
  }

  testWidgets('debounced search, pagination and empty state', (t) async {
    final f = Fixture(Role.doctor);
    await launch(t, f);
    final count = f.requests.length;
    await t.enterText(find.byType(TextField), 'h');
    await t.pump(const Duration(milliseconds: 150));
    await t.enterText(find.byType(TextField), 'ho');
    await t.pump(const Duration(milliseconds: 300));
    expect(f.requests.length, count);
    await t.pump(const Duration(milliseconds: 60));
    await t.pumpAndSettle();
    expect(f.requests.length, count + 1);
    expect(f.requests.last, endsWith('search=ho'));
    await t.tap(find.byTooltip('Trang sau'));
    await t.pumpAndSettle();
    expect(find.text('Không tìm thấy bệnh nhân.'), findsOneWidget);
  });
  testWidgets('loading, safe failure and retry', (t) async {
    final f = Fixture(Role.assistant)..pending = Completer();
    await launch(t, f);
    expect(find.byType(LinearProgressIndicator), findsWidgets);
    f.pending!.completeError(AuthFailure.network);
    await t.pumpAndSettle();
    f.pending = null;
    await tap(t, 'Tải lại');
    expect(find.text('Hồ Sơ Mẫu'), findsOneWidget);
  });
  testWidgets(
    'reception form validates, reviews duplicate and edits without phone',
    (t) async {
      final f = Fixture(Role.receptionist)..duplicate = true;
      await launch(t, f);
      await tap(t, 'Thêm bệnh nhân');
      await tap(t, 'Lưu');
      expect(find.text('Vui lòng nhập họ và tên.'), findsOneWidget);
      await t.enterText(find.byKey(const ValueKey('fullName')), 'Mẫu Hai');
      await tap(t, 'Lưu');
      expect(find.text('Có thể trùng hồ sơ'), findsOneWidget);
      expect(f.submitted, isNull);
      await tap(t, 'Vẫn tạo mới');
      expect(f.submitted!['confirmDuplicates'], isTrue);
      expect(f.submitted!['phoneNumber'], isNull);
      expect(find.text('Lưu trữ'), findsNothing);
      await tap(t, 'Chỉnh sửa');
      await t.enterText(find.byKey(const ValueKey('fullName')), 'Mẫu Ba');
      await tap(t, 'Lưu');
      expect(find.text('Mẫu Ba'), findsOneWidget);
    },
  );
  testWidgets('archive confirmation and restore', (t) async {
    final f = Fixture(Role.admin);
    await launch(t, f);
    await tap(t, 'Hồ Sơ Mẫu');
    await tap(t, 'Lưu trữ');
    expect(f.submitted, isNull);
    await tap(t, 'Xác nhận');
    expect(f.row['status'], 'ARCHIVED');
    expect(find.text('Chỉnh sửa'), findsNothing);
    await tap(t, 'Khôi phục');
    await tap(t, 'Xác nhận');
    expect(f.row['status'], 'ACTIVE');
  });
  testWidgets(
    'reader has no write controls and switching clinics clears details',
    (t) async {
      final f = Fixture(Role.assistant);
      final c = await launch(t, f);
      expect(find.text('Thêm bệnh nhân'), findsNothing);
      await tap(t, 'Hồ Sơ Mẫu');
      expect(find.text('Chỉnh sửa'), findsNothing);
      expect(find.text('Lưu trữ'), findsNothing);
      c.read(accessProvider.notifier).select('b');
      await t.pumpAndSettle();
      expect(find.text('Hồ Sơ Mẫu'), findsNothing);
      expect(f.requests.last, contains('clinics/b'));
    },
  );
  testWidgets('logout clears patient data', (t) async {
    final c = await launch(t, Fixture(Role.admin));
    await tap(t, 'Hồ Sơ Mẫu');
    await c.read(sessionProvider.notifier).signOut();
    await t.pumpAndSettle();
    expect(find.text('Hồ Sơ Mẫu'), findsNothing);
    expect(find.text('Đăng nhập bằng Google'), findsOneWidget);
  });
  testWidgets('direct patient route is denied', (t) async {
    final f = Fixture(Role.patient);
    await launch(t, f);
    expect(find.text('Bạn không có quyền truy cập.'), findsOneWidget);
    expect(f.requests.where((r) => r.contains('/patients')), isEmpty);
  });

  testWidgets('revocation closes an open directory', (t) async {
    final f = Fixture(Role.doctor);
    final container = await launch(t, f);
    await tap(t, 'Hồ Sơ Mẫu');
    f.role = Role.patient;
    await container.read(accessProvider.notifier).refresh();
    await t.pumpAndSettle();
    expect(find.text('Hồ Sơ Mẫu'), findsNothing);
    expect(find.text('Bạn không có quyền truy cập.'), findsOneWidget);
  });
  testWidgets('discarding a dirty registration needs confirmation', (t) async {
    final f = Fixture(Role.admin);
    await launch(t, f);
    await tap(t, 'Thêm bệnh nhân');
    await t.enterText(find.byKey(const ValueKey('fullName')), 'Mẫu');
    await tap(t, 'Hủy');
    await tap(t, 'Bỏ thay đổi');
    expect(f.submitted, isNull);
    expect(find.text('Danh sách bệnh nhân'), findsOneWidget);
  });
}
