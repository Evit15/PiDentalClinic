import 'dart:convert';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:integration_test/integration_test.dart';
import 'package:pi_dental_clinic/features/auth/data/profile_api.dart';
import 'package:uuid/uuid.dart';

import 'emulator.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('Web booking to Android consultation to Web settlement', (
    tester,
  ) async {
    final auth = await connectTestAuth();
    final client = http.Client();
    addTearDown(client.close);
    final api = ProfileApi(client, Uri.parse(testOrigin));
    Future<Object?> call(String path, [Map<String, Object?>? body]) =>
        api.request(
          auth.currentUser!.getIdToken,
          body == null ? 'GET' : 'POST',
          path,
          body,
        );
    final ids = <String>{};
    Future<String> login(String name, String? role) async {
      await auth.signOut();
      await auth.signInWithCredential(
        GoogleAuthProvider.credential(
          idToken: jsonEncode({
            'sub': name,
            'name': name,
            'email': '$name@example.test',
            'email_verified': true,
          }),
        ),
      );
      final profile = await call('auth/me') as Map;
      expect(ids.add(profile['id'] as String), isTrue);
      final memberships = profile['memberships'] as List;
      if (role == null) {
        expect(memberships, isEmpty);
        return '';
      }
      expect(memberships.single['roles'], [role]);
      return memberships.single['clinic']['id'] as String;
    }

    Future<Map> until(String path, bool Function(Map) ready) async {
      for (var i = 0; i < 65; i++) {
        final row = await call(path) as Map;
        if (ready(row)) return row;
        await tester.runAsync(
          () => Future<void>.delayed(const Duration(seconds: 1)),
        );
      }
      fail('Missing Web transition');
    }

    await login('paritypatient', null);
    final rows = (await call('me/appointments') as Map)['items'] as List;
    expect(rows, hasLength(1));
    final id = rows.single['id'] as String;
    final patient = rows.single['patientId'] as String;
    debugPrint('PI_PARITY_READ');
    await until(
      'me/appointments/detail/$id',
      (r) => r['status'] == 'CHECKED_IN',
    );
    final clinic = await login('paritydoctor', 'DOCTOR');
    final path = 'clinics/$clinic/appointments';
    final detail = await call('$path/detail/$id') as Map;
    expect(detail['patientId'], patient);
    await call('$path/$id/start', {
      'submissionId': const Uuid().v4(),
      'version': detail['version'],
    });
    debugPrint('PI_PARITY_STARTED');
    final same = await login('paritydesk', 'RECEPTIONIST');
    expect(same, clinic);
    final finance = 'clinics/$clinic/finance/$patient';
    for (var i = 0; i < 65; i++) {
      final ledger = await call('$finance/history') as List;
      if (ledger.isNotEmpty) {
        expect(ledger, hasLength(1));
        expect(ledger.single['amount'], '150000');
        final balance = await call(finance) as Map;
        expect(balance['outstanding'], '0');
        expect(balance['deposit'], '0');
        expect((await call('$path/detail/$id') as Map)['status'], 'COMPLETED');
        break;
      }
      if (i == 64) fail('Missing settlement');
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(seconds: 1)),
      );
    }
    await auth.signOut();
    debugPrint('PI_PARITY_OK');
  });
}
