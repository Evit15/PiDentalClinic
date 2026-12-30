import '../auth/auth_repository.dart';

import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../roles/roles.dart';
import '../services/data/service_repository.dart';
import '../services/domain/catalog.dart';
import 'chart.dart';
import 'record.dart';

List<Json> rows(Json row, String key) => (row[key] as List).cast<Json>();
String date(dynamic value) =>
    value == null ? '—' : value.toString().split('T').first;
String toothLabel(Json t) =>
    "${t['tooth']} ${(t['surfaces'] as List).map((v) => surfaces[v]).join(', ')}"
        .trim();
Json pick(Json row, List<String> keys) => {
  for (final k in keys)
    if (row[k] != null) k: row[k],
};
Json itemInput(Json i) => {
  ...pick(i, [
    'logicalId',
    'serviceId',
    'rationale',
    'priority',
    'quantity',
    'teeth',
    'diagnoses',
  ]),
  if (i['targetDate'] != null) 'targetDate': date(i['targetDate']),
};
Json draftInput(Json d) => {
  ...pick(d, ['title', 'rationale', 'requestId', 'originId']),
  'phases': [
    for (final f in rows(d, 'phases'))
      {
        ...pick(f, ['name', 'description', 'instructions']),
        'items': rows(f, 'items').map(itemInput).toList(),
      },
  ],
};
Widget field(
  Json row,
  String key,
  String label, {
  int max = 150,
  bool optional = false,
  bool number = false,
}) => TextFormField(
  key: ValueKey(key),
  initialValue: row[key]?.toString(),
  maxLength: max,
  autocorrect: false,
  enableSuggestions: false,
  enableIMEPersonalizedLearning: false,
  keyboardType: number ? TextInputType.number : TextInputType.text,
  decoration: InputDecoration(labelText: label, counterText: ''),
  validator: (s) => optional
      ? null
      : number
      ? ((int.tryParse(s ?? '') ?? 0) < 1 ? 'Nhập số lượng dương' : null)
      : (s ?? '').trim().isEmpty
      ? 'Không được bỏ trống'
      : null,
  onChanged: (v) => row[key] = v.trim().isEmpty
      ? null
      : number
      ? int.tryParse(v)
      : v.trim(),
);

class PlanEditor extends StatefulWidget {
  const PlanEditor(
    this.catalog,
    this.encounters,
    this.anchor,
    this.save, {
    this.revision,
    super.key,
  });
  final ServiceRepository catalog;
  final List<Json> encounters;
  final String anchor;
  final Future<Json> Function(Json) save;
  final Json? revision;
  @override
  State<PlanEditor> createState() => _Editor();
}

class _Editor extends State<PlanEditor> {
  final form = GlobalKey<FormState>();
  late final Json draft = widget.revision == null
      ? {'requestId': const Uuid().v4(), 'phases': <Json>[]}
      : jsonDecode(jsonEncode(widget.revision));
  bool busy = false;
  String error = '';
  Future<void> submit() async {
    if (busy || !form.currentState!.validate()) return;
    setState(() => busy = true);
    try {
      final result = await widget.save(draftInput(draft));
      if (mounted) Navigator.pop(context, result);
    } catch (e) {
      if (mounted) {
        setState(() {
          busy = false;
          error = planError(e);
        });
      }
    }
  }

  Widget order(List<Json> list, Json row, {required bool removable}) {
    final index = list.indexOf(row);
    return Wrap(
      children: [
        for (final delta in [-1, 1])
          IconButton(
            tooltip: delta < 0 ? 'Đưa lên' : 'Đưa xuống',
            icon: Icon(delta < 0 ? Icons.arrow_upward : Icons.arrow_downward),
            onPressed: index + delta < 0 || index + delta >= list.length
                ? null
                : () => setState(
                    () => list.insert(index + delta, list.removeAt(index)),
                  ),
          ),
        if (removable)
          IconButton(
            tooltip: 'Xóa',
            onPressed: () => setState(() => list.remove(row)),
            icon: const Icon(Icons.delete_outline),
          ),
      ],
    );
  }

  Future<void> edit(Json phase, [Json? item]) async {
    final result = await Navigator.push<Json>(
      context,
      MaterialPageRoute(
        builder: (_) => _Item(widget.catalog, widget.encounters, item),
      ),
    );
    if (!mounted || result == null) return;
    setState(() {
      final list = rows(phase, 'items');
      if (item == null) {
        list.add(result);
      } else {
        list[list.indexOf(item)] = result;
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final phases = rows(draft, 'phases');
    return Scaffold(
      appBar: AppBar(title: const Text('Soạn kế hoạch')),
      body: AbsorbPointer(
        absorbing: busy,
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: Form(
            key: form,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                field(draft, 'title', 'Tên kế hoạch'),
                field(draft, 'rationale', 'Cơ sở lâm sàng', max: 1500),
                if (widget.revision == null)
                  CheckboxListTile(
                    title: const Text('Ghi nhận lần khám này là nguồn'),
                    value: draft['originId'] != null,
                    onChanged: (v) => setState(
                      () =>
                          draft['originId'] = v == true ? widget.anchor : null,
                    ),
                  ),
                for (final f in phases)
                  Card(
                    key: ObjectKey(f),
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(
                        children: [
                          order(phases, f, removable: rows(f, 'items').isEmpty),
                          field(f, 'name', 'Tên giai đoạn', max: 120),
                          field(
                            f,
                            'description',
                            'Mô tả',
                            optional: true,
                            max: 500,
                          ),
                          field(
                            f,
                            'instructions',
                            'Hướng dẫn',
                            optional: true,
                            max: 500,
                          ),
                          for (final i in rows(f, 'items'))
                            Column(
                              key: ObjectKey(i),
                              children: [
                                ListTile(
                                  title: Text(i['serviceName']),
                                  subtitle: Text(
                                    "${i['quantity']} · ${i['rationale']}",
                                  ),
                                  onTap: () => edit(f, i),
                                ),
                                order(
                                  rows(f, 'items'),
                                  i,
                                  removable:
                                      i['execution'] == null ||
                                      i['execution']['status'] == 'PLANNED',
                                ),
                              ],
                            ),
                          OutlinedButton(
                            onPressed: () => edit(f),
                            child: const Text('Thêm hạng mục'),
                          ),
                        ],
                      ),
                    ),
                  ),
                TextButton(
                  onPressed: () =>
                      setState(() => phases.add({'items': <Json>[]})),
                  child: const Text('Thêm giai đoạn'),
                ),
                if (busy) const LinearProgressIndicator(),
                if (error.isNotEmpty) Text(error),
                FilledButton(
                  onPressed: submit,
                  child: const Text('Lưu kế hoạch nháp'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Item extends StatefulWidget {
  const _Item(this.catalog, this.encounters, this.item);
  final ServiceRepository catalog;
  final List<Json> encounters;
  final Json? item;
  @override
  State<_Item> createState() => _ItemState();
}

class _ItemState extends State<_Item> {
  final form = GlobalKey<FormState>();
  late final Json draft = widget.item == null
      ? {
          'teeth': <Json>[],
          'diagnoses': <Json>[],
          'quantity': 1,
          'priority': 'NORMAL',
        }
      : jsonDecode(jsonEncode(widget.item));
  String search = '', error = '';
  int page = 1;
  late Future<CatalogPage<CatalogItem>> results;
  void load() => results = widget.catalog.list(false, page, search: search);
  @override
  void initState() {
    super.initState();
    load();
  }

  void change(VoidCallback fn) => setState(fn);
  @override
  Widget build(BuildContext context) {
    final teeth = rows(draft, 'teeth'), dx = rows(draft, 'diagnoses');
    bool linked(Json e, Json d) => dx.any(
      (v) => v['encounterId'] == e['id'] && v['position'] == d['position'],
    );
    return Scaffold(
      appBar: AppBar(title: const Text('Hạng mục điều trị')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Form(
          key: form,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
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
                              draft['serviceName'] = item.name;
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
              Text('Đã chọn · ${draft['serviceName'] ?? "—"}'),
              const Text('Chọn răng nếu cần · nhấn lại để bỏ chọn'),
              ToothChart(
                'MIXED',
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
                      if (e.key !=
                          (t['tooth'] % 10 <= 3 ? 'OCCLUSAL' : 'INCISAL'))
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
              for (final e in widget.encounters)
                for (final d in rows(e, 'diagnoses'))
                  CheckboxListTile(
                    title: Text("Chẩn đoán · ${d['description']}"),
                    subtitle: Text(date(e['createdAt'])),
                    value: linked(e, d),
                    onChanged: (v) => setState(() {
                      if (v == true) {
                        dx.add({
                          'encounterId': e['id'],
                          'position': d['position'],
                        });
                      } else {
                        dx.removeWhere(
                          (x) =>
                              x['encounterId'] == e['id'] &&
                              x['position'] == d['position'],
                        );
                      }
                    }),
                  ),
              field(draft, 'rationale', 'Chỉ định', max: 1000),
              field(draft, 'quantity', 'Số lượng', number: true, max: 3),
              DropdownButtonFormField<String>(
                initialValue: draft['priority'],
                decoration: const InputDecoration(labelText: 'Ưu tiên'),
                items: [
                  for (final e in priorities.entries)
                    DropdownMenuItem(value: e.key, child: Text(e.value)),
                ],
                onChanged: (v) => draft['priority'] = v,
              ),
              ListTile(
                title: Text("Ngày dự kiến · ${date(draft['targetDate'])}"),
                trailing: IconButton(
                  icon: const Icon(Icons.clear),
                  onPressed: () => setState(() => draft['targetDate'] = null),
                ),
                onTap: () async {
                  final d = await showDatePicker(
                    context: context,
                    firstDate: DateTime(1900),
                    lastDate: DateTime(2200),
                    initialDate: DateTime.now(),
                  );
                  if (mounted && d != null) {
                    setState(() => draft['targetDate'] = d.toIso8601String());
                  }
                },
              ),
              if (error.isNotEmpty) Text(error),
              FilledButton(
                onPressed: () {
                  if (!form.currentState!.validate()) return;
                  if (draft['serviceId'] == null) {
                    setState(() => error = 'Chọn dịch vụ');
                    return;
                  }
                  Navigator.pop(context, draft);
                },
                child: const Text('Lưu hạng mục'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

const priorities = {'HIGH': 'Cao', 'NORMAL': 'Thông thường', 'LOW': 'Thấp'};
String planError(Object e) => switch (e) {
  AuthFailure.conflict =>
    'Dữ liệu đã thay đổi hoặc thao tác không hợp lệ. Tải lại kế hoạch.',
  AuthFailure.invalid => 'Kiểm tra dịch vụ, răng, chẩn đoán và số lượng.',
  AuthFailure.forbidden ||
  AuthFailure.session ||
  AuthFailure.missing => 'Không có quyền truy cập.',
  _ => 'Không thể kết nối. Vui lòng thử lại.',
};
