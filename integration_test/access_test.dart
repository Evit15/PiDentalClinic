import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:http/http.dart' as http;
import 'package:integration_test/integration_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pi_dental_clinic/app/clinic_app.dart';
import 'package:pi_dental_clinic/features/auth/auth_repository.dart';
import 'package:pi_dental_clinic/features/auth/data/profile_api.dart';
import 'package:pi_dental_clinic/features/auth/session.dart';

import 'auth_emulator_test.dart' show EmulatorRepository;
import 'emulator.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('Isolated linking workflows', (t) async {
    final auth = await connectTestAuth();
    await auth.signOut();
    final client = http.Client();
    addTearDown(client.close);
    final repo = EmulatorRepository(ProfileApi(client, Uri.parse(testOrigin)));
    await t.pumpWidget(
      ProviderScope(
        overrides: [repositoryProvider.overrideWithValue(repo)],
        child: const ClinicApp(),
      ),
    );

    const login = 'Đăng nhập bằng Google';
    Future<void> settle() async {
      await t.pumpAndSettle(
        const Duration(milliseconds: 100),
        EnginePhase.sendSemanticsUpdate,
        const Duration(seconds: 18),
      );
    }

    Future<void> wait(Finder f) async {
      for (var i = 0; i < 120; i++) {
        await t.pump(const Duration(milliseconds: 100));
        if (f.evaluate().isNotEmpty) {
          await settle();
          return;
        }
      }
      fail('Expected patient workflow state missing');
    }

    Future<void> tap(Finder f) async {
      await wait(f);
      await t.ensureVisible(f);
      await settle();
      await t.tap(f);
      await settle();
    }

    Future<void> press(String label) => tap(find.text(label));
    Future<void> back() => tap(find.byType(BackButton));
    Future<void> signIn(String name) async {
      if (repo.identity != name && auth.currentUser != null) {
        await press('Đăng xuất');
      }
      repo.identity = name;
      await press(login);
      await wait(find.text('$name@example.test'));
    }

    const personal = 'Hồ sơ của tôi';
    const links = 'patient-link-requests';
    Future<Map> api(
      String verb,
      String path, [
      Map<String, Object?>? body,
    ]) async => await repo.request(verb, path, body) as Map;
    await signIn('receptionist');
    final c =
        (await repo.request('GET', 'clinics') as List).first['clinic']['id'];
    final staff = 'clinics/$c';
    final ids = <String>[];
    for (final name in ['Android Adult', 'Android Child', 'Android Other']) {
      ids.add((await api('POST', '$staff/patients', {'fullName': name}))['id']);
    }
    final requests = <String>[];
    await signIn('family');
    for (final name in ['Android Adult', 'Android Child', 'Android Other']) {
      final row = await api('POST', links, {
        'clinicCode': 'primary',
        'fullName': name,
        'birthDate': '2001-01-01',
        'phone': '0900000002',
        'relationship': name == 'Android Child' ? 'PARENT' : 'SELF',
        'acknowledged': true,
      });
      expect(row['status'], 'PENDING');
      requests.add(row['id']);
    }
    Future<void> denied(int i) async => expectLater(
      repo.request('GET', 'me/patients/$c/${ids[i]}'),
      throwsA(AuthFailure.forbidden),
    );
    await denied(0);
    Future<void> approve(int i) async {
      final path = '$staff/$links/${requests[i]}';
      expect((await api('GET', path))['status'], 'PENDING');
      await api('POST', '$path/approve', {
        'patientId': ids[i],
        'relationship': i == 0 ? 'SELF' : 'PARENT',
        'method': 'IN_PERSON',
        'basis': i == 0 ? 'IDENTITY' : 'PARENTAL_AUTHORITY',
        'identity': 'VERIFIED',
        'patientMatch': 'VERIFIED',
        'relationshipCheck': 'VERIFIED',
        'authority': i == 0 ? 'NOT_APPLICABLE' : 'VERIFIED',
        'consent': 'NOT_APPLICABLE',
      });
    }

    await signIn('receptionist');
    await press('Yêu cầu liên kết');
    await tap(find.textContaining('Android Adult ·').first);
    await press('Từ chối vì thiếu giấy tờ');
    await wait(find.text('Từ chối vì thiếu giấy tờ?'));
    await press('Quay lại');
    await back();
    await approve(0);
    await signIn('family');
    await press(personal);
    await wait(find.text('Hồ sơ · Android Adult'));
    await press('Liên kết hồ sơ bệnh nhân');
    await wait(find.text('Gửi yêu cầu'));
    expect(find.byType(TextFormField), findsWidgets);
    await press('Quay lại');
    await press('Android Adult');
    await wait(find.text('Hồ sơ · Android Adult'));
    await back();
    await signIn('admin');
    await approve(1);
    await api('POST', '$staff/$links/${requests[2]}/reject', {
      'reason': 'NO_AUTHORITY',
    });
    await signIn('family');
    expect((await api('GET', '$links/${requests[2]}'))['status'], 'REJECTED');
    await denied(2);
    await press(personal);
    await press('Android Child');
    await wait(find.text('Hồ sơ · Android Child'));
    await press('Android Adult');
    await wait(find.text('Hồ sơ · Android Adult'));
    debugPrint('PI_FAMILY_SCREEN');
    await t.runAsync(() => Future<void>.delayed(const Duration(seconds: 3)));
    await back();
    await signIn('receptionist');
    final grant = (await api(
      'GET',
      '$staff/patients/${ids.first}/access',
    ))['items'].first;
    await api('POST', "$staff/patient-access/${grant['id']}/revoke", {
      'reason': 'CORRECTION',
    });
    await signIn('family');
    await denied(0);
    await press(personal);
    await wait(find.text('Hồ sơ · Android Child'));
    expect(find.text('Android Adult'), findsNothing);
    await back();
    for (final name in ['doctor', 'outside']) {
      await signIn(name);
      if (name == 'doctor') expect(find.text('Yêu cầu liên kết'), findsNothing);
      await expectLater(
        repo.request('POST', '$staff/$links/${requests[2]}/approve', {}),
        throwsA(AuthFailure.forbidden),
      );
      await expectLater(
        repo.request('GET', '$staff/$links'),
        throwsA(AuthFailure.forbidden),
      );
      await denied(1);
    }
    await press('Đăng xuất');
    debugPrint('PI_ACCESS_OK');
  });
}
