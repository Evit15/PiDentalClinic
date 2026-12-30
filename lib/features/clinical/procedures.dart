import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../roles/roles.dart';
import '../services/data/service_repository.dart';
import '../services/domain/catalog.dart';
import 'chart.dart';
import 'record.dart';

const states = {
  'DRAFT': 'Bản nháp',
  'IN_PROGRESS': 'Đang thực hiện',
  'COMPLETED': 'Đã thực hiện',
  'CANCELLED': 'Đã hủy',
};
const reasons = {
  'PATIENT_DECLINED': 'Bệnh nhân từ chối',
  'CLINICAL_DECISION': 'Quyết định lâm sàng',
  'DOCUMENTATION_ERROR': 'Nhập nhầm',
  'OTHER': 'Khác',
};
const actions = {
  'CREATE': 'Lưu thủ thuật',
  'RECORD': 'Ghi nhận đã thực hiện',
  'START': 'Bắt đầu thủ thuật',
  'COMPLETE': 'Hoàn tất thủ thuật',
  'CANCEL': 'Hủy thủ thuật',
  'EDIT': 'Sửa thủ thuật',
  'APPEND': 'Bổ sung',
};

class ProcedureList extends StatelessWidget {
  const ProcedureList(this.record, this.onAction, {super.key});
  final RecordData record;
  final void Function(String, Json?)? onAction;
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Text('Thủ thuật nha khoa', style: Theme.of(context).textTheme.titleLarge),
      if (record.procedures.isEmpty) const Text('Chưa có thủ thuật'),
      for (final p in record.procedures)
        Card(
          key: ValueKey(p['id']),
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  "${p['serviceCode']} · ${p['serviceName']}",
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                Text(states[p['status']]!),
                Text("Bác sĩ · ${record.doctor}"),
                for (final a in {
                  'createdAt': 'Tạo',
                  'startedAt': 'Bắt đầu',
                  'completedAt': 'Hoàn tất',
                  'cancelledAt': 'Hủy',
                }.entries)
                  if (p[a.key] != null) Text("${a.value} · ${p[a.key]}"),
                for (final Json tooth in p['teeth'])
                  Text(
                    "Răng ${tooth['tooth']} · ${(tooth['surfaces'] as List).map((v) => surfaces[v]).join(', ')}",
                  ),
                for (final d in record.rows('diagnoses'))
                  if (p['diagnosisIds'].contains(record.diagnosisId(d)))
                    Text("Chẩn đoán · ${d['description']}"),
                if (p['clinicalNotes'] != null)
                  Text("Ghi nhận · ${p['clinicalNotes']}"),
                if (p['outcomeNotes'] != null)
                  Text("Kết quả · ${p['outcomeNotes']}"),
                if (p['cancellationReason'] != null)
                  Text(
                    "${reasons[p['cancellationReason']]} · ${p['explanation'] ?? ''}",
                  ),
                ExpansionTile(
                  title: const Text('Lịch sử thủ thuật'),
                  children: [
                    for (final Json e in p['events'])
                      ListTile(
                        title: Text(
                          "${actions[e['action']]} · ${e['serviceName']}",
                        ),
                        subtitle: Text("${e['createdAt']} · v${e['version']}"),
                      ),
                  ],
                ),
                if (!record.signed && p['status'] != 'CANCELLED')
                  Wrap(
                    children: [
                      for (final op in [
                        'EDIT',
                        if (p['status'] == 'DRAFT') 'START',
                        if (p['status'] != 'COMPLETED') ...[
                          'COMPLETE',
                          'CANCEL',
                        ],
                      ])
                        TextButton(
                          onPressed: onAction == null
                              ? null
                              : () => onAction!(op, p),
                          child: Text(actions[op]!),
                        ),
                    ],
                  ),
              ],
            ),
          ),
        ),
      if (!record.signed)
        OutlinedButton(
          onPressed: onAction == null ? null : () => onAction!('CREATE', null),
          child: const Text('Thêm thủ thuật'),
        ),
      if (!record.signed && onAction == null)
        const Text('Lưu hồ sơ khám trước khi thay đổi thủ thuật.'),
    ],
  );
}

class ProcedureEditor extends StatefulWidget {
  const ProcedureEditor(
    this.record,
    this.action,
    this.row,
    this.catalog,
    this.submit,
    this.close, {
    this.planned,
    super.key,
  });
  final RecordData record;
  final String action;
  final Json? row;
  final Json? planned;
  final ServiceRepository catalog;
  final ValueChanged<Json> submit;
  final VoidCallback close;
  @override
  State<ProcedureEditor> createState() => _Editor();
}

class _Editor extends State<ProcedureEditor> {
  late final old = widget.row;
  late final draft = <String, dynamic>{
    if (old != null) ...{'procedureId': old!['id'], 'version': old!['version']},
    'encounterVersion': widget.record.draft['version'],
  };
  late final editing = ['CREATE', 'EDIT'].contains(widget.action);
  late final choose = editing && (old == null || old!['status'] == 'DRAFT');
  final teeth = <Json>[];
  final diagnoses = <String>[];
  String search = '', error = '';
  String? service;
  int page = 1;
  String submission = const Uuid().v4();
  late Future<CatalogPage<CatalogItem>> results;
  void load() => results = widget.catalog.list(false, page, search: search);
  @override
  void initState() {
    super.initState();
    if (editing) {
      final source = old ?? widget.planned;
      for (final Json t in source?['teeth'] ?? []) {
        teeth.add({
          'tooth': t['tooth'],
          'surfaces': List<String>.from(t['surfaces']),
        });
      }
      diagnoses.addAll(List<String>.from(old?['diagnosisIds'] ?? []));
      for (final Json ref in widget.planned?['diagnoses'] ?? []) {
        if (ref['encounterId'] == widget.record.id) {
          diagnoses.add(widget.record.diagnosisId(ref));
        }
      }
      draft.addAll({
        'serviceId': source?['serviceId'],
        'clinicalNotes': old?['clinicalNotes'],
        'outcomeNotes': old?['outcomeNotes'],
        'teeth': teeth,
        'diagnosisIds': diagnoses,
      });
      service = source?['serviceName'];
      if (choose) load();
    }
  }

  void change(VoidCallback fn) => setState(() {
    fn();
    submission = const Uuid().v4();
    error = '';
  });
  Widget field(String key, String label) => TextFormField(
    initialValue: draft[key],
    maxLength: 1500,
    maxLines: null,
    autocorrect: false,
    enableSuggestions: false,
    enableIMEPersonalizedLearning: false,
    decoration: InputDecoration(labelText: label, counterText: ''),
    onChanged: (v) => change(() => draft[key] = v),
  );
  void save(String action) {
    if (editing && service == null ||
        action == 'CANCEL' && draft['cancellationReason'] == null) {
      setState(() => error = editing ? 'Chọn dịch vụ' : 'Chọn lý do hủy');
      return;
    }
    widget.submit({...draft, 'action': action, 'submissionId': submission});
  }

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
    padding: const EdgeInsets.all(16),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          widget.action == 'CREATE'
              ? 'Thêm thủ thuật'
              : actions[widget.action]!,
          style: Theme.of(context).textTheme.titleLarge,
        ),
        Text(widget.record.doctor),
        if (widget.planned != null)
          const Text(
            'Kiểm tra dịch vụ và răng trước khi lưu. Liên kết với kế hoạch sau khi thực hiện.',
          ),
        if (old != null) Text(old!['serviceName']),
        if (choose) ...[
          TextField(
            maxLength: 150,
            decoration: const InputDecoration(labelText: 'Tìm dịch vụ'),
            onChanged: (v) => search = v,
          ),
          OutlinedButton(
            onPressed: () => setState(() {
              page = 1;
              load();
            }),
            child: const Text('Tìm kiếm dịch vụ'),
          ),
          FutureBuilder(
            future: results,
            builder: (context, s) {
              if (s.connectionState != ConnectionState.done) {
                return const LinearProgressIndicator();
              }
              if (s.hasError) {
                return TextButton(
                  onPressed: () => setState(() {
                    load();
                  }),
                  child: const Text('Thử lại'),
                );
              }
              final rows = s.requireData;
              return Column(
                children: [
                  if (rows.items.isEmpty)
                    const Text('Không có dịch vụ phù hợp'),
                  for (final item in rows.items.whereType<Service>())
                    if (!item.archived)
                      ListTile(
                        title: Text(item.name),
                        subtitle: Text(item.code),
                        selected: item.id == draft['serviceId'],
                        onTap: () => change(() {
                          service = item.name;
                          draft['serviceId'] = item.id;
                        }),
                      ),
                  if (page > 1)
                    TextButton(
                      onPressed: () => setState(() {
                        page--;
                        load();
                      }),
                      child: const Text('Trang trước'),
                    ),
                  if (rows.more)
                    TextButton(
                      onPressed: () => setState(() {
                        page++;
                        load();
                      }),
                      child: const Text('Trang sau'),
                    ),
                ],
              );
            },
          ),
          Text('Đã chọn · ${service ?? "—"}'),
        ],
        if (editing) ...[
          const Text('Chọn răng nếu cần · nhấn lại để bỏ chọn'),
          ToothChart(
            widget.record.draft['dentition'],
            teeth,
            (n) => change(() {
              if (!teeth.any((t) => t['tooth'] == n)) {
                teeth.add({'tooth': n, 'surfaces': <String>[]});
              } else {
                teeth.removeWhere((t) => t['tooth'] == n);
              }
            }),
          ),
          for (final t in teeth) ...[
            Text("Mặt răng ${t['tooth']}"),
            Wrap(
              children: [
                for (final e in surfaces.entries)
                  if (e.key != (t['tooth'] % 10 <= 3 ? 'OCCLUSAL' : 'INCISAL'))
                    FilterChip(
                      label: Text(e.value),
                      selected: t['surfaces'].contains(e.key),
                      onSelected: (v) => change(() {
                        if (v) {
                          t['surfaces'].add(e.key);
                        } else {
                          t['surfaces'].remove(e.key);
                        }
                      }),
                    ),
              ],
            ),
          ],
          for (final d in widget.record.rows('diagnoses'))
            CheckboxListTile(
              title: Text("Liên kết · ${d['description']}"),
              value: diagnoses.contains(widget.record.diagnosisId(d)),
              onChanged: (v) => change(() {
                final id = widget.record.diagnosisId(d);
                if (v == true) {
                  diagnoses.add(id);
                } else {
                  diagnoses.remove(id);
                }
              }),
            ),
          field('clinicalNotes', 'Ghi chú thủ thuật'),
          field('outcomeNotes', 'Kết quả thủ thuật'),
        ],
        if (widget.action == 'CANCEL') ...[
          DropdownButtonFormField<String>(
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'Lý do hủy thủ thuật'),
            items: [
              for (final e in reasons.entries)
                DropdownMenuItem(value: e.key, child: Text(e.value)),
            ],
            onChanged: (v) => change(() => draft['cancellationReason'] = v),
          ),
          field('explanation', 'Giải thích'),
        ],
        if (error.isNotEmpty) Text(error),
        FilledButton(
          onPressed: () => save(widget.action),
          child: Text(
            editing
                ? (old == null ? 'Lưu thủ thuật' : 'Lưu thay đổi')
                : 'Xác nhận thao tác',
          ),
        ),
        if (old == null)
          OutlinedButton(
            onPressed: () => save('RECORD'),
            child: const Text('Ghi nhận đã thực hiện'),
          ),
        TextButton(onPressed: widget.close, child: const Text('Trở về hồ sơ')),
      ],
    ),
  );
}
