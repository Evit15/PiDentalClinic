import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../auth/auth_repository.dart';
import '../../auth/session.dart';
import '../../roles/roles.dart';
import '../domain/schedule.dart';

final schedulesProvider = Provider.autoDispose
    .family<DoctorScheduleRepository, String>(
      (ref, id) => RestSchedules(ref.watch(repositoryProvider), id),
    );

abstract interface class DoctorScheduleRepository {
  Future<List<Doctor>> doctors();
  Future<Schedule> read(String doctor, DateTime date, {int? duration});
  Future<Settings> settings();
  Future<void> save(
    String doctor,
    int version,
    List<List<Shift>> rows, {
    DateTime? date,
    String? kind,
  });
  Future<void> configure(int version, int step);
  Future<List<Json>> audit(int page);
}

class RestSchedules implements DoctorScheduleRepository {
  RestSchedules(this.auth, String id) : base = 'clinics/$id';
  final AuthRepository auth;
  final String base;
  Future<Json> get(String path) async =>
      await auth.request('GET', '$base/$path') as Json;
  @override
  Future<List<Doctor>> doctors() async {
    final result = <Doctor>[];
    for (var page = 1; ; page++) {
      final rows =
          (await get('doctors?page=$page&pageSize=50'))['items'] as List;
      result.addAll(rows.cast<Json>().map(Doctor.new));
      if (rows.length < 50) return result;
    }
  }

  @override
  Future<Schedule> read(String doctor, DateTime date, {int? duration}) async {
    final path = duration == null
        ? 'schedule?days=7'
        : 'availability?durationMinutes=$duration';
    return Schedule(await get('doctors/$doctor/$path&date=${keyDate(date)}'));
  }

  @override
  Future<Settings> settings() async =>
      Settings(await get('scheduling-settings'));
  @override
  Future<void> configure(int version, int step) async {
    await auth.request('PATCH', '$base/scheduling-settings', {
      'version': version,
      'slotIntervalMinutes': step,
    });
  }

  @override
  Future<List<Json>> audit(int page) async =>
      ((await get('schedule-audit-logs?page=$page'))['items'] as List)
          .cast<Json>();
  @override
  Future<void> save(
    String doctor,
    int version,
    List<List<Shift>> rows, {
    DateTime? date,
    String? kind,
  }) async {
    final path = date == null
        ? 'weekly-schedule'
        : 'schedule-exceptions/${keyDate(date)}';
    final remove = date != null && kind == null;
    await auth.request(
      remove ? 'DELETE' : 'PUT',
      '$base/doctors/$doctor/$path',
      {
        'version': version,
        'kind': ?kind,
        if (!remove)
          'intervals': [
            for (var i = 0; i < rows.length; i++)
              for (final r in rows[i]) r.json(date == null ? i + 1 : null),
          ],
      },
    );
  }
}
