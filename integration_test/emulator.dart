import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';

const testOrigin = String.fromEnvironment('API_BASE_URL');

Future<FirebaseAuth> connectTestAuth() async {
  if (!kDebugMode ||
      (testOrigin != 'http://10.0.2.2:18080' &&
          testOrigin != 'http://10.0.2.2:18081')) {
    throw StateError('Run scripts/test-all.sh with its isolated debug APK');
  }
  final app = await Firebase.initializeApp();
  if (app.options.projectId != 'demo-pidental-test') {
    throw StateError('Expected isolated Firebase project');
  }
  final auth = FirebaseAuth.instance;
  await auth.useAuthEmulator('10.0.2.2', 9099);
  return auth;
}
