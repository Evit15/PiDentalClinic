import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pi_dental_clinic/app/clinic_app.dart';
import 'package:pi_dental_clinic/features/auth/auth_repository.dart';
import 'package:pi_dental_clinic/features/auth/session.dart';
import 'package:pi_dental_clinic/features/roles/roles.dart';

import 'fake_auth.dart';

class FakeRoles implements RoleRepository {
  List<Membership> rows = [
    Membership('a', 'Clinic A', [Role.admin, Role.patient]),
    Membership('b', 'Clinic B', [Role.doctor]),
  ];
  Completer<List<Membership>>? pending;
  bool fail = false;
  final roles = ['DOCTOR'];
  @override
  Future<List<Membership>> memberships() async {
    if (fail) throw AuthFailure.server;
    return pending == null ? rows : await pending!.future;
  }

  @override
  Future<Json> details(String clinic, String member) async => {
    'id': member,
    'status': 'ACTIVE',
    'roles': roles,
    'user': {'displayName': 'Sample', 'email': 'doctor@example.test'},
  };
  @override
  Future<Json> members(
    String clinic,
    String search,
    int page, {
    bool audit = false,
  }) async => {
    'items': [await details(clinic, '1')],
    'hasMore': false,
  };
  @override
  Future<void> change(
    String clinic,
    String method,
    String path,
    Map<String, String>? body,
  ) async {
    expect(clinic, 'a');
    if (method == 'POST') {
      roles.add(body!['role']!);
    } else {
      roles.remove(path.split('/').last);
    }
  }
}

void main() {
  test('only active clinic roles parse and unknown roles fail closed', () {
    final row = {
      'clinic': {'id': 'a', 'name': 'Clinic A'},
      'status': 'ACTIVE',
      'roles': ['ADMIN', 'DOCTOR'],
    };
    expect(
      Membership.parse([
        row,
        {...row, 'status': 'SUSPENDED'},
        {...row, 'status': 'REVOKED'},
      ]).single.roles,
      [Role.admin, Role.doctor],
    );
    expect(() => Role.parse('UNKNOWN'), throwsStateError);
  });
  Future<ProviderContainer> launch(WidgetTester t, FakeRoles repo) async {
    final c = ProviderContainer(
      overrides: [
        repositoryProvider.overrideWithValue(FakeAuth()..saved = profile),
        rolesProvider.overrideWithValue(repo),
      ],
    );
    addTearDown(c.dispose);
    await t.pumpWidget(
      UncontrolledProviderScope(container: c, child: const ClinicApp()),
    );
    await t.pump();
    await t.pump(const Duration(milliseconds: 400));
    return c;
  }

  Future<void> tap(WidgetTester t, String label) async {
    final f = find.text(label);
    await t.ensureVisible(f);
    await t.tap(f);
    await t.pumpAndSettle();
  }

  testWidgets('admin cannot enter clinical route', (t) async {
    await launch(t, FakeRoles());
    await t.pumpAndSettle();
    GoRouter.of(t.element(find.byType(Scaffold))).go('/clinical');
    await t.pumpAndSettle();
    expect(find.text('Bạn không có quyền truy cập.'), findsOneWidget);
  });
  testWidgets('unassigned user and denied deep link', (t) async {
    await launch(t, FakeRoles()..rows = []);
    await t.pumpAndSettle();
    expect(find.textContaining('chưa được cấp quyền'), findsOneWidget);
    GoRouter.of(t.element(find.byType(Scaffold))).go('/members');
    await t.pumpAndSettle();
    expect(find.text('Bạn không có quyền truy cập.'), findsOneWidget);
  });
  testWidgets('loading and retry after failure', (t) async {
    final repo = FakeRoles()..pending = Completer();
    await launch(t, repo);
    await t.pump(const Duration(seconds: 1));
    expect(find.byType(LinearProgressIndicator), findsOneWidget);
    repo.pending!.completeError(AuthFailure.server);
    await t.pumpAndSettle();
    expect(find.textContaining('Không tải được quyền'), findsOneWidget);
    repo.pending = null;
    await tap(t, 'Cập nhật quyền');
    expect(find.text('Quản lý thành viên'), findsOneWidget);
  });
  testWidgets('role and clinic selection, revoked access, logout cleanup', (
    t,
  ) async {
    final repo = FakeRoles();
    final c = await launch(t, repo);
    await t.pumpAndSettle();
    final actions = c.read(accessProvider.notifier);
    actions.select('a', Role.patient);
    await t.pumpAndSettle();
    expect(find.text('Quản lý thành viên'), findsNothing);
    actions.select('b');
    await t.pumpAndSettle();
    expect(c.read(accessProvider).requireValue.role, Role.doctor);
    actions.select('a', Role.admin);
    await t.pumpAndSettle();
    await tap(t, 'Quản lý thành viên');
    expect(find.text('Sample'), findsOneWidget);
    repo.rows = [];
    await actions.refresh();
    await t.pumpAndSettle();
    expect(find.text('Bạn không có quyền truy cập.'), findsOneWidget);
    await tap(t, 'Về trang chủ');
    await tap(t, 'Đăng xuất');
    expect(c.read(accessProvider).requireValue.clinics, isEmpty);
  });
  testWidgets('admin confirms grant and revoke', (t) async {
    final repo = FakeRoles();
    await launch(t, repo);
    await t.pumpAndSettle();
    await tap(t, 'Quản lý thành viên');
    await tap(t, 'Sample');
    for (final active in [true, false]) {
      await tap(t, 'Trợ thủ');
      expect(repo.roles.contains('ASSISTANT'), !active);
      await tap(t, 'Xác nhận');
      expect(repo.roles.contains('ASSISTANT'), active);
    }
  });
}
