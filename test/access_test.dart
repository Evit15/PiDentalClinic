import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pi_dental_clinic/app/clinic_app.dart';
import 'package:pi_dental_clinic/features/auth/auth_repository.dart';
import 'package:pi_dental_clinic/features/auth/session.dart';
import 'package:pi_dental_clinic/features/patient_access/access.dart';
import 'package:pi_dental_clinic/features/patient_access/form.dart';
import 'package:pi_dental_clinic/features/patient_access/screens.dart';
import 'package:pi_dental_clinic/features/roles/roles.dart';

import 'fake_auth.dart';

Json profileRow(String name) => {
  'id': name,
  'patientId': name,
  'clinicId': 'a',
  'relationship': 'PARENT',
  'clinic': {'name': 'A'},
  'patient': {'patientCode': 'BN$name', 'fullName': name},
};

class LinkFixture extends FakeAuth {
  LinkFixture({this.role = 'PATIENT'}) {
    saved = profile;
  }
  String role;
  List<Json> patients = [profileRow('One')];
  final requests = <String>[];
  Json? sent;
  final requestRow = <String, dynamic>{
    'id': 'request-id',
    'clinic': {'name': 'A'},
    'relationship': 'PARENT',
    'status': 'PENDING',
    'fullName': 'Child',
    'requesterId': 'Account',
    'createdAt': '2026-01-01',
    'birthDate': '2012-02-29',
    'phone': '0900000001',
  };
  @override
  Future<Object?> request(
    String method,
    String path, [
    Map<String, Object?>? data,
  ]) async {
    requests.add('$method $path');
    if (path == 'clinics') {
      return [
        {
          'status': 'ACTIVE',
          'clinic': {'id': 'a', 'name': 'A'},
          'roles': [role],
        },
      ];
    }
    if (method == 'POST') {
      sent = data;
      return {};
    }
    if (path.startsWith('me/patients/a/')) {
      if (patients.isEmpty) throw AuthFailure.forbidden;
      return profileRow(path.split('/').last);
    }
    return {
      'hasMore': false,
      'items': path.contains(links)
          ? [requestRow]
          : path.contains('access?')
          ? [
              {'relationship': 'SELF', 'userId': 'Account', 'id': 'grant'},
            ]
          : path.contains('search=')
          ? [
              {'fullName': 'Child', 'patientCode': 'BN1', 'id': 'child'},
            ]
          : patients,
    };
  }
}

void main() {
  Future<void> tap(WidgetTester t, String label) async {
    final f = find.text(label).last;
    await t.ensureVisible(f);
    await t.pumpAndSettle();
    await t.tap(f);
    await t.pumpAndSettle();
  }

  Future<ProviderContainer> launch(
    WidgetTester t,
    LinkFixture f,
    String path,
  ) async {
    final c = ProviderContainer(
      overrides: [repositoryProvider.overrideWithValue(f)],
    );
    addTearDown(c.dispose);
    await t.pumpWidget(
      UncontrolledProviderScope(container: c, child: const ClinicApp()),
    );
    await t.pumpAndSettle();
    GoRouter.of(t.element(find.byType(Scaffold))).go(path);
    await t.pumpAndSettle();
    return c;
  }

  test('allowlisted models and authenticated repository', () async {
    final f = LinkFixture();
    final repo = RestAccess(f);
    final p = PatientAccess((await repo.get('me/patients'))['items'].first);
    expect(p.name, 'One');
    expect(p.relationship, Relationship.parent);
    expect(PatientLinkRequest(f.requestRow).status, RequestStatus.pending);
    for (final s in RequestStatus.values) {
      expect(RequestStatus.parse(s.code), s);
    }
    for (final r in Relationship.values) {
      expect(Relationship.parse(r.code), r);
    }
    expect(() => RequestStatus.parse('UNKNOWN'), throwsStateError);
    await repo.post('$links/request-id/cancel');
    expect(f.requests.last, 'POST $links/request-id/cancel');
  });
  testWidgets(
    'form requires acknowledgment, validates and sends once without child CCCD',
    (t) async {
      final pending = Completer<bool>();
      final submissions = <Json>[];
      await t.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: LinkForm((body) {
                submissions.add(body);
                return pending.future;
              }),
            ),
          ),
        ),
      );
      expect(
        t.widget<FilledButton>(find.byType(FilledButton)).onPressed,
        isNull,
      );
      await t.ensureVisible(find.byType(Checkbox));
      await t.tap(find.byType(Checkbox));
      await t.pumpAndSettle();
      await tap(t, 'Gửi yêu cầu');
      expect(find.text('Vui lòng nhập thông tin'), findsWidgets);
      for (final e in {
        'clinicCode': 'primary',
        'fullName': 'Child',
        'birthDate': '2016-02-29',
        'phone': '0900000001',
        'cccd': 'bad',
      }.entries) {
        await t.enterText(find.byKey(ValueKey(e.key)), e.value);
      }
      await tap(t, 'Gửi yêu cầu');
      expect(find.text('Nhập 12 chữ số'), findsOneWidget);
      await t.enterText(find.byKey(const ValueKey('cccd')), '');
      await tap(t, 'Bản thân');
      await tap(t, 'Cha/Mẹ');
      await tap(t, 'Gửi yêu cầu');
      await tap(t, 'Gửi yêu cầu');
      expect(submissions.single['relationship'], 'PARENT');
      expect(submissions.single.containsKey('cccd'), isFalse);
      pending.complete(true);
      await t.pumpAndSettle();
    },
  );
  testWidgets('single selection, switching, revoked selection and logout', (
    t,
  ) async {
    final f = LinkFixture();
    final c = await launch(t, f, '/personal');
    expect(find.text('Hồ sơ · One'), findsOneWidget);
    f.patients.add(profileRow('Two'));
    await t.tap(find.byIcon(Icons.refresh));
    await t.pumpAndSettle();
    await tap(t, 'Two');
    expect(find.text('Hồ sơ · Two'), findsOneWidget);
    await tap(t, 'One');
    expect(find.text('Hồ sơ · One'), findsOneWidget);
    f.patients.clear();
    await tap(t, 'Two');
    expect(find.text('Hồ sơ · One'), findsNothing);
    expect(find.text(linkTitle), findsOneWidget);
    await c.read(sessionProvider.notifier).signOut();
    await t.pumpAndSettle();
    expect(find.byType(AccessScreen), findsNothing);
  });
  testWidgets('own history allows confirmed cancellation', (t) async {
    final f = LinkFixture()..requestRow.remove('fullName');
    await launch(t, f, '/personal');
    await tap(t, historyTitle);
    await tap(t, 'Đang chờ duyệt');
    await tap(t, 'Hủy yêu cầu');
    await tap(t, 'Xác nhận');
    expect(f.requests, contains('POST $links/request-id/cancel'));
  });
  testWidgets('doctor cannot open approval route', (t) async {
    final f = LinkFixture(role: 'DOCTOR');
    await launch(t, f, '/reviews');
    expect(find.text('Bạn không có quyền truy cập.'), findsOneWidget);
    expect(f.requests.any((e) => e.contains(links)), isFalse);
  });
  for (final approve in [true, false]) {
    testWidgets('reception review requires evidence, approve = $approve', (
      t,
    ) async {
      final f = LinkFixture(role: 'RECEPTIONIST');
      await launch(t, f, '/reviews');
      await tap(t, 'Child · Cha/Mẹ');
      expect(
        t
            .widget<FilledButton>(
              find.widgetWithText(FilledButton, 'Phê duyệt'),
            )
            .onPressed,
        isNull,
      );
      if (approve) {
        await tap(t, 'Tìm hồ sơ');
        await tap(t, 'Child · BN1');
        for (var i = 0; i < 4; i++) {
          final box = find.byType(Checkbox).at(i);
          await t.ensureVisible(box);
          await t.pumpAndSettle();
          await t.tap(box);
          await t.pumpAndSettle();
        }
        await tap(t, 'Phê duyệt');
      } else {
        await tap(t, 'Từ chối vì thiếu giấy tờ');
      }
      await tap(t, 'Xác nhận');
      expect(f.sent?.containsKey('appointments'), isFalse);
      expect(
        f.sent?[approve ? 'authority' : 'reason'],
        approve ? 'VERIFIED' : 'INSUFFICIENT_EVIDENCE',
      );
    });
  }
  testWidgets('revocation requires confirmation and reason', (t) async {
    final f = LinkFixture(role: 'ADMIN');
    await t.pumpWidget(
      ProviderScope(
        overrides: [repositoryProvider.overrideWithValue(f)],
        child: const MaterialApp(
          home: Scaffold(body: AccessScreen(review: true, patient: 'p')),
        ),
      ),
    );
    await t.pumpAndSettle();
    await tap(t, 'Account');
    await tap(t, 'Thu hồi · Cấp nhầm');
    expect(f.sent, isNull);
    await tap(t, 'Xác nhận');
    expect(f.sent?['reason'], 'CORRECTION');
  });
}
