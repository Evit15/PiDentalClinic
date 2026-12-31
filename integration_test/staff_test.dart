import 'dart:convert';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:integration_test/integration_test.dart';
import 'package:pi_dental_clinic/features/auth/data/profile_api.dart';

import 'emulator.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('Web activation and suspension reach Android', (tester) async {
    final auth = await connectTestAuth();
    final client = http.Client();
    addTearDown(client.close);
    final api = ProfileApi(client, Uri.parse(testOrigin));
    final seen = <String, String>{};
    for (final (name, role) in [
      ('crossnew', null),
      ('crossadmin', 'ADMIN'),
      ('crossdoctor', 'DOCTOR'),
      ('crossdesk', 'RECEPTIONIST'),
      ('crosspending', null),
      ('crosspaused', null),
      ('crossdoctor', 'DOCTOR'),
    ]) {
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
      final profile = await api.request(
        auth.currentUser!.getIdToken,
        'GET',
        'auth/me',
      ) as Map;
      expect(profile['email'], '$name@example.test');
      final id = profile['id'] as String;
      expect(seen.putIfAbsent(name, () => id), id);
      final memberships = profile['memberships'] as List;
      expect(
        memberships.expand((m) => m['roles'] as List).toList(),
        role == null ? isEmpty : equals([role]),
      );
      await auth.signOut();
      expect(auth.currentUser, isNull);
    }
    expect(seen.values.toSet(), hasLength(6));
    debugPrint('PI_STAFF_OK');
  });
}
