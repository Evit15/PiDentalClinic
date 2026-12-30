import '../../roles/roles.dart';

enum PatientStatus { active, archived }

extension PatientAccess on Access {
  bool get directory =>
      clinic != null &&
      const {
        Role.admin,
        Role.receptionist,
        Role.doctor,
        Role.assistant,
      }.contains(role);
  bool get writePatients => directory && (admin || role == Role.receptionist);
}

const labels = {
  'fullName': 'Họ và tên',
  'dateOfBirth': 'Ngày sinh',
  'gender': 'Giới tính',
  'phoneNumber': 'Số điện thoại',
  'email': 'Email',
  'address': 'Địa chỉ',
  'emergencyContactName': 'Người liên hệ khẩn cấp',
  'emergencyContactPhone': 'SĐT liên hệ khẩn cấp',
  'administrativeNotes': 'Ghi chú hành chính',
};
const genders = {'MALE': 'Nam', 'FEMALE': 'Nữ', 'OTHER': 'Khác'};
DateTime todayInClinic() {
  final d = DateTime.now().toUtc().add(const Duration(hours: 7));
  return DateTime(d.year, d.month, d.day);
}

String isoDay(DateTime date) => date.toIso8601String().substring(0, 10);
String displayDate(String date) => date.split('-').reversed.join('/');
String? validateBirth(String? date) {
  if (date == null || date.isEmpty) return null;
  final parsed = DateTime.tryParse(date);
  if (parsed == null ||
      parsed.year < 1 ||
      isoDay(parsed) != date ||
      parsed.isAfter(todayInClinic())) {
    return 'Ngày sinh không hợp lệ.';
  }
  return null;
}

int ageAt(DateTime birth, DateTime today) =>
    today.year -
    birth.year -
    ((today.month < birth.month ||
            today.month == birth.month && today.day < birth.day)
        ? 1
        : 0);

class Patient {
  Patient.fromJson(Json json)
    : id = json['id'],
      code = json['patientCode'],
      status = PatientStatus.values.byName(
        (json['status'] as String).toLowerCase(),
      ),
      version = json['version'],
      fields = {
        for (final key in labels.keys)
          if (json.containsKey(key)) key: json[key] as String?,
      };
  final String id, code;
  final PatientStatus status;
  final int? version;
  final Map<String, String?> fields;
  String get name => fields['fullName']!;
  bool get archived => status == PatientStatus.archived;
  String get statusText => archived ? 'Đã lưu trữ' : 'Đang hoạt động';
  String? get birth => fields['dateOfBirth'];
}

typedef PatientPage = ({List<Patient> items, bool hasMore});
typedef HistoryPage = ({List<Json> items, bool hasMore});

abstract interface class PatientRepository {
  Future<PatientPage> list(String search, int page, bool archived);
  Future<Patient> get(String id);
  Future<List<Json>> duplicates(Json fields);
  Future<Patient> save(Json fields, {Patient? current, bool confirmed = false});
  Future<Patient> toggle(Patient patient);
  Future<HistoryPage> history(String id, int page);
}
