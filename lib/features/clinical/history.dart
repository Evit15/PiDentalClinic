import 'package:pi_dental_clinic/brand/layout.dart';
import 'package:pi_dental_clinic/brand/select.dart';

import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../auth/session.dart';
import '../auth/auth_repository.dart';

import 'package:material_ui/material_ui.dart';

import '../appointments/data/repository.dart';
import '../roles/roles.dart';
import 'chart.dart';
import 'record.dart';
import 'plans.dart' show labels, commands, summary;
import 'plan_editor.dart' show rows;

// This provider never stores a clinical response. A change of authority
// disposes the whole route-local history state, including text controllers.
final historyScopeProvider = Provider.autoDispose((ref) {
  final session = ref.watch(sessionProvider);
  final access = ref.watch(accessProvider);
  final clinic = access.value?.clinic;
  if (session.isLoading ||
      session.hasError ||
      session.value == null ||
      access.isLoading ||
      access.hasError ||
      access.value?.role != Role.doctor ||
      clinic == null) {
    return null;
  }
  return (
    profile: session.requireValue,
    access: access.requireValue,
    api: ref.watch(appointmentsProvider(clinic.id)),
  );
});
const events = {
  'VISIT': 'Lần khám',
  'SIGNED': 'Ký hồ sơ',
  'ADDENDUM': 'Bổ sung',
  'DIAGNOSIS': 'Chẩn đoán',
  'FINDING': 'Quan sát răng',
  'PROCEDURE': 'Thủ thuật',
  'PLAN': 'Kế hoạch',
  'REVISION': 'Bản sửa đổi',
  'PROPOSE': 'Đề xuất',
  'ACCEPT': 'Đồng ý',
  'DECLINE': 'Từ chối',
  'PROGRESS': 'Tiến độ',
  'COMPLETE': 'Hoàn tất kế hoạch',
  'CANCEL': 'Hủy kế hoạch',
  'WITHDRAW': 'Rút đề xuất',
};
String historyTime(String value) =>
    DateTime.parse(value)
        .toUtc()
        .add(const Duration(hours: 7))
        .toString()
        .substring(0, 16);
String status(String s) => s == 'SIGNED' ? 'Đã ký' : labels[s] ?? s;
String targets(Json i) => rows(i, 'teeth')
    .map(
      (t) =>
          "${t['tooth']} ${(t['surfaces'] as List).map((s) => surfaces[s]).join(', ')}",
    )
    .join(' · ');
String allergies(Json r) => [
  allergyOptions[r['allergyStatus']] ?? 'Chưa ghi nhận',
  if (r['allergyConfirmed'] != true) 'Chưa xác nhận',
  for (final a in rows(r, 'allergies'))
    [a['substance'], a['reaction']].nonNulls.join(' – '),
].join(' · ');

class History extends StatefulWidget {
  const History(this.api, this.anchor, {super.key, this.onDenied});
  final AppointmentRepository api;
  final String anchor;
  final VoidCallback? onDenied;
  @override
  State<History> createState() => _HistoryState();
}

class _HistoryState extends State<History> with WidgetsBindingObserver {
  String get base => '/clinical/${widget.anchor}';
  Json? page, latest, plans, detail;
  String? kind, tooth, surface, encounter, procedure, plan, service;
  final search = TextEditingController(),
      from = TextEditingController(),
      through = TextEditingController();
  bool busy = false, error = false, medical = false;
  int serial = 0;
  Timer? timer;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    load();
    timer = Timer.periodic(const Duration(seconds: 30), (_) async {
      if (busy || page == null) return;
      final token = serial;
      try {
        await widget.api.get('$base/history?limit=1');
      } catch (e) {
        if (mounted && token == serial) deny(e);
      }
    });
  }

  void deny([Object? cause]) {
    serial++;
    setState(() {
      page = latest = plans = detail = null;
      busy = false;
      error = true;
      search.clear();
      applied = {};
    });
    if ([
      AuthFailure.forbidden,
      AuthFailure.session,
      AuthFailure.missing,
    ].contains(cause)) {
      widget.onDenied?.call();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      load();
    } else {
      deny();
    }
  }

  @override
  void dispose() {
    timer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    for (final c in [search, from, through]) {
      c.dispose();
    }
    super.dispose();
  }

  Map<String, String> get filters => {
    'kind': ?kind,
    if (kind == 'VISIT' && medical) 'snapshots': 'medical',
    'service': ?service,
    'tooth': ?tooth,
    'surface': ?surface,
    'encounter': ?encounter,
    'procedure': ?procedure,
    'plan': ?plan,
    if (from.text.isNotEmpty) 'from': from.text,
    if (through.text.isNotEmpty) 'through': through.text,
    if (search.text.trim().isNotEmpty) 'search': search.text.trim(),
  };
  Map<String, String> applied = {};
  Future<void> load({String? cursor, Json? entry, bool reset = false}) async {
    final token = ++serial;
    if (reset) {
      medical = false;
      kind = tooth = surface = encounter = procedure = plan = service = null;
      for (final c in [search, from, through]) {
        c.clear();
      }
    }
    if (cursor == null && entry == null) applied = filters;
    setState(() {
      busy = true;
      error = false;
      detail = null;
    });
    try {
      if (entry != null) {
        final result = await widget.api.get(
          entry['domain'] == 'plan'
              ? '$base/plans/${entry['source']}'
              : '/clinical/${entry['source']}',
        );
        if (mounted && token == serial) setState(() => detail = result);
      } else {
        final query = Uri(
          queryParameters: {...applied, 'cursor': ?cursor, 'limit': '10'},
        ).query;
        final result = await widget.api.get('$base/history?$query');
        Json? visit, list;
        if (applied.isEmpty && cursor == null) {
          visit = await widget.api.get("/clinical/${result['latestVisit']}");
          list = await widget.api.get('$base/plans');
        }
        if (mounted && token == serial) {
          setState(() {
            page = result;
            latest = visit;
            plans = list;
          });
        }
      }
    } catch (e) {
      if (mounted && token == serial) deny(e);
    } finally {
      if (mounted && token == serial) setState(() => busy = false);
    }
  }

  Widget choice(
    String title,
    Map<String, String> options,
    String? value,
    ValueChanged<String?> change,
  ) => piSelectField<String>(
    initialValue: value,
    key: ValueKey('$title$value'),
    isExpanded: true,
    decoration: InputDecoration(labelText: title),
    items: [
      const DropdownMenuItem(value: '', child: Text('Tất cả')),
      for (final e in options.entries)
        DropdownMenuItem(value: e.key, child: Text(e.value)),
    ],
    onChanged: (v) => setState(() => change(v == '' ? null : v)),
  );
  Widget filterPanel() => piExpansion(
    title: const Text('Bộ lọc'),
    children: [
      for (final c in [from, through, search])
        TextField(
          controller: c,
          decoration: InputDecoration(
            labelText: c == search
                ? 'Chẩn đoán, mã hoặc tên dịch vụ'
                : c == from
                ? 'Từ ngày (YYYY-MM-DD)'
                : 'Đến ngày (YYYY-MM-DD)',
          ),
        ),
      choice('Loại sự kiện', events, kind, (v) => kind = v),
      choice('Mặt răng', surfaces, surface, (v) => surface = v),
      choice(
        'Hồ sơ',
        const {'DRAFT': 'Chưa ký', 'SIGNED': 'Đã ký'},
        encounter,
        (v) => encounter = v,
      ),
      choice(
        'Trạng thái thủ thuật',
        {
          for (final s in ['DRAFT', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'])
            s: status(s),
        },
        procedure,
        (v) => procedure = v,
      ),
      choice(
        'Trạng thái kế hoạch',
        {
          for (final s in [
            'DRAFT',
            'IN_PROGRESS',
            'COMPLETED',
            'CANCELLED',
            'ACCEPTED',
            'DECLINED',
            'PROPOSED',
          ])
            s: status(s),
        },
        plan,
        (v) => plan = v,
      ),
      FilledButton(onPressed: () => load(), child: const Text('Áp dụng')),
    ],
  );
  Widget snapshot(Json r) => PiColumn(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(
        "${historyTime(r['createdAt'])} · ${r['performingDoctor']} · ${r['status'] == 'SIGNED' ? 'Đã ký' : 'Chưa ký · có thể thay đổi'}",
      ),
      Text("Dị ứng tại lần khám · ${allergies(r)}"),
      for (final k in fields.keys.take(5))
        if (r[k] != null) Text('${fields[k]} · ${r[k]}'),
      if (fields.keys.take(5).every((k) => r[k] == null))
        const Text('Tiền sử chưa ghi nhận'),
    ],
  );
  List<Widget> visit(Json r) => [
    snapshot(r),
    if (r['signedAt'] != null) Text("Ký lúc ${historyTime(r['signedAt'])}"),
    for (final k in fields.keys.skip(5))
      if (r[k] != null) Text('${fields[k]} · ${r[k]}'),
    const Divider(height: 0),
    const Text('Quan sát tại lần khám · không phản ánh tình trạng hiện tại'),
    ToothChart(r['dentition'], rows(r, 'findings'), null),
    for (final f in rows(r, 'findings'))
      Text(
        [
          f['tooth'],
          kinds[f['kind']],
          surfaces[f['surface']],
          f['grade'],
          f['notes'],
        ].nonNulls.join(' · '),
      ),
    for (final d in rows(r, 'diagnoses'))
      Text(
        [
          'Chẩn đoán #${d['position'] + 1}',
          if (d['uncertain'] == true) 'Chưa xác định',
          d['code'],
          d['description'],
          d['tooth'],
          d['notes'],
        ].nonNulls.join(' · '),
      ),
    for (final p in rows(r, 'procedures'))
      piCard(
        child: Text(
          [
            p['serviceCode'],
            p['serviceName'],
            status(p['status']),
            historyTime(
              p['completedAt'] ??
                  p['cancelledAt'] ??
                  p['startedAt'] ??
                  p['createdAt'],
            ),
            targets(p),
            for (final id in p['diagnosisIds'])
              'Chẩn đoán #${int.parse(id.split(':').last) + 1}',
            p['clinicalNotes'],
            p['outcomeNotes'],
            p['cancellationReason'],
          ].nonNulls.join(' · '),
        ),
      ),
    for (final a in rows(r, 'addenda'))
      Text(
        "Bổ sung ${historyTime(a['createdAt'])} · ${a['reason']} · ${a['content']}",
      ),
  ];
  List<Widget> revisions(Json p) => [
    Text("Kế hoạch · ${status(p['status'])} · ${historyTime(p['createdAt'])}"),
    if (p['effectiveRevisionId'] != null)
      Text("Hiện tại · ${summary(p['progress'])}"),
    const Text(
      'Quyết định do bác sĩ ghi nhận, không phải chữ ký điện tử. Không suy diễn tiến độ quá khứ.',
    ),
    for (final r in rows(p, 'revisions')) ...[
      const Divider(height: 0),
      Text(
        "Bản ${r['number']} · ${r['title']} · ${status(r['status'])}${r['id'] == p['effectiveRevisionId'] ? ' · Có hiệu lực' : ''}",
      ),
      Text(
        [
          historyTime(r['createdAt']),
          if (r['proposedAt'] != null)
            'Đề xuất ${historyTime(r['proposedAt'])}',
          if (r['supersededAt'] != null)
            'Thay thế ${historyTime(r['supersededAt'])}',
          r['reason'],
          r['rationale'],
        ].nonNulls.join(' · '),
      ),
      if (r['decision'] case final Json d)
        Text(
          [
            'Bác sĩ ghi nhận',
            status(d['outcome']),
            historyTime(d['createdAt']),
            d['method'] == 'PHONE' ? 'Điện thoại' : 'Trực tiếp',
            d['reason'],
            d['note'],
          ].nonNulls.join(' · '),
        ),
      for (final f in rows(r, 'phases')) ...[
        Text(
          [f['name'], f['description'], f['instructions']].nonNulls.join(' · '),
        ),
        for (final i in rows(f, 'items')) ...[
          Text(
            [
              i['serviceCode'],
              i['serviceName'],
              '× ${i['quantity']}',
              targets(i),
              i['rationale'],
              if (i['targetDate'] != null)
                'Dự kiến ${i['targetDate'].toString().split('T').first}',
              if (r['id'] == p['effectiveRevisionId']) ...[
                status(i['execution']['status']),
                for (final link in rows(i['execution'], 'links'))
                  "Đã thực hiện ${historyTime(link['procedure']['completedAt'])} · ${link['procedure']['serviceName']} × ${link['units']}",
              ],
            ].join(' · '),
          ),
          for (final d in rows(i, 'diagnoses'))
            TextButton(
              onPressed: () => load(entry: {'source': d['encounterId']}),
              child: Text("Hồ sơ chẩn đoán #${d['position'] + 1}"),
            ),
          if (r['id'] == p['effectiveRevisionId'])
            for (final link in rows(i['execution'], 'links'))
              TextButton(
                onPressed: () =>
                    load(entry: {'source': link['procedure']['encounterId']}),
                child: Text(
                  "Hồ sơ thực hiện · ${historyTime(link['procedure']['completedAt'])}",
                ),
              ),
        ],
      ],
    ],
  ];
  Widget tile(Json e) {
    final desc = e['description'] as String;
    final title = switch (e['kind']) {
      'VISIT' => desc == 'WALK_IN' ? 'Không hẹn' : 'Theo lịch',
      'FINDING' => kinds[desc] ?? desc,
      _ => desc,
    };
    return piCard(
      child: ListTile(
        key: ValueKey<String>(e['key']),
        onTap: () => load(entry: e),
        title: Text(
          "${events[e['kind']]} · ${historyTime(e['at']).substring(11)}",
        ),
        subtitle: Text(
          [
            if (title.isNotEmpty) title,
            if (e['action'] != null) commands[e['action']] ?? e['action'],
            if (e['targets'] != '')
              (e['targets'] as String).replaceAllMapped(
                RegExp(r'\b(MESIAL|DISTAL|BUCCAL|LINGUAL|INCISAL|OCCLUSAL)\b'),
                (m) => surfaces[m[0]]!,
              ),
            if (e['domain'] == 'plan') 'Kế hoạch hiện tại',
            status(e['status']),
            if (e['domain'] == 'procedure' && e['encounter'] == 'SIGNED')
              'Hồ sơ đã ký',
            if (e['encounter'] == 'DRAFT') 'Hồ sơ chưa ký',
            if (e['recorded'] != e['at']) "Tạo ${historyTime(e['recorded'])}",
          ].join(' · '),
        ),
        trailing: const Icon(Icons.chevron_right),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final entries = page == null ? <Json>[] : rows(page!, 'entries');
    return PopScope(
      canPop: detail == null,
      onPopInvokedWithResult: (popped, _) {
        if (!popped) setState(() => detail = null);
      },
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Lịch sử điều trị'),
          actions: [
            IconButton(
              onPressed: busy ? null : () => load(reset: true),
              icon: const Icon(Icons.refresh),
            ),
          ],
        ),
        body: busy
            ? const Center(child: CircularProgressIndicator())
            : error
            ? Center(
                child: TextButton(
                  onPressed: () => load(reset: true),
                  child: const Text(
                    'Không tải được. Kiểm tra bộ lọc hoặc thử lại',
                  ),
                ),
              )
            : PiScrollView(
                key: ValueKey((
                  'page',
                  detail?['id'],
                  entries.firstOrNull?['key'],
                )),
                child: PiColumn(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      page!['patient'],
                      style: Theme.of(context).textTheme.titleLarge,
                    ),
                    Text(
                      "Chỉ hồ sơ được phép xem · BS ${page!['doctor']} · giờ Việt Nam",
                    ),
                    if (detail case final Json r)
                      ...(r.containsKey('revisions') ? revisions(r) : visit(r))
                    else ...[
                      Text(
                        "${page!['visits']} lần khám · ${page!['completed']} thủ thuật hoàn tất",
                      ),
                      if (page!['lastSigned'] != null)
                        Text(
                          "Hồ sơ ký gần nhất · ${historyTime(page!['lastSigned'])}",
                        ),
                      if (latest != null) ...[
                        const Divider(height: 0),
                        const Text('Lần khám gần nhất · thông tin lịch sử'),
                        snapshot(latest!),
                        for (final d in rows(latest!, 'diagnoses').take(3))
                          Text(
                            "Chẩn đoán · ${d['description']}${d['uncertain'] ? ' (?)' : ''}",
                          ),
                        for (final f in rows(latest!, 'findings').take(3))
                          Text("${f['tooth']} · ${kinds[f['kind']]}"),
                        for (final p in rows(plans!, 'plans'))
                          ListTile(
                            title: Text(p['title']),
                            subtitle: Text(
                              [
                                status(p['status']),
                                if (p['effective'] != null)
                                  'Hiệu lực · bản ${p['effective']}',
                                if (p['pending'] != null) status(p['pending']),
                                if (p['effective'] != null)
                                  summary(p['progress']),
                              ].join(' · '),
                            ),
                            onTap: () => load(
                              entry: {'domain': 'plan', 'source': p['id']},
                            ),
                          ),
                      ],
                      const Divider(height: 0),
                      const Text(
                        'Dòng thời gian · chẩn đoán và quan sát theo ngày khám',
                      ),
                      Wrap(
                        spacing: PiBrand.gap,
                        runSpacing: PiBrand.gap,
                        children: [
                          for (final k in [
                            'VISIT',
                            'DIAGNOSIS',
                            'PROCEDURE',
                            'FINDING',
                            'PLAN',
                            'ACCEPT',
                          ])
                            ActionChip(
                              label: Text(events[k]!),
                              onPressed: () {
                                medical = false;
                                kind = k;
                                load();
                              },
                            ),
                        ],
                      ),
                      TextButton.icon(
                        icon: const Icon(Icons.medical_information_outlined),
                        label: const Text('Tiền sử và dị ứng theo lần khám'),
                        onPressed: () {
                          medical = true;
                          kind = 'VISIT';
                          tooth = surface = procedure = plan = null;
                          load();
                        },
                      ),
                      piExpansion(
                        title: Text(
                          tooth == null ? 'Chọn răng' : 'Răng $tooth',
                        ),
                        children: [
                          ToothChart('MIXED', const [], (n) {
                            tooth = '$n';
                            kind = null;
                            load();
                          }),
                        ],
                      ),
                      filterPanel(),
                      TextButton(
                        onPressed: () => load(reset: true),
                        child: const Text('Xóa bộ lọc'),
                      ),
                      if (applied.isNotEmpty)
                        Text(
                          applied.values
                              .map(
                                (v) => v == 'medical'
                                    ? 'Tiền sử và dị ứng'
                                    : v == service
                                    ? 'Dịch vụ đã chọn'
                                    : events[v] ?? surfaces[v] ?? status(v),
                              )
                              .join(' · '),
                        ),
                      if (entries.isEmpty)
                        const Text('Không có kết quả trong phạm vi này'),
                      for (var i = 0; i < entries.length; i++) ...[
                        if (i == 0 ||
                            historyTime(entries[i]['at']).split(' ').first !=
                                historyTime(entries[i - 1]['at'])
                                    .split(' ')
                                    .first)
                          Text(historyTime(entries[i]['at']).split(' ').first),
                        tile(entries[i]),
                        if (entries[i]['snapshot'] case final Json s)
                          snapshot({
                            ...s,
                            'status': entries[i]['status'],
                            'createdAt': entries[i]['at'],
                            'performingDoctor': page!['doctor'],
                          }),
                        if (entries[i]['serviceId'] != null && service == null)
                          TextButton(
                            onPressed: () {
                              service = entries[i]['serviceId'];
                              kind = null;
                              load();
                            },
                            child: const Text('Lọc theo dịch vụ này'),
                          ),
                        for (final id in entries[i]['relatedPlans'] ?? [])
                          TextButton(
                            onPressed: () =>
                                load(entry: {'domain': 'plan', 'source': id}),
                            child: const Text('Xem kế hoạch liên quan'),
                          ),
                      ],
                      if (page!['next'] != null)
                        FilledButton(
                          onPressed: () => load(cursor: page!['next']),
                          child: const Text('Trang tiếp'),
                        ),
                    ],
                  ],
                ),
              ),
      ),
    );
  }
}
