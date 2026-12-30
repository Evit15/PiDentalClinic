import '../roles/roles.dart';

const fields = {
  'conditions': 'Bệnh lý liên quan',
  'history': 'Tiền sử y khoa và nha khoa',
  'medication': 'Thuốc đang dùng',
  'precautions': 'Lưu ý khi khám',
  'historyNotes': 'Ghi chú tiền sử',
  'complaint': 'Lý do đến khám',
  'illness': 'Bệnh sử hiện tại',
  'extraoral': 'Khám ngoài miệng',
  'intraoral': 'Khám trong miệng',
  'dental': 'Nhận xét răng',
  'periodontal': 'Quan sát nha chu',
  'assessment': 'Đánh giá lâm sàng',
  'recommendations': 'Khuyến nghị',
  'followUp': 'Theo dõi',
  'notes': 'Ghi chú khác',
};
const modes = {
  'PERMANENT': 'Răng vĩnh viễn',
  'PRIMARY': 'Răng sữa',
  'MIXED': 'Bộ răng hỗn hợp',
};
const allergyOptions = {
  'UNKNOWN': 'Chưa xác định',
  'NONE': 'Không ghi nhận dị ứng',
  'KNOWN': 'Có dị ứng',
};
const kinds = {
  'NOT_ASSESSED': 'Chưa đánh giá',
  'SOUND': 'Lành mạnh',
  'CARIES': 'Sâu răng',
  'MISSING': 'Mất răng',
  'RESTORATION_PRESENT': 'Có phục hồi',
  'CROWN_PRESENT': 'Có mão',
  'ROOT_CANAL_TREATED': 'Đã điều trị tủy',
  'IMPLANT_PRESENT': 'Có implant',
  'FRACTURE': 'Nứt / gãy',
  'MOBILITY': 'Lung lay',
  'IMPACTED': 'Mọc ngầm',
  'OTHER': 'Khác',
};
const surfaces = {
  'MESIAL': 'Gần',
  'DISTAL': 'Xa',
  'OCCLUSAL': 'Nhai',
  'INCISAL': 'Cắn',
  'BUCCAL': 'Má / môi',
  'LINGUAL': 'Lưỡi / khẩu cái',
};

List<List<int>> arches(String mode) => [
  for (final start in [if (mode != 'PRIMARY') 1, if (mode != 'PERMANENT') 5])
    for (final left in [start, start + 3])
      [
        for (int n = start == 1 ? 8 : 5; n > 0; n--) left * 10 + n,
        for (int n = 1; n <= (start == 1 ? 8 : 5); n++)
          (left == start ? left + 1 : left - 1) * 10 + n,
      ],
];

class RecordData {
  RecordData(Json data)
    : procedures = ((data['procedures'] ?? []) as List).cast<Json>(),
      doctor = data['performingDoctor'] ?? 'Bác sĩ',
      id = data['id'],
      signed = data['status'] == 'SIGNED',
      signedAt = data['signedAt'],
      author = data['authorId'],
      addenda = (data['addenda'] as List).cast<Json>(),
      draft = {
        for (final k in [
          ...fields.keys,
          'dentition',
          'version',
          'allergyStatus',
          'allergyConfirmed',
        ])
          k: data[k],
        for (final k in ['findings', 'diagnoses', 'allergies'])
          k: [for (final Json row in data[k]) Json.of(row)],
      };
  final String id, author;
  final String? signedAt;
  final bool signed;
  final List<Json> addenda, procedures;
  final String doctor;
  String diagnosisId(Json d) => "$id:${d['position']}";
  bool get unresolved =>
      procedures.any((p) => ['DRAFT', 'IN_PROGRESS'].contains(p['status']));
  final Json draft;
  List<Json> rows(String key) => draft[key] as List<Json>;
  String? validate({bool signing = false}) {
    final known = draft['allergyStatus'] == 'KNOWN';
    if (rows('allergies').isNotEmpty && !known) {
      return 'Hãy kiểm tra lại danh sách dị ứng.';
    }
    for (final entry in {
      'allergies': 'substance',
      'diagnoses': 'description',
    }.entries) {
      if (rows(entry.key).any((r) => (r[entry.value] ?? '').trim().isEmpty)) {
        return 'Nhập chất gây dị ứng hoặc chẩn đoán còn trống.';
      }
    }
    final teeth = arches(draft['dentition']).expand((a) => a).toSet();
    for (final r in [...rows('findings'), ...rows('diagnoses')]) {
      if (r['tooth'] != null && !teeth.contains(r['tooth'])) {
        return 'Răng không thuộc bộ răng đã chọn.';
      }
    }
    if (signing &&
        (draft['allergyConfirmed'] != true ||
            known && rows('allergies').isEmpty ||
            rows('diagnoses').isEmpty ||
            [
              'complaint',
              'assessment',
            ].any((k) => (draft[k] ?? '').trim().isEmpty))) {
      return 'Cần xác nhận dị ứng, lý do đến khám, đánh giá và chẩn đoán chính.';
    }
    return null;
  }
}
