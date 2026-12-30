typedef Profile = ({String email, String? displayName});

enum AuthFailure {
  network,
  server,
  session,
  forbidden,
  login,
  logout,
  conflict,
  missing,
}

abstract interface class AuthRepository {
  Future<Profile?> restore();
  Future<Profile?> signIn();
  Future<void> signOut();
  Future<Object?> request(
    String method,
    String path, [
    Map<String, String>? data,
  ]);
}
