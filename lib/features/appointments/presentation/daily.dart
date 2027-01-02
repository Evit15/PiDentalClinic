import 'package:pi_dental_clinic/brand/layout.dart';
import 'package:pi_dental_clinic/brand/select.dart';

import 'dart:async';

import 'package:go_router/go_router.dart';

import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../../auth/auth_repository.dart';
import '../../doctor_schedule/domain/schedule.dart' show keyDate, clock, kinds;
import '../../roles/roles.dart';
import '../data/repository.dart';
import '../domain/booking.dart';
import '../domain/daily.dart';
import 'management.dart';

class DailySelection {
  String? date, doctorId, status, source;
  String search = '';
  bool queue = false, timeline = false;
  String path(bool desk) => Uri(
    path: '/daily-schedule',
    queryParameters: <String, String>{
      'view': desk ? 'desk' : 'doctor',
      'date': ?date,
      'doctorId': ?doctorId,
      'status': ?status,
      'source': ?source,
      if (search.isNotEmpty) 'search': search,
    },
  ).toString();
}

class DailyDashboard extends StatefulWidget {
  const DailyDashboard({
    super.key,
    required this.api,
    required this.selection,
    required this.desk,
    required this.onExit,
    required this.onBook,
    required this.onRegister,
    required this.onDetail,
    required this.onDenied,
  });
  final AppointmentRepository api;
  final DailySelection selection;
  final bool desk;
  final VoidCallback onExit, onBook, onRegister, onDenied;
  final ValueChanged<String> onDetail;
  @override
  State<DailyDashboard> createState() => _DailyState();
}

class _DailyState extends State<DailyDashboard> with WidgetsBindingObserver {
  DailySelection get filter => widget.selection;
  DailySchedule? data;
  Timer? poll, tick;
  final elapsed = Stopwatch();
  final keys = <String, String>{};
  late final search = TextEditingController(text: filter.search);
  bool loading = false, foreground = true, acting = false;
  int failures = 0, generation = 0;
  String? message;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    refresh();
  }

  @override
  void dispose() {
    generation++;
    poll?.cancel();
    tick?.cancel();
    elapsed.stop();
    search.dispose();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    foreground = state == AppLifecycleState.resumed;
    poll?.cancel();
    tick?.cancel();
    if (foreground) {
      refresh();
    }
  }

  void schedule() {
    poll?.cancel();
    tick?.cancel();
    if (!mounted || !foreground || acting) return;
    poll = Timer(Duration(seconds: 30 << failures.clamp(0, 3)), () {
      if (ModalRoute.of(context)?.isCurrent == true) {
        refresh();
      } else {
        schedule();
      }
    });
    if (data != null) {
      tick = Timer.periodic(const Duration(seconds: 10), (_) {
        if (mounted && foreground) setState(() {});
      });
    }
  }

  bool denied(Object e) => [
    AuthFailure.session,
    AuthFailure.forbidden,
    AuthFailure.missing,
  ].contains(e);
  Future<void> refresh() async {
    if (loading || acting || !foreground) return;
    poll?.cancel();
    final ticket = generation;
    setState(() => loading = true);
    try {
      final next = DailySchedule(
        await widget.api.get(filter.path(widget.desk)),
      );
      if (!mounted || ticket != generation) return;
      data = next;
      failures = 0;
      elapsed
        ..reset()
        ..start();
    } catch (e) {
      if (!mounted || ticket != generation) return;
      if (denied(e)) {
        generation++;
        revoked = true;
        data = null;
        widget.onDenied();
        return;
      }
      failures++;
    } finally {
      if (mounted) {
        setState(() => loading = false);
        if (ticket != generation) {
          if (data == null && foreground && !revoked) unawaited(refresh());
        } else {
          schedule();
        }
      }
    }
  }

  bool revoked = false;
  void select(void Function() update) {
    if (acting) return;
    setState(() {
      generation++;
      data = null;
      failures = 0;
      message = null;
      update();
    });
    refresh();
  }

  String ranges(List rows) => rows
      .map((r) => "${clock(r['startMinute'])} – ${clock(r['endMinute'])}")
      .join(', ');
  String hours(Json d) {
    final work = ranges(d['working']);
    final exception = kinds[d['exception']];
    return [
      work.isEmpty ? 'Không có giờ làm việc' : 'Giờ làm việc · $work',
      if (exception != null) '$exception ${ranges(d['windows'])}',
    ].join('\n');
  }

  String activity(Json d, DailySchedule s) {
    final time = clinicTime(s.now).split(':').map(int.parse).toList();
    final minute = time.first * 60 + time.last;
    final working = (d['working'] as List).any(
      (w) => w['startMinute'] <= minute && w['endMinute'] > minute,
    );
    return [
      if (s.date == s.today && !working) 'Ngoài giờ làm việc',
      d['busy'] ? 'Đang khám' : 'Chưa có lượt khám đang thực hiện',
      "Đang chờ · ${d['waiting']}",
    ].join('\n');
  }

  Future<Json?> choose(DailyVisit v) async {
    final s = filter.date == null || data!.date == data!.today
        ? data!
        : DailySchedule(await widget.api.get('/daily-schedule'));
    if (!mounted) return null;
    return showDialog<Json>(
      context: context,
      builder: (ctx) => SimpleDialog(
        title: const Text('Phân công bác sĩ'),
        children: [
          const Padding(
            padding: EdgeInsets.all(PiBrand.inset),
            child: Text(
              'Không giữ chỗ lịch hẹn. Kiểm tra giờ làm việc và lượt đang khám trước khi chọn.',
            ),
          ),
          PiColumn(
            mainAxisSize: MainAxisSize.min,
            children: [
              for (final d in s.doctors)
                if (d['id'] != v.data['doctorId'])
                  ListTile(
                    title: Text(d['name']),
                    subtitle: Text('${hours(d)}\n${activity(d, s)}'),
                    onTap: () => Navigator.pop(ctx, d),
                  ),
            ],
          ),
          if (!s.doctors.any((d) => d['id'] != v.data['doctorId']))
            const ListTile(title: Text('Không có bác sĩ phù hợp')),
        ],
      ),
    );
  }

  Future<void> change(DailyVisit v, String op) async {
    if (acting || loading) return;
    setState(() {
      acting = true;
      message = null;
    });
    poll?.cancel();
    try {
      final assigning = op == 'assign' || op == 'reassign';
      final target = assigning ? await choose(v) : null;
      if (!mounted || (assigning && target == null)) return;
      final reason = await confirmChange(
        context,
        walkActions[op]!,
        [
          v.data['code'],
          v.data['patient'],
          if (target != null) target['name'],
        ].join(' · '),
        op == 'void',
      );
      if (!mounted || reason == null) return;
      final path = 'walk-ins/${v.id}/$op';
      final body = <String, dynamic>{
        'version': v.data['version'],
        if (target != null) 'doctorId': target['id'],
        if (reason.isNotEmpty) 'reason': reason,
      };
      final key = '$path$body';
      body['submissionId'] = keys.putIfAbsent(key, () => const Uuid().v4());
      await widget.api.post(path, body);
      if (!mounted) return;
      keys.remove(key);
      message = 'Đã cập nhật lượt tiếp nhận.';
    } catch (e) {
      if (!mounted) return;
      if (denied(e)) {
        revoked = true;
        widget.onDenied();
        return;
      }
      message = e == AuthFailure.conflict
          ? 'Dữ liệu đã thay đổi hoặc bác sĩ, bệnh nhân đang khám. Kiểm tra lượt hiện tại.'
          : 'Chưa xác nhận được thay đổi. Vui lòng thử lại.';
    } finally {
      if (mounted && !revoked) {
        setState(() => acting = false);
        await refresh();
      }
    }
  }

  Future<void> history(DailyVisit v) async {
    if (acting || loading) return;
    setState(() => acting = true);
    poll?.cancel();
    try {
      for (int page = 1; mounted; page++) {
        final r = await widget.api.get(
          '/walk-ins/${v.id}/history?page=$page&pageSize=20',
        );
        if (!mounted) return;
        final next = await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            scrollable: true,
            title: Text("${v.data['patient']} · ${v.data['code']}"),
            content: PiColumn(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text("Tiếp nhận · ${stamp(DateTime.parse(r['arrivedAt']))}"),
                if (r['voidedAt'] != null)
                  Text("Đã hủy · ${stamp(DateTime.parse(r['voidedAt']))}"),
                for (final e in r['items'])
                  ListTile(
                    title: Text(
                      const {
                        'WALK_IN_ASSIGNED': 'Phân công bác sĩ',
                        'WALK_IN_REASSIGNED': 'Đổi bác sĩ',
                        'WALK_IN_UNASSIGNED': 'Bỏ phân công',
                        'WALK_IN_STARTED': 'Bắt đầu khám',
                        'WALK_IN_COMPLETED': 'Hoàn thành buổi khám',
                      }[e['action']]!,
                    ),
                    subtitle: Text(
                      [
                        stamp(DateTime.parse(e['occurredAt'])),
                        for (final d in data!.doctors)
                          if (d['id'] == e['doctorId']) d['name'],
                      ].join(' · '),
                    ),
                  ),
              ],
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx),
                child: const Text('Đóng'),
              ),
              if (r['hasMore'])
                TextButton(
                  onPressed: () => Navigator.pop(ctx, true),
                  child: const Text('Tiếp theo'),
                ),
            ],
          ),
        );
        if (next != true) break;
      }
    } catch (e) {
      if (mounted) {
        if (denied(e)) {
          revoked = true;
          widget.onDenied();
        } else {
          message = 'Không tải được lịch sử.';
        }
      }
    } finally {
      if (mounted && !revoked) {
        setState(() => acting = false);
        schedule();
      }
    }
  }

  Widget visit(DailyVisit v) {
    final r = v.data, minutes = v.minutes(elapsed.elapsed);
    final busy = data!.doctors.any(
      (d) => d['id'] == r['doctorId'] && d['busy'],
    );
    return piCard(
      child: PiColumn(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            "${r['code']} · ${r['patient']}",
            style: Theme.of(context).textTheme.titleMedium,
          ),
          Text(
            [
              if (r['carryOver']) 'Từ ngày trước',
              v.scheduled ? 'Có lịch hẹn' : 'Đến trực tiếp',
              operationalLabel(v.status),
            ].join(' · '),
          ),
          if (v.scheduled && filter.timeline && !filter.queue)
            Text(
              ['NO_SHOW', 'CANCELLED', 'REJECTED'].contains(v.status)
                  ? 'Không giữ chỗ'
                  : 'Khung giờ đã giữ',
            ),
          if (v.scheduled) Text("${Slot(r).label} · ${r['service']}"),
          Text(r['doctor'] ?? 'Chưa phân công'),
          if (v.scheduled &&
              busy &&
              ['PENDING', 'CONFIRMED', 'CHECKED_IN'].contains(v.status))
            const Text('Bác sĩ đang khám lượt khác'),
          if (r['arrivedAt'] != null)
            Text(
              "Đến · ${stamp(DateTime.parse(r['arrivedAt']))}${minutes == null ? '' : ' · Chờ $minutes phút'}",
            ),
          if (r['startedAt'] != null)
            Text("Bắt đầu · ${stamp(DateTime.parse(r['startedAt']))}"),
          if (r['completedAt'] != null)
            Text("Hoàn thành · ${stamp(DateTime.parse(r['completedAt']))}"),
          Wrap(
            spacing: PiBrand.gap,
            runSpacing: PiBrand.gap,
            children: [
              if (!widget.desk &&
                  (v.status == 'IN_PROGRESS' ||
                      r['clinicalStatus'] == 'SIGNED'))
                TextButton(
                  key: ValueKey('clinical-${v.id}'),
                  onPressed: () async {
                    await context.push('/clinical', extra: v);
                    if (mounted) await refresh();
                  },
                  child: Text(
                    v.status == 'IN_PROGRESS' ? 'Khám bệnh' : 'Hồ sơ khám',
                  ),
                ),
              if (v.scheduled)
                TextButton(
                  onPressed: () => widget.onDetail(v.id),
                  child: const Text('Xem lịch hẹn'),
                )
              else ...[
                TextButton(
                  onPressed: () => history(v),
                  child: const Text('Lịch sử tiếp nhận'),
                ),
                for (final op in v.actions)
                  if (walkActions.containsKey(op) &&
                      widget.desk != ['start', 'complete'].contains(op))
                    TextButton(
                      onPressed: () => change(v, op),
                      child: Text(walkActions[op]!),
                    ),
              ],
            ],
          ),
        ],
      ),
    );
  }

  Widget dropdown(
    String label,
    String? value,
    Map<String, String> options,
    ValueChanged<String?> update,
  ) => piSelectField<String>(
    key: ValueKey((label, value)),
    initialValue: options.containsKey(value) ? value : null,
    isExpanded: true,
    decoration: InputDecoration(labelText: label),
    items: [
      const DropdownMenuItem(value: null, child: Text('Tất cả')),
      for (final e in options.entries)
        DropdownMenuItem(
          value: e.key,
          child: Text(e.value, overflow: TextOverflow.ellipsis),
        ),
    ],
    onChanged: (v) => select(() => update(v)),
  );
  List<Widget> timeline(DailySchedule s) {
    final rows = <Widget>[];
    for (final d in s.doctors) {
      if (filter.doctorId != null && filter.doctorId != d['id']) continue;
      rows.add(Text(d['name'], style: Theme.of(context).textTheme.titleLarge));
      rows.add(Text(hours(d)));
      final blocks = <(int, Widget)>[];
      void interval(int start, int end, bool work) {
        if (end > start) {
          blocks.add((
            start,
            Container(
              padding: const EdgeInsets.all(PiBrand.inset),
              color: work
                  ? Theme.of(context).colorScheme.secondaryContainer
                  : Theme.of(context).colorScheme.surfaceContainerHighest,
              child: Text(
                '${clock(start)} – ${clock(end)} · ${work ? 'Giờ làm việc' : 'Ngoài giờ làm việc'}',
              ),
            ),
          ));
        }
      }

      int last = 0;
      for (final w in d['working']) {
        interval(last, w['startMinute'], false);
        interval(w['startMinute'], w['endMinute'], true);
        last = w['endMinute'];
      }
      interval(last, 1440, false);
      int minute(DateTime date) {
        final t = clinicTime(date).split(':');
        return int.parse(t.first) * 60 + int.parse(t.last);
      }

      if (s.today == s.date) {
        blocks.add((minute(s.now), Text('● Bây giờ · ${clinicTime(s.now)}')));
      }
      for (final v in s.items.where(
        (v) =>
            v.scheduled &&
            v.data['doctorId'] == d['id'] &&
            !v.data['carryOver'],
      )) {
        blocks.add((minute(DateTime.parse(v.data['start'])), visit(v)));
      }
      blocks.sort((a, b) => a.$1.compareTo(b.$1));
      rows.addAll(blocks.map((b) => b.$2));
    }
    return rows;
  }

  List<Widget> section(String title, Iterable<DailyVisit> visits) =>
      visits.isEmpty
      ? []
      : [
          Text(title, style: Theme.of(context).textTheme.titleMedium),
          ...visits.map(visit),
        ];
  List<Widget> content(DailySchedule s) {
    final date = DateTime.parse('${s.date}T00:00:00Z');
    void shift(int days) =>
        select(() => filter.date = keyDate(date.add(Duration(days: days))));
    final summary = s.summary;
    final main = s.items.where(
      (v) => !v.data['carryOver'] && v.status != 'IN_PROGRESS',
    );
    final queue = s.waiting.where((v) => !v.data['carryOver']);
    return [
      Wrap(
        spacing: PiBrand.gap,
        runSpacing: PiBrand.gap,
        alignment: WrapAlignment.center,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          IconButton(
            tooltip: 'Ngày trước',
            onPressed: s.date == '2000-01-01' ? null : () => shift(-1),
            icon: const Icon(Icons.chevron_left),
          ),
          TextButton(
            onPressed: () async {
              final picked = await showDatePicker(
                context: context,
                initialDate: date,
                firstDate: DateTime(2000),
                lastDate: DateTime(2099, 12, 31),
              );
              if (mounted && picked != null) {
                select(() => filter.date = keyDate(picked));
              }
            },
            child: Text(s.date),
          ),
          IconButton(
            tooltip: 'Ngày sau',
            onPressed: s.date == '2099-12-31' ? null : () => shift(1),
            icon: const Icon(Icons.chevron_right),
          ),
          TextButton(
            onPressed: () => select(() => filter.date = null),
            child: const Text('Hôm nay'),
          ),
        ],
      ),
      Text("Cập nhật · ${stamp(s.now)}"),
      if (widget.desk)
        Wrap(
          spacing: PiBrand.gap,
          runSpacing: PiBrand.gap,
          children: [
            TextButton(
              onPressed: widget.onBook,
              child: const Text('Đặt lịch hẹn'),
            ),
            TextButton(
              onPressed: widget.onRegister,
              child: const Text('Tiếp nhận bệnh nhân'),
            ),
            TextButton(
              onPressed: () => select(() {
                filter.queue = true;
                filter.source = null;
                filter.doctorId = null;
                filter.status = 'WAITING';
                filter.search = '';
                search.clear();
              }),
              child: const Text('Chưa phân công'),
            ),
          ],
        ),
      piCard(
        color: Theme.of(context).colorScheme.primaryContainer,
        child: piExpansion(
          title: Text(
            "Đang chờ ${summary['waiting']} · Đang khám ${summary['current']} · Hoàn thành ${summary['completed']}",
          ),
          subtitle: Text(
            "Lịch hẹn ${summary['appointments']['total']} · Đến trực tiếp ${summary['walkIns']['total']}",
          ),
          children: [
            for (final key in ['appointments', 'walkIns'])
              ListTile(
                title: Text(
                  key == 'appointments' ? 'Có lịch hẹn' : 'Đến trực tiếp',
                ),
                subtitle: Text(
                  [
                    for (final e in (summary[key]['statuses'] as Json).entries)
                      '${operationalLabel(e.key)} · ${e.value}',
                  ].join('\n'),
                ),
              ),
          ],
        ),
      ),
      Wrap(
        spacing: PiBrand.gap,
        runSpacing: PiBrand.gap,
        children: [
          ChoiceChip(
            label: const Text('Danh sách'),
            selected: !filter.queue && !filter.timeline,
            onSelected: (_) => setState(() {
              filter.timeline = false;
              filter.queue = false;
            }),
          ),
          ChoiceChip(
            label: const Text('Dòng thời gian'),
            selected: !filter.queue && filter.timeline,
            onSelected: (_) => setState(() {
              filter.timeline = true;
              filter.queue = false;
            }),
          ),
          ChoiceChip(
            label: const Text('Danh sách chờ'),
            selected: filter.queue,
            onSelected: (_) => setState(() => filter.queue = true),
          ),
        ],
      ),
      if (widget.desk)
        dropdown('Bác sĩ', filter.doctorId, {
          for (final d in s.doctors) d['id']: d['name'],
        }, (v) => filter.doctorId = v),
      TextField(
        controller: search,
        maxLength: 80,
        decoration: InputDecoration(
          labelText: 'Tên bệnh nhân hoặc mã',
          counterText: '',
          suffixIcon: IconButton(
            tooltip: 'Tìm kiếm',
            onPressed: () => select(() => filter.search = search.text.trim()),
            icon: const Icon(Icons.search),
          ),
        ),
        onSubmitted: (v) => select(() => filter.search = v.trim()),
      ),
      dropdown('Nguồn', filter.source, {
        'APPOINTMENT': 'Có lịch hẹn',
        'WALK_IN': 'Đến trực tiếp',
      }, (v) => filter.source = v),
      dropdown('Trạng thái', filter.status, {
        for (final a in AppointmentStatus.values) a.code: a.label,
        ...walkLabels,
      }, (v) => filter.status = v),
      if (!widget.desk || filter.doctorId != null)
        for (final d in s.doctors)
          if (!widget.desk || filter.doctorId == d['id'])
            Text("${d['name']}\n${hours(d)}"),
      ...section(
        'Đang khám',
        s.current.where(
          (v) =>
              !filter.timeline ||
              filter.queue ||
              !v.scheduled ||
              v.data['carryOver'],
        ),
      ),
      if (filter.timeline && !filter.queue)
        ...section(
          'Bác sĩ không còn hoạt động',
          main.where(
            (v) =>
                v.scheduled &&
                !s.doctors.any((d) => d['id'] == v.data['doctorId']),
          ),
        ),
      ...section(
        'Từ ngày trước',
        (filter.queue ? s.waiting : s.items).where(
          (v) => v.data['carryOver'] && v.status != 'IN_PROGRESS',
        ),
      ),
      if (filter.queue) ...[
        if (s.waiting.isEmpty) const Text('Không có bệnh nhân chờ'),
        ...queue.map(visit),
      ] else ...[
        if (s.items.isEmpty) const Text('Không có lượt khám'),
        if (filter.timeline)
          ...timeline(s)
        else
          ...section('Có lịch hẹn', main.where((v) => v.scheduled)),
        ...section(
          'Đến trực tiếp · Không giữ chỗ',
          main.where((v) => !v.scheduled),
        ),
      ],
    ];
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      leading: BackButton(onPressed: widget.onExit),
      title: Text(
        filter.queue
            ? 'Danh sách chờ'
            : widget.desk
            ? 'Lịch khám hôm nay'
            : 'Lịch khám của tôi',
        style: Theme.of(context).textTheme.titleMedium,
        maxLines: 2,
      ),
      actions: [
        IconButton(
          tooltip: 'Làm mới',
          onPressed: refresh,
          icon: const Icon(Icons.refresh),
        ),
      ],
    ),
    body: SafeArea(
      child: RefreshIndicator(
        onRefresh: refresh,
        child: PiScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          child: AbsorbPointer(
            absorbing: acting,
            child: PiColumn(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (loading) const LinearProgressIndicator(),
                if (failures > 0) ...[
                  Text(
                    data == null
                        ? 'Không tải được lịch khám.'
                        : 'Dữ liệu có thể đã cũ.',
                  ),
                  TextButton(onPressed: refresh, child: const Text('Thử lại')),
                ],
                if (message != null) Text(message!),
                if (data case final s?) ...content(s),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}
