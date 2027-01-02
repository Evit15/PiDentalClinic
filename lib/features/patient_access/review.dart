import 'package:pi_dental_clinic/brand/layout.dart';
import 'package:material_ui/material_ui.dart';

import '../roles/roles.dart';
import 'access.dart';

typedef ActionHandler = Future<bool> Function(
  String path,
  Json? body,
  String label,
);

class Review extends StatefulWidget {
  const Review(this.request, this.clinic, this.repo, this.act, {super.key});
  final PatientLinkRequest request;
  final String clinic;
  final PatientAccessRepository repo;
  final ActionHandler act;
  @override
  State<Review> createState() => _ReviewState();
}

class _ReviewState extends State<Review> {
  final checks = <String>{};
  final cccd = TextEditingController();
  late final search = TextEditingController(
    text: widget.request.data['fullName'],
  );
  List<Json> matches = [];
  String? selected, error;
  bool loading = false;
  @override
  void dispose() {
    cccd.dispose();
    search.dispose();
    super.dispose();
  }

  Future<void> find() async {
    setState(() {
      loading = true;
      selected = null;
      checks.clear();
      matches = [];
      error = null;
    });
    try {
      final page = await widget.repo.get(
        'clinics/${widget.clinic}/patients?status=ACTIVE&search=${Uri.encodeQueryComponent(search.text.trim())}',
      );
      if (!mounted) return;
      matches = (page['items'] as List).cast<Json>();
      if (matches.isEmpty) error = 'Không tìm thấy bệnh nhân';
      if (page['hasMore'] == true) {
        error = 'Hãy thu hẹp tìm kiếm bằng mã bệnh nhân.';
      }
    } catch (_) {
      error = 'Không thể tìm kiếm';
    }
    if (mounted) setState(() => loading = false);
  }

  @override
  Widget build(BuildContext context) {
    final request = widget.request, r = request.relationship;
    final path = 'clinics/${widget.clinic}/$links/${request.id}';
    final requiredId = request.data['requiresCccd'] == true;
    final labels = {
      'identity': 'Đã kiểm tra bản gốc giấy tờ tùy thân của người yêu cầu',
      'patientMatch': 'Đã đối chiếu đúng bệnh nhân và mã hồ sơ',
      'relationshipCheck': 'Đã xác minh quan hệ: ${r.label}',
      if (r.legal) 'authority': 'Đã xác minh quyền đại diện hợp pháp',
      if (r.basis == 'CONSENT')
        'consent': 'Đã kiểm tra sự đồng ý của bệnh nhân',
    };
    final ready =
        selected != null &&
        checks.containsAll(labels.keys) &&
        (!requiredId || RegExp(r'^\d{12}$').hasMatch(cccd.text));
    return PiColumn(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('Tài khoản: ${request.data['requesterId']}'),
        Text(
          "${request.data['birthDate']?.substring(0, 10)} · ${request.data['phone']}",
        ),
        if (request.data['note'] != null)
          Text(
            request.data['note'] == 'NO_CHILD_ID'
                ? 'Trẻ chưa có CCCD'
                : 'Dùng chung điện thoại',
          ),
        TextField(
          controller: search,
          decoration: const InputDecoration(labelText: 'Tên hoặc mã bệnh nhân'),
        ),
        OutlinedButton(
          onPressed: loading ? null : find,
          child: const Text('Tìm hồ sơ'),
        ),
        if (loading) const LinearProgressIndicator(),
        if (error != null) Text(error!),
        for (final p in matches)
          ListTile(
            selected: p['id'] == selected,
            leading: Icon(
              p['id'] == selected ? Icons.check_circle : Icons.circle_outlined,
            ),
            title: Text("${p['fullName']} · ${p['patientCode']}"),
            subtitle: Text(p['dateOfBirth'] ?? 'Chưa có ngày sinh'),
            onTap: () => setState(() {
              selected = p['id'];
              checks.clear();
              cccd.clear();
            }),
          ),
        if (selected != null) ...[
          const Text('Xác minh trực tiếp tại phòng khám'),
          if (requiredId)
            TextField(
              controller: cccd,
              obscureText: true,
              enableSuggestions: false,
              autocorrect: false,
              decoration: const InputDecoration(
                labelText: 'Đối chiếu CCCD trên bản gốc',
              ),
              onChanged: (_) => setState(() {}),
            ),
          for (final e in labels.entries)
            CheckboxListTile(
              value: checks.contains(e.key),
              title: Text(e.value),
              onChanged: (v) => setState(() {
                if (v!) {
                  checks.add(e.key);
                } else {
                  checks.remove(e.key);
                }
              }),
            ),
          CheckboxListTile(
            value: checks.contains('appointments'),
            title: const Text('Đã xác minh quyền xem và đặt lịch khám'),
            onChanged: (v) => setState(() {
              if (v!) {
                checks.add('appointments');
              } else {
                checks.remove('appointments');
                checks.remove('manageAppointments');
              }
            }),
          ),
          if (checks.contains('appointments'))
            CheckboxListTile(
              value: checks.contains('manageAppointments'),
              title: const Text('Đã xác minh quyền hủy và đổi lịch hẹn'),
              onChanged: (v) => setState(() {
                if (v!) {
                  checks.add('manageAppointments');
                } else {
                  checks.remove('manageAppointments');
                }
              }),
            ),
        ],
        FilledButton(
          onPressed: !ready
              ? null
              : () => widget.act('$path/approve', {
                  'patientId': selected,
                  if (checks.contains('appointments')) 'appointments': true,
                  if (checks.contains('manageAppointments'))
                    'manageAppointments': true,
                  'method': 'IN_PERSON',
                  'relationship': r.code,
                  'basis': r.basis,
                  for (final k in [
                    'identity',
                    'patientMatch',
                    'relationshipCheck',
                    'authority',
                    'consent',
                  ])
                    k: checks.contains(k) ? 'VERIFIED' : 'NOT_APPLICABLE',
                  if (requiredId) 'cccd': cccd.text,
                }, 'Phê duyệt'),
          child: const Text('Phê duyệt'),
        ),
        for (final e in const {
          'IDENTITY': 'Yêu cầu bổ sung giấy tờ tùy thân',
          'AUTHORITY': 'Yêu cầu bổ sung giấy tờ ủy quyền',
        }.entries)
          TextButton(
            onPressed: () =>
                widget.act('$path/question', {'question': e.key}, e.value),
            child: Text(e.value),
          ),
        for (final e in const {
          'NO_AUTHORITY': 'Từ chối vì thiếu thẩm quyền',
          'INSUFFICIENT_EVIDENCE': 'Từ chối vì thiếu giấy tờ',
        }.entries)
          TextButton(
            onPressed: () =>
                widget.act('$path/reject', {'reason': e.key}, e.value),
            child: Text(e.value),
          ),
      ],
    );
  }
}

class Trail extends StatefulWidget {
  const Trail(this.repo, this.path, {super.key});
  final PatientAccessRepository repo;
  final String path;
  @override
  State<Trail> createState() => _TrailState();
}

class _TrailState extends State<Trail> {
  Future<Json>? data;
  int page = 0;
  void next(int n) => setState(() {
    page = n;
    data = widget.repo.get('${widget.path}?page=$page');
  });
  @override
  Widget build(BuildContext context) {
    const labels = {
      'PATIENT_LINK_REQUEST_CREATED': 'Gửi yêu cầu',
      'PATIENT_LINK_REQUEST_APPROVED': 'Phê duyệt',
      'PATIENT_LINK_REQUEST_REJECTED': 'Từ chối',
      'PATIENT_LINK_REQUEST_RESPONDED': 'Phản hồi',
      'PATIENT_LINK_REQUEST_INFO_REQUESTED': 'Yêu cầu bổ sung',
      'PATIENT_LINK_REQUEST_CANCELLED': 'Hủy yêu cầu',
      'PATIENT_LINK_REQUEST_EXPIRED': 'Hết hạn',
      'PATIENT_ACCESS_GRANTED': 'Cấp quyền',
      'PATIENT_ACCESS_REVOKED': 'Thu hồi quyền',
      'PATIENT_ACCESS_RELINQUISHED': 'Từ bỏ quyền',
    };
    return PiColumn(
      children: [
        TextButton(
          onPressed: () => next(1),
          child: const Text('Lịch sử xét duyệt'),
        ),
        if (data != null)
          FutureBuilder<Json>(
            future: data,
            builder: (context, snapshot) {
              if (snapshot.hasError) return const Text('Không thể tải lịch sử');
              if (snapshot.connectionState != ConnectionState.done) {
                return const LinearProgressIndicator();
              }
              final row = snapshot.requireData;
              return PiColumn(
                children: [
                  for (final Json e in row['items'])
                    ListTile(
                      title: Text(labels[e['action']] ?? 'Thay đổi'),
                      subtitle: Text("${e['occurredAt']} · ${e['actorId']}"),
                    ),
                  if (page > 1)
                    TextButton(
                      onPressed: () => next(page - 1),
                      child: const Text('Trang trước'),
                    ),
                  if (row['hasMore'])
                    TextButton(
                      onPressed: () => next(page + 1),
                      child: const Text('Trang sau'),
                    ),
                ],
              );
            },
          ),
      ],
    );
  }
}
