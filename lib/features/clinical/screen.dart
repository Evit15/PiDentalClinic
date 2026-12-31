import 'package:go_router/go_router.dart';

import 'plans.dart';
import '../services/data/service_repository.dart';
import 'procedures.dart';

import 'package:material_ui/material_ui.dart';

import '../appointments/data/repository.dart';
import '../appointments/domain/daily.dart';
import '../auth/auth_repository.dart';
import '../roles/roles.dart';
import 'chart.dart';
import 'record.dart';

class ClinicalScreen extends StatefulWidget {
  const ClinicalScreen(this.api, this.visit, {super.key, this.catalog});
  final ServiceRepository? catalog;
  final AppointmentRepository api;
  final DailyVisit visit;
  @override
  State<ClinicalScreen> createState() => _ClinicalState();
}

class _ClinicalState extends State<ClinicalScreen> {
  RecordData? record;
  bool busy = false, dirty = false, denied = false;
  String? message;
  Json addition = {};
  String? operation;
  Json? selected;
  void procedure(String op, Json? row) => edit(() {
    operation = op;
    selected = row;
  });
  Future<void> closeProcedure() async {
    if (await confirm('Bỏ thay đổi?', 'Nội dung chưa lưu sẽ bị mất.') &&
        mounted) {
      setState(() {
        operation = null;
        dirty = false;
        message = null;
      });
    }
  }

  bool get signed => record?.signed == true;
  @override
  void initState() {
    super.initState();
    run('open');
  }

  Future<bool> confirm(String title, String text) async =>
      await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
          title: Text(title),
          content: Text(text),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(c, false),
              child: const Text('Hủy'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(c, true),
              child: const Text('Xác nhận'),
            ),
          ],
        ),
      ) ??
      false;

  Future<void> run(String op, [Json? body]) async {
    if (busy) return;
    if (record != null) FocusScope.of(context).unfocus();
    final r = record;
    if (op == 'sign' && r!.unresolved) {
      setState(
        () => message =
            'Hoàn tất hoặc hủy các thủ thuật chưa xử lý trước khi ký.',
      );
      return;
    }
    if (op == 'draft' || op == 'sign') {
      final problem = r!.validate(signing: op == 'sign');
      if (problem != null) {
        setState(() => message = problem);
        return;
      }
    }
    if (op == 'addenda' &&
        ['reason', 'content'].any((k) => (addition[k] ?? '').trim().isEmpty)) {
      setState(() => message = 'Nhập lý do và nội dung bổ sung.');
      return;
    }
    if (op == 'open' &&
        dirty &&
        !await confirm('Tải lại hồ sơ', 'Bỏ thay đổi chưa lưu?')) {
      return;
    }
    if ((op == 'sign' || op == 'addenda') &&
        !await confirm(
          op == 'sign' ? 'Ký hồ sơ khám?' : 'Ký bổ sung?',
          'Bạn đã kiểm tra nội dung. Sau khi ký không thể sửa hoặc xóa.',
        )) {
      return;
    }
    if (!mounted) return;
    setState(() {
      busy = true;
      message = null;
    });
    try {
      final result = await widget.api.post(
        op == 'open' ? 'clinical/open' : 'clinical/${r!.id}/$op',
        switch (op) {
          'open' => {
            'source': widget.visit.data['source'],
            'sourceId': widget.visit.id,
          },
          'draft' => r!.draft,
          'procedures' => body!,
          _ => {
            'version': r!.draft['version'],
            'confirm': true,
            if (op == 'addenda') ...{
              ...addition,
              'sequence': r.addenda.length + 1,
            },
          },
        },
      );
      if (!mounted) return;
      record = RecordData(result);
      operation = null;
      addition = {};
      dirty = false;
      message = switch (op) {
        'draft' => 'Đã lưu bản nháp',
        'procedures' => 'Đã cập nhật thủ thuật',
        'addenda' => 'Đã ký bổ sung',
        _ => null,
      };
    } catch (e) {
      denied = [
        AuthFailure.forbidden,
        AuthFailure.session,
        AuthFailure.missing,
      ].contains(e);
      if (denied) {
        record = null;
        operation = null;
        selected = null;
        dirty = false;
        addition = {};
      }
      message = denied
          ? 'Không có quyền truy cập.'
          : switch (e) {
              AuthFailure.conflict =>
                r == null
                    ? 'Không thể mở hồ sơ cho lượt khám này.'
                    : 'Dữ liệu đã thay đổi. Kiểm tra trước khi tải lại.',
              AuthFailure.invalid =>
                'Kiểm tra thông tin, tình trạng và mặt răng.',
              _ => 'Không thể kết nối. Vui lòng thử lại.',
            };
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  void edit(VoidCallback fn) => setState(() {
    fn();
    dirty = true;
    message = null;
  });
  Widget title(String s) => Padding(
    padding: const EdgeInsets.only(top: 18, bottom: 6),
    child: Text(s, style: Theme.of(context).textTheme.titleMedium),
  );
  Widget field(
    Json row,
    String key,
    String label, {
    int max = 1500,
    bool writable = false,
  }) {
    if (signed && !writable) return Text('$label · ${row[key] ?? "—"}');
    return TextFormField(
      key: ValueKey((identityHashCode(row), key)),
      initialValue: row[key],
      maxLength: max,
      maxLines: null,
      autocorrect: false,
      enableSuggestions: false,
      enableIMEPersonalizedLearning: false,
      decoration: InputDecoration(labelText: label, counterText: ''),
      onChanged: (v) => edit(() => row[key] = v),
    );
  }

  Widget choice(
    Json row,
    String key,
    String label,
    Map<String, String> items, {
    bool optional = false,
  }) {
    if (signed) return Text('$label · ${items[row[key]] ?? "—"}');
    return DropdownButtonFormField<String>(
      initialValue: row[key]?.toString() ?? (optional ? '' : null),
      isExpanded: true,
      decoration: InputDecoration(labelText: label),
      items: [
        if (optional)
          const DropdownMenuItem(value: '', child: Text('Không chọn')),
        for (final i in items.entries)
          DropdownMenuItem(value: i.key, child: Text(i.value)),
      ],
      onChanged: (v) => edit(() {
        if (key == 'allergyStatus') row['allergyConfirmed'] = false;
        row[key] = v == ''
            ? null
            : key == 'tooth'
            ? int.parse(v!)
            : v;
      }),
    );
  }

  Widget group(List<Json> rows, Json row, List<Widget> children) => Card(
    key: ObjectKey(row),
    child: Padding(
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ...children,
          if (!signed)
            TextButton(
              onPressed: () => edit(() => rows.remove(row)),
              child: const Text('Xóa mục'),
            ),
        ],
      ),
    ),
  );
  Widget form(RecordData r) {
    final d = r.draft,
        allergies = r.rows('allergies'),
        findings = r.rows('findings'),
        diagnoses = r.rows('diagnoses');
    return SingleChildScrollView(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 60),
        child: Column(
          key: ObjectKey(r),
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            title(
              "${widget.visit.data['patient']} · ${widget.visit.data['code']}",
            ),
            Text('Phiên bản ${d['version']}'),
            if (signed) Text('Đã ký · ${r.signedAt} · ${r.author}'),
            title('Tiền sử bệnh'),
            for (final k in fields.keys.take(5)) field(d, k, fields[k]!),
            title('Dị ứng'),
            choice(d, 'allergyStatus', 'Tình trạng dị ứng', allergyOptions),
            if (!signed && d['allergyStatus'] != null)
              CheckboxListTile(
                title: const Text('Xác nhận tình trạng dị ứng'),
                value: d['allergyConfirmed'],
                onChanged: (v) => edit(() => d['allergyConfirmed'] = v),
              ),
            for (final a in allergies)
              group(allergies, a, [
                field(a, 'substance', 'Chất gây dị ứng', max: 120),
                field(a, 'reaction', 'Phản ứng', max: 300),
              ]),
            if (!signed &&
                d['allergyStatus'] == 'KNOWN' &&
                allergies.length < 12)
              OutlinedButton(
                onPressed: () => edit(() => allergies.add({})),
                child: const Text('Thêm dị ứng'),
              ),
            title('Khám lâm sàng'),
            for (final k in fields.keys.skip(5).take(6))
              field(d, k, fields[k]!),
            title('Sơ đồ răng'),
            choice(d, 'dentition', 'Bộ răng', modes),
            ToothChart(
              d['dentition'],
              findings,
              signed || findings.length >= 104
                  ? null
                  : (n) => edit(
                      () => findings.add({'tooth': n, 'kind': 'NOT_ASSESSED'}),
                    ),
            ),
            if (findings.isEmpty) const Text('Chưa ghi nhận tình trạng răng'),
            for (final f in findings)
              group(findings, f, [
                title("Răng ${f['tooth']}"),
                choice(f, 'kind', 'Tình trạng răng', kinds),
                choice(f, 'surface', 'Mặt răng', surfaces, optional: true),
                field(f, 'grade', 'Mức độ', max: 40),
                field(f, 'notes', 'Ghi chú răng', max: 300),
              ]),
            title('Chẩn đoán'),
            field(d, 'assessment', fields['assessment']!),
            for (final a in diagnoses)
              group(diagnoses, a, [
                field(
                  a,
                  'description',
                  a == diagnoses.first
                      ? 'Chẩn đoán chính'
                      : 'Chẩn đoán bổ sung',
                  max: 300,
                ),
                choice(a, 'tooth', 'Răng liên quan', {
                  for (final n in arches('MIXED').expand((a) => a)) '$n': '$n',
                }, optional: true),
                field(a, 'code', 'Mã phân loại', max: 40),
                field(a, 'notes', 'Ghi chú chẩn đoán', max: 300),
                if (signed && a['uncertain'])
                  const Text('Chưa xác định / hoãn chẩn đoán'),
                if (!signed)
                  CheckboxListTile(
                    value: a['uncertain'],
                    title: const Text('Chưa xác định / hoãn chẩn đoán'),
                    onChanged: (v) => edit(() => a['uncertain'] = v),
                  ),
              ]),
            if (!signed && diagnoses.length < 16)
              OutlinedButton(
                onPressed: () =>
                    edit(() => diagnoses.add({'uncertain': false})),
                child: const Text('Thêm chẩn đoán'),
              ),
            for (final k in fields.keys.skip(12)) field(d, k, fields[k]!),
            ProcedureList(
              r,
              dirty || widget.catalog == null ? null : procedure,
            ),
            if (!signed)
              const Text(
                'Kiểm tra toàn bộ hồ sơ và lưu bản nháp trước khi ký.',
              ),
            if (signed) ...[
              title('Bổ sung hồ sơ'),
              if (r.procedures.isNotEmpty)
                DropdownButtonFormField<String>(
                  isExpanded: true,
                  decoration: const InputDecoration(
                    labelText: 'Thủ thuật liên quan',
                  ),
                  items: [
                    const DropdownMenuItem(
                      value: '',
                      child: Text('Toàn hồ sơ'),
                    ),
                    for (final p in r.procedures)
                      DropdownMenuItem(
                        value: p['id'],
                        child: Text("${p['serviceName']} · ${p['id']}"),
                      ),
                  ],
                  onChanged: (v) =>
                      edit(() => addition['procedureId'] = v == '' ? null : v),
                ),
              for (final a in r.addenda)
                Card(
                  child: ListTile(
                    title: Text(a['reason']),
                    subtitle: Text(
                      "${a['content']}\n${a['createdAt']} · ${a['authorId']}",
                    ),
                  ),
                ),
              field(
                addition,
                'reason',
                'Lý do bổ sung',
                max: 300,
                writable: true,
              ),
              field(addition, 'content', 'Nội dung bổ sung', writable: true),
              FilledButton(
                onPressed: () => run('addenda'),
                child: const Text('Ký bổ sung'),
              ),
            ],
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !dirty && !busy,
    onPopInvokedWithResult: (popped, result) async {
      if (!popped &&
          !busy &&
          await confirm('Bỏ thay đổi?', 'Nội dung chưa lưu sẽ bị mất.') &&
          context.mounted) {
        Navigator.of(context).pop();
      }
    },
    child: Scaffold(
      appBar: AppBar(
        title: Text(signed ? 'Hồ sơ khám · Đã ký' : 'Hồ sơ khám'),
        actions: [
          if (record != null)
            IconButton(
              key: const ValueKey('history'),
              tooltip: 'Lịch sử điều trị',
              icon: const Icon(Icons.history),
              onPressed: busy || dirty || operation != null
                  ? null
                  : () => context.push(
                      '/history',
                      extra: (widget.api, record!.id),
                    ),
            ),
          if (record != null && widget.catalog != null)
            IconButton(
              key: const ValueKey('plans'),
              tooltip: 'Kế hoạch điều trị',
              icon: const Icon(Icons.assignment_outlined),
              onPressed: busy || dirty || operation != null
                  ? null
                  : () async {
                      final item = await Navigator.push<Json>(
                        context,
                        MaterialPageRoute(
                          builder: (_) => Plans(
                            widget.api,
                            widget.catalog!,
                            record!.id,
                            editableDentition: signed
                                ? null
                                : record!.draft['dentition'],
                          ),
                        ),
                      );
                      if (mounted && item != null && !signed) {
                        procedure('CREATE', item);
                      }
                    },
            ),
          if (record != null)
            IconButton(
              tooltip: 'Tải lại',
              onPressed: busy ? null : () => run('open'),
              icon: const Icon(Icons.refresh),
            ),
        ],
      ),
      body: AbsorbPointer(
        absorbing: busy,
        child: Column(
          children: [
            if (busy) const LinearProgressIndicator(),
            if (message != null) Text(message!, textAlign: TextAlign.center),
            if (record == null && !busy && !denied)
              TextButton(
                onPressed: () => run('open'),
                child: const Text('Thử lại'),
              ),
            if (operation != null)
              Expanded(
                child: ProcedureEditor(
                  record!,
                  operation!,
                  operation == 'CREATE' ? null : selected,
                  widget.catalog!,
                  (body) => run('procedures', body),
                  closeProcedure,
                  planned: operation == 'CREATE' ? selected : null,
                ),
              )
            else if (record != null)
              Expanded(child: form(record!)),
            if (operation == null && record != null && !signed)
              SafeArea(
                top: false,
                child: Wrap(
                  spacing: 8,
                  children: [
                    OutlinedButton(
                      onPressed: () => run('draft'),
                      child: const Text('Lưu bản nháp'),
                    ),
                    FilledButton(
                      onPressed: dirty ? null : () => run('sign'),
                      child: const Text('Ký xác nhận'),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    ),
  );
}
