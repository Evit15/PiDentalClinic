typedef Profile = ({String email, String? displayName});

enum AuthFailure { network, server, session, forbidden, login, logout }

abstract interface class AuthRepository {
  Future<Profile?> restore();
  Future<Profile?> signIn();
  Future<void> signOut();
}
