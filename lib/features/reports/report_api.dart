import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../auth/auth_repository.dart';
import '../auth/session.dart';
import '../roles/roles.dart';

class ReportPeriod {
  const ReportPeriod(this.period, {this.from, this.to, this.weekly = false});
  final String period;
  final DateTime? from, to;
  final bool weekly;
  Map<String, String> toQuery() => {
    'period': period,
    'grouping': weekly ? 'week' : 'day',
    if (period == 'custom') ...{
      'from': from!.toString().substring(0, 10),
      'to': to!.toString().substring(0, 10),
    },
  };
}

class Report {
  Report(this.fields);
  final Json fields;
  String get view => fields['view'] as String;
  static Report parse(Json data, String expected) {
    if (data['view'] != expected ||
        data['timeZone'] != 'Asia/Ho_Chi_Minh' ||
        data['from'] is! String ||
        data['to'] is! String) {
      throw const FormatException();
    }
    return Report(data);
  }
}

class ReportRepository {
  const ReportRepository(this.auth, this.clinic);
  final AuthRepository auth;
  final String clinic;
  Future<Report> fetch(
    String view,
    ReportPeriod dates,
    int page,
    String? filter,
  ) async {
    final path = Uri(
      path: 'clinics/$clinic/reports',
      queryParameters: {
        'view': view,
        ...dates.toQuery(),
        if (page > 1) 'page': '$page',
        (view == 'doctors' ? 'doctorId' : 'serviceId'): ?filter,
      },
    );
    return Report.parse(
      await auth.request('GET', path.toString()) as Json,
      view,
    );
  }
}

final reportRepositoryProvider = Provider.autoDispose<ReportRepository?>((ref) {
  final access = ref.watch(accessProvider).value;
  final clinic = access?.clinic;
  if (clinic == null ||
      ![Role.admin, Role.receptionist, Role.doctor].contains(access?.role)) {
    return null;
  }
  return ReportRepository(ref.watch(repositoryProvider), clinic.id);
});
