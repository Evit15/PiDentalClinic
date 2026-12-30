import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:google_sign_in/google_sign_in.dart';

import '../auth_repository.dart';
import 'profile_api.dart';

class FirebaseAuthRepository implements AuthRepository {
  FirebaseAuthRepository(this.api);
  final ProfileApi api;
  final _google = GoogleSignIn.instance;
  Future<void>? _initialized;

  @override
  Future<Object?> request(
    String method,
    String path, [
    Map<String, Object?>? data,
  ]) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) throw AuthFailure.session;
    try {
      return await api.request(user.getIdToken, method, path, data);
    } on FirebaseAuthException catch (e) {
      throw e.code == 'network-request-failed'
          ? AuthFailure.network
          : AuthFailure.session;
    }
  }

  Future<void> _init() async {
    if (Firebase.apps.isEmpty) await Firebase.initializeApp();
    await (_initialized ??= _google.initialize());
  }

  @override
  Future<Profile?> restore() => _load(false);
  @override
  Future<Profile?> signIn() => _load(true);

  Future<Profile?> _load(bool interactive) async {
    try {
      await _init();
      final auth = FirebaseAuth.instance;
      if (interactive) {
        final account = await _google.authenticate();
        final token = account.authentication.idToken;
        if (token == null) throw AuthFailure.login;
        await auth.signInWithCredential(
          GoogleAuthProvider.credential(idToken: token),
        );
      }
      final user = await auth.authStateChanges().first;
      if (user == null) return null;
      return await api.me(user.getIdToken);
    } on GoogleSignInException catch (error) {
      if (error.code == GoogleSignInExceptionCode.canceled) return null;
      throw AuthFailure.login;
    } on FirebaseAuthException catch (error) {
      if (error.code == 'network-request-failed') throw AuthFailure.network;
      if ([
        'user-disabled',
        'user-token-expired',
        'invalid-user-token',
        'user-not-found',
      ].contains(error.code)) {
        await signOut();
        throw AuthFailure.session;
      }
      throw AuthFailure.login;
    } on AuthFailure catch (error) {
      if (error == AuthFailure.session || error == AuthFailure.forbidden) {
        await signOut();
      }
      rethrow;
    } catch (_) {
      throw AuthFailure.login;
    }
  }

  @override
  Future<void> signOut() async {
    try {
      await FirebaseAuth.instance.signOut();
      await _google.signOut();
    } catch (_) {
      throw AuthFailure.logout;
    }
  }
}
