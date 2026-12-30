import 'package:pi_dental_clinic/features/auth/auth_repository.dart';

const profile = (email: 'test@example.invalid', displayName: 'Test');

class FakeAuth implements AuthRepository {
  @override
  Future<Object?> request(
    String method,
    String path, [
    Map<String, Object?>? data,
  ]) async => [];
  Profile? saved;
  int calls = 0;
  Future<Profile?> Function() login = () async => profile;
  @override
  Future<Profile?> restore() async => saved;
  @override
  Future<Profile?> signIn() async {
    calls++;
    return saved = await login();
  }

  @override
  Future<void> signOut() async {
    saved = null;
  }
}
