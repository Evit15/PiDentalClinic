import 'dart:convert';

import 'package:firebase_auth/firebase_auth.dart';

import 'emulator.dart';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:integration_test/integration_test.dart';
import 'package:pi_dental_clinic/app/clinic_app.dart';
import 'package:pi_dental_clinic/features/auth/auth_repository.dart';
import 'package:pi_dental_clinic/features/auth/data/firebase_auth_repository.dart';
import 'package:pi_dental_clinic/features/auth/data/profile_api.dart';
import 'package:pi_dental_clinic/features/auth/session.dart';

// Only replace the native chooser. Firebase issues the token and the normal
// repository restores, verifies and signs out the resulting session.
class EmulatorRepository extends FirebaseAuthRepository {
  EmulatorRepository(super.api);
  String identity = 'patient';

  @override
  Future<Profile?> signIn() async {
    final claims = jsonEncode({
      'sub': identity,
      'email': '$identity@example.invalid',
      'email_verified': true,
      'name': identity,
    });
    await FirebaseAuth.instance.signInWithCredential(
      GoogleAuthProvider.credential(idToken: claims),
    );
    return restore();
  }
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('Google fixture, cold restart, logout and account switch', (
    tester,
  ) async {
    final auth = await connectTestAuth();
    final returning = await auth.authStateChanges().first != null;
    final client = http.Client();
    addTearDown(client.close);
    final repo = EmulatorRepository(ProfileApi(client, Uri.parse(testOrigin)));
    await tester.pumpWidget(
      ProviderScope(
        overrides: [repositoryProvider.overrideWithValue(repo)],
        child: const ClinicApp(),
      ),
    );
    Future<void> waitFor(String text) async {
      for (var i = 0; i < 150; i++) {
        await tester.pump(const Duration(milliseconds: 100));
        if (find.text(text).evaluate().isNotEmpty) return;
      }
      fail('Missing expected state: $text');
    }

    const login = 'Đăng nhập bằng Google';
    if (!returning) {
      await waitFor(login);
      await tester.tap(find.text(login));
      await waitFor('patient@example.invalid');
      expect((await auth.currentUser!.getIdToken(true))?.isNotEmpty, isTrue);
      debugPrint('PI_TEST_AUTHENTICATED');
      return;
    }
    await waitFor('patient@example.invalid');
    await tester.pumpAndSettle();
    await tester.tap(find.text('Đăng xuất'));
    await waitFor(login);
    expect(auth.currentUser, isNull);
    expect(find.text('patient@example.invalid'), findsNothing);
    repo.identity = 'doctor';
    await tester.pumpAndSettle();
    await tester.tap(find.text(login));
    await waitFor('doctor@example.invalid');
    expect(find.text('patient@example.invalid'), findsNothing);
    debugPrint('PI_TEST_SWITCHED');
  });
}
