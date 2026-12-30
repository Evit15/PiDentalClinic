import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../auth/auth_repository.dart';
import '../auth/session.dart';

enum Role {
  admin('Quản trị phòng khám'),
  doctor('Bác sĩ'),
  receptionist('Lễ tân'),
  assistant('Trợ thủ'),
  patient('Bệnh nhân');

  const Role(this.label);
  final String label;
  String get code => name.toUpperCase();
  static Role parse(String code) => values.firstWhere((r) => r.code == code);
}

typedef Json = Map<String, dynamic>;
List<Role> parseRoles(Json row) =>
    (row['roles'] as List).cast<String>().map(Role.parse).toList();

class Membership {
  Membership(this.id, this.name, this.roles);
  final String id, name;
  final List<Role> roles;
  static List<Membership> parse(List rows) => [
    for (final Json m in rows)
      if (m['status'] == 'ACTIVE')
        Membership(m['clinic']['id'], m['clinic']['name'], parseRoles(m)),
  ];
}

class Access {
  const Access(this.clinics, this.clinic, this.role);
  final List<Membership> clinics;
  final Membership? clinic;
  final Role? role;
  bool get admin => role == Role.admin && clinic != null;
  static const empty = Access([], null, null);
  factory Access.select(List<Membership> clinics, [String? id, Role? role]) {
    final clinic =
        clinics.where((c) => c.id == id).firstOrNull ?? clinics.firstOrNull;
    return Access(
      clinics,
      clinic,
      clinic?.roles.contains(role) == true ? role : clinic?.roles.firstOrNull,
    );
  }
}

abstract interface class RoleRepository {
  Future<List<Membership>> memberships();
  Future<Json> members(
    String clinic,
    String search,
    int page, {
    bool audit = false,
  });
  Future<Json> details(String clinic, String member);
  Future<void> change(
    String clinic,
    String method,
    String path,
    Map<String, String>? body,
  );
}

class RestRoles implements RoleRepository {
  RestRoles(this.auth);
  final AuthRepository auth;
  @override
  Future<List<Membership>> memberships() async =>
      Membership.parse(await auth.request('GET', 'clinics') as List);
  @override
  Future<Json> members(
    String clinic,
    String search,
    int page, {
    bool audit = false,
  }) async {
    final path = audit
        ? 'role-audit-logs?page=$page'
        : 'members?page=$page&search=${Uri.encodeQueryComponent(search)}';
    return await auth.request('GET', 'clinics/$clinic/$path') as Json;
  }

  @override
  Future<Json> details(String clinic, String member) async =>
      await auth.request('GET', 'clinics/$clinic/members/$member') as Json;
  @override
  Future<void> change(
    String clinic,
    String method,
    String path,
    Map<String, String>? body,
  ) async {
    await auth.request(method, 'clinics/$clinic/members$path', body);
  }
}

final rolesProvider = Provider<RoleRepository>(
  (ref) => RestRoles(ref.watch(repositoryProvider)),
);
final accessProvider = AsyncNotifierProvider<Authorization, Access>(
  Authorization.new,
  retry: (_, _) => null,
);

class Authorization extends AsyncNotifier<Access> {
  int generation = 0;
  @override
  Future<Access> build() async {
    generation++;
    if (ref.watch(sessionProvider).value == null) return Access.empty;
    return load(ref.watch(rolesProvider));
  }

  Future<Access> load(RoleRepository repo, [Access? current]) async {
    final currentGeneration = generation;
    try {
      final clinics = await repo.memberships();
      return Access.select(clinics, current?.clinic?.id, current?.role);
    } on AuthFailure catch (e) {
      if (ref.mounted &&
          currentGeneration == generation &&
          (e == AuthFailure.session || e == AuthFailure.forbidden)) {
        await ref.read(sessionProvider.notifier).signOut();
      }
      rethrow;
    }
  }

  void select(String clinic, [Role? role]) {
    state = AsyncData(Access.select(state.requireValue.clinics, clinic, role));
  }

  Future<void> refresh() async {
    final request = ++generation;
    final old = state.value;
    final next = await AsyncValue.guard(
      () => load(ref.read(rolesProvider), old),
    );
    if (ref.mounted && request == generation) state = next;
  }
}
