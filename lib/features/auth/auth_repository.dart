typedef Profile = ({String email, String? displayName});

enum AuthFailure {
  rateLimited,
  network,
  server,
  session,
  forbidden,
  login,
  logout,
  conflict,
  invalid,
  missing,
}

abstract interface class AuthRepository {
  Future<Profile?> restore();
  Future<Profile?> signIn();
  Future<void> signOut();
  Future<Object?> request(
    String method,
    String path, [
    Map<String, Object?>? data,
  ]);
}
