import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../auth/auth_repository.dart';
import '../../auth/session.dart';
import '../../roles/roles.dart';
import '../domain/booking.dart';

final appointmentsProvider = Provider.autoDispose
    .family<AppointmentRepository, String?>(
      (ref, id) => RestAppointments(ref.watch(repositoryProvider), id),
    );

abstract interface class AppointmentRepository {
  Future<Json> post(String path, Json data);
  Future<Json> get(String path);
  Future<Appointment> reserve(Json data);
}

class RestAppointments implements AppointmentRepository {
  RestAppointments(this.auth, String? clinic)
    : base = clinic == null
          ? 'me/appointments'
          : 'clinics/$clinic/appointments';
  final AuthRepository auth;
  final String base;
  @override
  Future<Json> post(String path, Json data) async =>
      await auth.request('POST', '$base/$path', data) as Json;
  @override
  Future<Json> get(String path) async =>
      await auth.request('GET', '$base$path') as Json;
  @override
  Future<Appointment> reserve(Json data) async =>
      Appointment(await auth.request('POST', base, data) as Json);
}
