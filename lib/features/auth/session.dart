import '../notifications/push.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;

import '../../core/providers.dart';
import 'auth_repository.dart';
import 'data/firebase_auth_repository.dart';
import 'data/profile_api.dart';

final repositoryProvider = Provider<AuthRepository>((ref) {
  final client = http.Client();
  ref.onDispose(client.close);
  return FirebaseAuthRepository(
    ProfileApi(client, ref.watch(environmentProvider).origin),
  );
});
final sessionProvider = AsyncNotifierProvider<Session, Profile?>(
  Session.new,
  retry: (_, _) => null,
);

class Session extends AsyncNotifier<Profile?> {
  @override
  Future<Profile?> build() => ref.watch(repositoryProvider).restore();
  Future<void> signIn() => _run(ref.read(repositoryProvider).signIn);
  Future<void> retry() => _run(ref.read(repositoryProvider).restore);
  Future<void> signOut() => _run(() async {
    final api = ref.read(repositoryProvider);
    await syncPush(api, logout: true);
    await api.signOut();
    return null;
  });

  Future<void> _run(Future<Profile?> Function() action) async {
    if (state.isLoading) return;
    state = const AsyncLoading();
    final result = await AsyncValue.guard(action);
    if (ref.mounted) state = result;
  }
}
