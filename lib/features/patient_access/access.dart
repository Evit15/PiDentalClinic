import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../auth/auth_repository.dart';
import '../auth/session.dart';
import '../roles/roles.dart';

const links = 'patient-link-requests';
const linkTitle = 'Liên kết hồ sơ bệnh nhân';
const historyTitle = 'Yêu cầu liên kết';
const personalTitle = 'Hồ sơ của tôi';

enum Relationship {
  self('SELF', 'Bản thân', 'IDENTITY'),
  parent('PARENT', 'Cha/Mẹ', 'PARENTAL_AUTHORITY'),
  guardian('LEGAL_GUARDIAN', 'Người giám hộ hợp pháp', 'GUARDIANSHIP'),
  spouse('SPOUSE', 'Vợ/Chồng', 'CONSENT'),
  other('OTHER_AUTHORIZED_PERSON', 'Người được ủy quyền khác', 'CONSENT');

  const Relationship(this.code, this.label, this.basis);
  final String code, label, basis;
  static Relationship parse(String value) =>
      values.firstWhere((r) => r.code == value);
  bool get legal => this == parent || this == guardian;
}

enum RequestStatus {
  pending('PENDING', 'Đang chờ duyệt'),
  info('NEEDS_INFO', 'Cần bổ sung'),
  approved('APPROVED', 'Đã phê duyệt'),
  rejected('REJECTED', 'Đã từ chối'),
  cancelled('CANCELLED', 'Đã hủy'),
  expired('EXPIRED', 'Đã hết hạn');

  const RequestStatus(this.code, this.label);
  final String code, label;
  static RequestStatus parse(String value) =>
      values.firstWhere((s) => s.code == value);
}

class PatientLinkRequest {
  PatientLinkRequest(this.data)
    : id = data['id'],
      relationship = Relationship.parse(data['relationship']),
      status = RequestStatus.parse(data['status']);
  final Json data;
  final String id;
  final Relationship relationship;
  final RequestStatus status;
}

class PatientAccess {
  PatientAccess(Json data)
    : id = data['id'],
      clinicId = data['clinicId'],
      patientId = data['patientId'],
      clinic = data['clinic']['name'],
      name = data['patient']['fullName'],
      code = data['patient']['patientCode'],
      birth = data['patient']['dateOfBirth'],
      relationship = Relationship.parse(data['relationship']);
  final String id, clinicId, patientId, clinic, name, code;
  final String? birth;
  final Relationship relationship;
}

abstract interface class PatientAccessRepository {
  Future<Json> get(String path);
  Future<void> post(String path, [Json? body]);
}

class RestAccess implements PatientAccessRepository {
  RestAccess(this.auth);
  final AuthRepository auth;
  @override
  Future<Json> get(String path) async =>
      await auth.request('GET', path) as Json;
  @override
  Future<void> post(String path, [Json? body]) async {
    await auth.request('POST', path, body);
  }
}

final linkProvider = Provider<PatientAccessRepository>(
  (ref) => RestAccess(ref.watch(repositoryProvider)),
);
