import 'dart:convert';

import 'package:material_ui/material_ui.dart';

import '../appointments/data/repository.dart';
import '../auth/auth_repository.dart';
import '../roles/roles.dart';
import '../services/data/service_repository.dart';
import 'plan_editor.dart';
import 'record.dart' show arches;

const labels = {
  'DRAFT': 'Bản nháp',
  'PROPOSED': 'Chờ quyết định',
  'ACCEPTED': 'Đã đồng ý',
  'IN_PROGRESS': 'Đang điều trị',
  'DECLINED': 'Đã từ chối',
  'CANCELLED': 'Đã hủy',
  'COMPLETED': 'Đã hoàn tất',
  'DEFERRED': 'Tạm hoãn',
  'PLANNED': 'Chưa bắt đầu',
  'SUPERSEDED': 'Đã thay thế',
};
const commands = {
  'PROPOSE': 'Đề xuất',
  'ACCEPT': 'Ghi nhận đồng ý',
  'DECLINE': 'Ghi nhận từ chối',
  'WITHDRAW': 'Rút bản sửa đổi',
  'REVISE': 'Tạo bản sửa đổi',
  'CANCEL': 'Hủy kế hoạch',
  'COMPLETE': 'Hoàn tất kế hoạch',
  'START': 'Bắt đầu điều trị',
  'DEFER': 'Tạm hoãn điều trị',
  'RESUME': 'Tiếp tục điều trị',
  'CANCEL_ITEM': 'Hủy phần còn lại',
  'LINK': 'Liên kết thủ thuật',
  'UNLINK': 'Sửa liên kết',
  'COMPLETE_ITEM': 'Hoàn tất hạng mục',
  'SAVE': 'Lưu nháp',
  'CREATE': 'Tạo kế hoạch',
};
String summary(Json p) => p['actionable'] == 0
    ? 'Không có hạng mục cần thực hiện · Hủy ${p['CANCELLED']}'
    : 'Hoàn tất ${p['COMPLETED']}/${p['actionable']} · Hoãn ${p['DEFERRED']} · Hủy ${p['CANCELLED']}';
bool matches(Json item, Json procedure) {
  List<String> keys(Json i) =>
      rows(i, 'teeth')
          .map(
            (t) =>
                "${t['tooth']}:${(List.of(t['surfaces'])..sort()).join(',')}",
          )
          .toList()
        ..sort();
  return item['serviceId'] == procedure['serviceId'] &&
      jsonEncode(keys(item)) == jsonEncode(keys(procedure));
}

class Plans extends StatefulWidget {
  const Plans(
    this.api,
    this.catalog,
    this.anchor, {
    this.editableDentition,
    super.key,
  });
  final AppointmentRepository api;
  final ServiceRepository catalog;
  final String anchor;
  final String? editableDentition;
  @override
  State<Plans> createState() => _PlansState();
}

class _PlansState extends State<Plans> {
  String get path => 'clinical/${widget.anchor}/plans';
  Json? list, plan;
  List<Json> encounters = [];
  int page = 0;
  bool busy = false;
  String? error;
  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> run(Future<void> Function() task) async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await task();
    } catch (e) {
      if ([
        AuthFailure.forbidden,
        AuthFailure.session,
        AuthFailure.missing,
      ].contains(e)) {
        plan = null;
        list = null;
        encounters = [];
      }
      error = planError(e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> options() async {
    encounters = rows(await widget.api.get('/$path/options'), 'encounters');
  }

  Future<void> load([String? id]) => run(() async {
    if (id == null) {
      plan = null;
      list = await widget.api.get('/$path?page=$page');
    } else {
      plan = await widget.api.get('/$path/$id');
      await options();
    }
  });
  Future<Json> post(Json revision, String action, Json fields) =>
      widget.api.post("$path/${plan!['id']}", {
        'version': plan!['version'],
        'revisionId': revision['id'],
        'action': action,
        ...fields,
      });
  Future<void> edit([Json? revision]) => run(() async {
    await options();
    if (!mounted) return;
    final result = await Navigator.push<Json>(
      context,
      MaterialPageRoute(
        builder: (_) => PlanEditor(
          widget.catalog,
          encounters,
          widget.anchor,
          (d) => revision == null
              ? widget.api.post(path, d)
              : post(revision, 'SAVE', {'draft': d}),
          revision: revision,
        ),
      ),
    );
    if (result != null) plan = result;
  });
  Future<void> act(Json r, String action, [Json? item, Json? procedure]) async {
    if (busy) return;
    final fields = <String, dynamic>{
      if (item != null) 'logicalId': item['logicalId'],
      if (procedure != null) 'procedureId': procedure['id'],
    };
    final decision = ['ACCEPT', 'DECLINE'].contains(action);
    if (decision) fields['method'] = 'IN_PERSON';
    final form = GlobalKey<FormState>();
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(commands[action]!),
        content: SingleChildScrollView(
          child: Form(
            key: form,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text("${r['title']} · Bản ${r['number']}"),
                if (item != null) Text(item['serviceName']),
                if (decision) ...[
                  const Text(
                    'Bác sĩ ghi nhận ý kiến của bệnh nhân. Không phải chữ ký điện tử hay văn bản đồng thuận.',
                  ),
                  DropdownButtonFormField<String>(
                    initialValue: 'IN_PERSON',
                    items: const [
                      DropdownMenuItem(
                        value: 'IN_PERSON',
                        child: Text('Trực tiếp'),
                      ),
                      DropdownMenuItem(
                        value: 'PHONE',
                        child: Text('Điện thoại'),
                      ),
                    ],
                    onChanged: (v) => fields['method'] = v,
                  ),
                  field(fields, 'note', 'Ghi chú', optional: true, max: 500),
                ],
                if ([
                  'WITHDRAW',
                  'REVISE',
                  'DECLINE',
                  'CANCEL',
                  'DEFER',
                  'CANCEL_ITEM',
                  'UNLINK',
                ].contains(action))
                  field(fields, 'reason', 'Lý do', max: 300),
                if (action == 'LINK') ...[
                  Text("Thủ thuật ngày ${date(procedure!['completedAt'])}"),
                  TextFormField(
                    key: const ValueKey('units'),
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(
                      labelText: 'Số đơn vị hoàn thành',
                      helperText: 'Nhập 0 nếu mới thực hiện một bước.',
                    ),
                    validator: (s) {
                      final n = int.tryParse(s ?? '');
                      if (n == null || n < 0 || n > remaining(item!)) {
                        return 'Kiểm tra số lượng';
                      }
                      fields['units'] = n;
                      return null;
                    },
                  ),
                ],
              ],
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(c),
            child: const Text('Quay lại'),
          ),
          FilledButton(
            onPressed: () {
              if (form.currentState!.validate()) Navigator.pop(c, true);
            },
            child: const Text('Xác nhận'),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    await run(() async {
      plan = await post(r, action, fields);
      if (['LINK', 'UNLINK'].contains(action)) await options();
    });
  }

  int remaining(Json i) =>
      (i['quantity'] as int) -
      rows(
        i['execution'],
        'links',
      ).fold<int>(0, (n, l) => n + (l['units'] as int));
  Widget action(Json r, String key, [Json? i, Json? procedure]) =>
      OutlinedButton(
        onPressed: () => act(r, key, i, procedure),
        child: Text(commands[key]!),
      );
  Widget item(Json r, Json i, bool active, bool editable, Json? prior) {
    final Json x = i['execution'];
    final status = x['status'];
    final changed =
        prior == null ||
        jsonEncode(itemInput(i)) != jsonEncode(itemInput(prior));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Divider(),
        Text(
          "${i['serviceCode']} · ${i['serviceName']}",
          style: Theme.of(context).textTheme.titleMedium,
        ),
        if (changed && r['number'] > 1)
          Text(prior == null ? 'Hạng mục mới' : 'Đã thay đổi'),
        Text(
          "${i['rationale']} · ${priorities[i['priority']]} · SL ${i['quantity']}",
        ),
        if (i['targetDate'] != null) Text("Dự kiến ${date(i['targetDate'])}"),
        if (rows(i, 'teeth').isNotEmpty)
          Text("Răng ${rows(i, 'teeth').map(toothLabel).join(' · ')}"),
        for (final d in rows(i, 'diagnoses'))
          for (final e in encounters.where((e) => e['id'] == d['encounterId']))
            for (final dx in rows(
              e,
              'diagnoses',
            ).where((x) => x['position'] == d['position']))
              Text("${date(e['createdAt'])} · ${dx['description']}"),
        if (active)
          Text(
            "${labels[status]} · ${i['quantity'] - remaining(i)}/${i['quantity']} đơn vị",
          ),
        for (final link in rows(x, 'links')) ...[
          Text(
            "Thực hiện · ${date(link['procedure']['completedAt'])} · ${link['units']} đơn vị",
          ),
          if (editable && status == 'IN_PROGRESS')
            action(r, 'UNLINK', i, {'id': link['procedureId']}),
        ],
        if (editable && status == 'IN_PROGRESS') ...[
          for (final e in encounters)
            for (final p in rows(e, 'procedures').where((p) => matches(i, p)))
              ListTile(
                title: const Text('Liên kết thủ thuật'),
                subtitle: Text("${p['serviceName']} · ${p['completedAt']}"),
                onTap: () => act(r, 'LINK', i, p),
              ),
          if (remaining(i) > 0 &&
              widget.editableDentition != null &&
              rows(i, 'teeth').every(
                (t) =>
                    arches(widget.editableDentition!)
                        .expand((a) => a)
                        .contains(t['tooth']),
              ))
            TextButton(
              onPressed: () => Navigator.pop(context, i),
              child: const Text('Soạn thủ thuật cho lần khám này'),
            ),
          if (remaining(i) > 0)
            const Text(
              'Ghi nhận thủ thuật trong hồ sơ khám, sau đó quay lại để liên kết.',
            ),
        ],
        if (editable && !['COMPLETED', 'CANCELLED'].contains(status))
          Wrap(
            spacing: 6,
            children: [
              if (status == 'PLANNED') action(r, 'START', i),
              if (status == 'DEFERRED')
                action(r, 'RESUME', i)
              else
                action(r, 'DEFER', i),
              if (status == 'IN_PROGRESS' && remaining(i) == 0)
                action(r, 'COMPLETE_ITEM', i),
              action(r, 'CANCEL_ITEM', i),
            ],
          ),
      ],
    );
  }

  Widget revision(Json r, bool live, Json? prior) {
    final active = r['id'] == plan!['effectiveRevisionId'];
    final pending = ['DRAFT', 'PROPOSED'].contains(r['status']);
    final Json? decision = r['decision'];
    final old = {
      if (prior != null)
        for (final f in rows(prior, 'phases'))
          for (final i in rows(f, 'items')) i['logicalId']: i,
    };
    final body = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          "${r['title']} · Bản ${r['number']}",
          style: Theme.of(context).textTheme.titleLarge,
        ),
        Text(
          "${active
              ? 'Đang áp dụng · '
              : pending
              ? 'Đang chờ · '
              : ''}${labels[r['status']]}",
        ),
        Text(r['rationale']),
        if (r['reason'] != null) Text(r['reason']),
        if (decision != null)
          Text(
            "Bác sĩ ghi nhận · ${labels[decision['outcome']]} · ${decision['method'] == 'PHONE' ? 'Điện thoại' : 'Trực tiếp'} · ${date(decision['createdAt'])} ${decision['reason'] ?? ''} ${decision['note'] ?? ''}",
          ),
        for (final f in rows(r, 'phases'))
          Card(
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    f['name'],
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  if (f['description'] != null) Text(f['description']),
                  if (f['instructions'] != null) Text(f['instructions']),
                  if (active) Text(summary(f['progress'])),
                  for (final i in rows(f, 'items'))
                    item(r, i, active, live && active, old[i['logicalId']]),
                ],
              ),
            ),
          ),
        if (live && r['status'] == 'DRAFT') ...[
          TextButton(
            onPressed: () => edit(r),
            child: const Text('Sửa bản nháp'),
          ),
          action(r, 'PROPOSE'),
        ],
        if (live && r['status'] == 'PROPOSED') ...[
          action(r, 'ACCEPT'),
          action(r, 'DECLINE'),
        ],
      ],
    );
    return active || pending
        ? body
        : ExpansionTile(
            title: Text(
              "Lịch sử · Bản ${r['number']} · ${labels[r['status']]}",
            ),
            children: [body],
          );
  }

  List<Widget> detail(Json p) {
    final revs = rows(p, 'revisions');
    final active = revs
        .where((r) => r['id'] == p['effectiveRevisionId'])
        .firstOrNull;
    final live = !['COMPLETED', 'DECLINED', 'CANCELLED'].contains(p['status']);
    final pending = ['DRAFT', 'PROPOSED'].contains(revs.first['status']);
    return [
      Text(
        labels[p['status']]!,
        style: Theme.of(context).textTheme.headlineSmall,
      ),
      if (active != null) Text(summary(p['progress'])),
      for (final r in revs)
        revision(r, live, revs.skip(revs.indexOf(r) + 1).firstOrNull),
      if (live) ...[
        if (active != null && pending) action(revs.first, 'WITHDRAW'),
        if (revs.first['status'] != 'DRAFT')
          action(active ?? revs.first, 'REVISE'),
        if (!pending && p['progress']['canComplete'] == true)
          action(active!, 'COMPLETE'),
        action(active ?? revs.first, 'CANCEL'),
      ],
      ExpansionTile(
        title: const Text('Nhật ký'),
        children: [
          for (final e in rows(p, 'events'))
            ListTile(
              title: Text(commands[e['action']] ?? 'Cập nhật'),
              subtitle: Text(
                "${e['createdAt']} · ${e['changes']['reason'] ?? ''}",
              ),
            ),
        ],
      ),
    ];
  }

  List<Widget> listing(Json data) => [
    if (data['ongoing'] == true)
      FilledButton(onPressed: () => edit(), child: const Text('Tạo kế hoạch')),
    if (rows(data, 'plans').isEmpty) const Text('Chưa có kế hoạch điều trị'),
    for (final p in rows(data, 'plans'))
      Card(
        child: ListTile(
          title: Text(p['title']),
          subtitle: Text(
            "BS ${p['doctor'] ?? '—'} · ${labels[p['status']]}\nTạo ${date(p['createdAt'])} · Cập nhật ${date(p['updatedAt'])}\nBản áp dụng ${p['effective'] ?? '—'} · ${labels[p['pending']] ?? ''}\n${summary(p['progress'])}",
          ),
          onTap: () => load(p['id']),
        ),
      ),
    if (page > 0)
      TextButton(
        onPressed: () {
          page--;
          load();
        },
        child: const Text('Trang trước'),
      ),
    if (data['more'] == true)
      TextButton(
        onPressed: () {
          page++;
          load();
        },
        child: const Text('Trang sau'),
      ),
  ];
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      leading: BackButton(
        onPressed: () {
          if (busy) return;
          if (plan == null) {
            Navigator.pop(context);
          } else {
            load();
          }
        },
      ),
      title: const Text('Kế hoạch điều trị'),
      actions: [
        IconButton(
          onPressed: () => load(plan?['id']),
          icon: const Icon(Icons.refresh),
        ),
      ],
    ),
    body: AbsorbPointer(
      absorbing: busy,
      child: SingleChildScrollView(
        key: ValueKey(plan?['id']),
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (busy) const LinearProgressIndicator(),
            if (error != null) ...[
              Text(error!),
              TextButton(
                onPressed: () => load(plan?['id']),
                child: const Text('Thử lại'),
              ),
            ],
            if (plan != null)
              ...detail(plan!)
            else if (list != null)
              ...listing(list!),
          ],
        ),
      ),
    ),
  );
}
