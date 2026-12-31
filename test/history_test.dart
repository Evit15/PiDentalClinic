import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:pi_dental_clinic/features/auth/session.dart';

import 'fake_auth.dart';
import 'roles_test.dart' show FakeRoles;

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pi_dental_clinic/features/clinical/history.dart';
import 'package:pi_dental_clinic/features/appointments/data/repository.dart';
import 'package:pi_dental_clinic/features/auth/auth_repository.dart';
import 'package:pi_dental_clinic/features/roles/roles.dart';

class HistoryApi extends Fake implements AppointmentRepository {
  bool revoked = false;
  final paths = <String>[];
  @override
  Future<Json> get(String path) async {
    paths.add(path);
    if (revoked) throw AuthFailure.forbidden;
    if (path.endsWith('/plans')) return {'plans': []};
    const time = '2026-12-31T21:00:00Z';
    if (path == '/clinical/a') {
      return {
        'createdAt': time,
        'status': 'SIGNED',
        'performingDoctor': 'Test',
        'allergies': [],
        'findings': [],
        'diagnoses': [],
        'history': 'Private',
      };
    }
    return {
      'patient': 'Synthetic',
      'latestVisit': 'a',
      'doctor': 'Test',
      'visits': 1,
      'completed': 0,
      if (!path.contains('cursor')) 'next': 'more',
      'entries': [
        if (!path.contains('cursor'))
          {
            'kind': 'VISIT',
            'key': 'entry',
            'source': 'a',
            'description': 'APPOINTMENT',
            'targets': '',
            'at': time,
            'recorded': time,
            'status': 'SIGNED',
          },
      ],
    };
  }
}

void main() {
  test('History scope drops on logout, clinic switch, role loss and account change', () async {
    final auth = FakeAuth()..saved = profile;
    final roles = FakeRoles();
    final c = ProviderContainer.test(
      overrides: [
        repositoryProvider.overrideWithValue(auth),
        rolesProvider.overrideWithValue(roles),
      ],
    );
    final sub = c.listen(historyScopeProvider, (_, _) {});
    await c.read(sessionProvider.future);
    await c.read(accessProvider.future);
    expect(sub.read(), isNull);
    final access = c.read(accessProvider.notifier);
    access.select('b', Role.doctor);
    final first = sub.read()!;
    access.select('a', Role.admin);
    expect(sub.read(), isNull);
    access.select('b', Role.doctor);
    roles.rows.removeLast();
    await access.refresh();
    expect(sub.read(), isNull);
    await c.read(sessionProvider.notifier).signOut();
    expect(sub.read(), isNull);
    roles.rows = FakeRoles().rows;
    auth.login = () async =>
        (email: 'other@example.invalid', displayName: 'Other');
    await c.read(sessionProvider.notifier).signIn();
    await c.read(accessProvider.future);
    c.read(accessProvider.notifier).select('b', Role.doctor);
    expect(sub.read()!.profile, isNot(first.profile));
  });

  test('Clinic dates and historical allergy values stay distinct', () {
    expect(historyTime('2026-12-31T21:00:00Z'), '2027-01-01 04:00');
    expect(
      [
        null,
        'NONE',
        'UNKNOWN',
        'KNOWN',
      ].map((s) => allergies({'allergies': [], 'allergyStatus': s})).toSet(),
      hasLength(4),
    );
  });
  testWidgets('Loading, pagination, empty, revocation and retry', (t) async {
    final api = HistoryApi();
    await t.pumpWidget(MaterialApp(home: History(api, 'a')));
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    await t.pumpAndSettle();
    expect(find.textContaining('Private'), findsOneWidget);
    Future<void> tap(Finder f) async {
      await t.ensureVisible(f);
      await t.tap(f);
      await t.pumpAndSettle();
    }

    await tap(find.text('Trang tiếp'));
    expect(api.paths.last, contains('cursor=more'));
    expect(find.textContaining('Không có kết quả'), findsOneWidget);
    await tap(find.text('Bộ lọc'));
    await t.enterText(find.byType(TextField).at(0), '2000-01-01');
    await t.enterText(find.byType(TextField).at(1), '2099-12-31');
    await tap(find.text('Áp dụng'));
    expect(api.paths.last, contains('from=2000-01-01&through=2099-12-31'));
    expect(find.byKey(const ValueKey('entry')), findsOneWidget);
    await tap(find.widgetWithText(ActionChip, 'Chẩn đoán'));
    expect(api.paths.last, contains('kind=DIAGNOSIS'));
    await tap(find.text('Chọn răng'));
    await tap(find.text('55\n–'));
    expect(api.paths.last, contains('tooth=55'));
    await tap(find.text('Xóa bộ lọc'));
    api.revoked = true;
    await t.pump(const Duration(seconds: 31));
    await t.pumpAndSettle();
    expect(find.textContaining('Private'), findsNothing);
    expect(find.text('Synthetic'), findsNothing);
    api.revoked = false;
    await tap(find.textContaining('thử lại'));
    expect(find.textContaining('Private'), findsOneWidget);
    await t.pumpWidget(const SizedBox());
  });
}
