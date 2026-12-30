import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../auth/auth_repository.dart';
import '../../auth/session.dart';
import '../../roles/roles.dart';
import '../domain/patient.dart';

final patientRepositoryProvider = Provider.autoDispose
    .family<PatientRepository, String>(
      (ref, clinic) => PatientApi(ref.watch(repositoryProvider), clinic),
    );

class PatientApi implements PatientRepository {
  PatientApi(this.auth, String clinic) : base = 'clinics/$clinic/patients';
  final AuthRepository auth;
  final String base;

  Future<Json> request(String method, String path, [Json? data]) async =>
      await auth.request(method, '$base$path', data) as Json;
  @override
  Future<PatientPage> list(String search, int page, bool archived) async {
    final result = await request(
      'GET',
      '?page=$page&pageSize=20&status=${archived ? "ARCHIVED" : "ACTIVE"}&search=${Uri.encodeQueryComponent(search)}',
    );
    return (
      items: (result['items'] as List)
          .cast<Json>()
          .map(Patient.fromJson)
          .toList(),
      hasMore: result['hasMore'] as bool,
    );
  }

  @override
  Future<Patient> get(String id) async =>
      Patient.fromJson(await request('GET', '/$id'));
  @override
  Future<List<Json>> duplicates(Json fields) async =>
      (await auth.request('POST', '$base/check-duplicates', fields) as List)
          .cast<Json>();
  @override
  Future<Patient> save(
    Json fields, {
    Patient? current,
    bool confirmed = false,
  }) async => Patient.fromJson(
    current == null
        ? await request('POST', '', {...fields, 'confirmDuplicates': confirmed})
        : await request('PATCH', '/${current.id}', {
            ...fields,
            'version': current.version,
          }),
  );
  @override
  Future<Patient> toggle(Patient patient) async => Patient.fromJson(
    await request(
      'POST',
      '/${patient.id}/${patient.archived ? "restore" : "archive"}',
      {'version': patient.version},
    ),
  );
  @override
  Future<HistoryPage> history(String id, int page) async {
    final result = await request('GET', '/$id/audit-logs?page=$page');
    return (
      items: (result['items'] as List).cast<Json>(),
      hasMore: result['hasMore'] as bool,
    );
  }
}
