import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../auth/auth_repository.dart';
import '../../auth/session.dart';
import '../../roles/roles.dart';
import '../../patients/presentation/form.dart' show confirm;
import '../domain/schedule.dart';
import '../data/repository.dart';
import 'editor.dart';

enum _View {
  week('Lịch làm việc bác sĩ'),
  daily('Lịch theo ngày'),
  exceptions('Ngoại lệ lịch làm việc'),
  edit('Thiết lập lịch làm việc'),
  change('Thay đổi lịch theo ngày'),
  preview('Khung giờ khả dụng'),
  settings('Cài đặt lịch khám'),
  audit('Lịch sử thay đổi');

  const _View(this.title);
  final String title;
}

class ScheduleScreen extends ConsumerWidget {
  const ScheduleScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    final user = ref.watch(sessionProvider).value;
    if (access == null || !access.schedule || user == null) {
      return const SizedBox.shrink();
    }
    final id = access.clinic!.id;
    return _Board(
      key: ValueKey((user.email, id, access.role)),
      access: access,
      repo: ref.watch(schedulesProvider(id)),
    );
  }
}

class _Board extends ConsumerStatefulWidget {
  const _Board({super.key, required this.access, required this.repo});
  final Access access;
  final DoctorScheduleRepository repo;
  @override
  ConsumerState<_Board> createState() => _State();
}

class _State extends ConsumerState<_Board> {
  _View view = _View.week;
  List<Doctor> doctors = [];
  Doctor? selected;
  Schedule? schedule;
  Settings? settings;
  List<Json> logs = [];
  int page = 1;
  DateTime date = clinicDay(DateTime.now());
  final duration = TextEditingController(text: '45');
  bool busy = false, dirty = false;
  String? error;
  String kind = kinds.keys.first;
  List<List<Shift>> draft = [];
  late final AppLifecycleListener lifecycle;
  bool get editing => view == _View.edit || view == _View.change;
  bool get canEdit =>
      widget.access.admin ||
      (widget.access.role == Role.doctor && selected?.own == true);
  DateTime get monday => date.subtract(Duration(days: date.weekday - 1));
  DoctorScheduleRepository get repo => widget.repo;
  @override
  void initState() {
    super.initState();
    lifecycle = AppLifecycleListener(
      onResume: () {
        ref.read(accessProvider.notifier).refresh();
      },
    );
    load(refresh: true);
  }

  @override
  void dispose() {
    lifecycle.dispose();
    duration.dispose();
    super.dispose();
  }

  Future<void> load({
    bool refresh = false,
    Future<void> Function()? write,
  }) async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      if (write != null) {
        await write();
        if (!mounted) return;
        dirty = false;
        view = _View.week;
      }
      if (refresh) {
        doctors = await repo.doctors();
        if (!mounted) return;
        selected =
            doctors.where((d) => d.id == selected?.id).firstOrNull ??
            doctors.where((d) => d.own).firstOrNull ??
            doctors.firstOrNull;
      }
      if (view == _View.settings) {
        settings = await repo.settings();
      } else if (view == _View.audit) {
        logs = await repo.audit(page);
      } else if (selected != null) {
        final preview = view == _View.preview;
        final minutes = int.tryParse(duration.text);
        if (preview && (minutes == null || minutes < 1 || minutes > 1440)) {
          error = 'Nhập từ 1 đến 1440 phút.';
          return;
        }
        schedule = await repo.read(
          selected!.id,
          preview ? date : monday,
          duration: preview ? minutes : null,
        );
      }
    } catch (e) {
      if (!mounted) return;
      if (e == AuthFailure.forbidden || e == AuthFailure.session) {
        ref.invalidate(accessProvider);
        context.go('/denied');
        return;
      }
      if (e == AuthFailure.conflict || e == AuthFailure.missing) {
        view = _View.week;
        dirty = false;
        error = 'Lịch đã thay đổi. Tải lại trước khi chỉnh sửa.';
      } else {
        error = e == AuthFailure.invalid
            ? 'Dữ liệu không hợp lệ.'
            : 'Không thể tải hoặc lưu lịch. Kiểm tra kết nối.';
      }
    } finally {
      if (mounted) {
        setState(() {
          busy = false;
        });
      }
    }
  }

  Future<void> back() async {
    if (busy) return;
    if (dirty &&
        !await confirm(
          context,
          'Bỏ thay đổi?',
          'Dữ liệu chưa lưu sẽ bị mất.',
        )) {
      return;
    }
    if (!mounted) return;
    if (view == _View.week) {
      context.go('/');
      return;
    }
    dirty = false;
    open(_View.week);
  }

  void open(_View next, [DateTime? day]) {
    view = next;
    if (day != null) date = day;
    if (next == _View.audit) page = 1;
    load();
  }

  Future<void> pick() async {
    final value = await showDatePicker(
      context: context,
      initialDate: DateTime(date.year, date.month, date.day),
      firstDate: DateTime(2000, 1, 3),
      lastDate: DateTime(2099, 12, 27).subtract(const Duration(days: 1)),
    );
    if (value != null && mounted) {
      final next = DateTime.utc(value.year, value.month, value.day);
      if (view == _View.change) {
        if (next == date) return;
        if (dirty &&
            !await confirm(
              context,
              'Bỏ thay đổi?',
              'Chuyển ngày sẽ bỏ thay đổi chưa lưu.',
            )) {
          return;
        }
        if (!mounted) return;
        dirty = false;
        date = next;
        view = _View.week;
        await load();
        if (mounted && error == null) {
          edit(schedule!.days[date.weekday - 1]);
        }
      } else {
        open(view, next);
      }
    }
  }

  void edit([ScheduleDay? day]) {
    setState(() {
      dirty = false;
      if (day == null) {
        view = _View.edit;
        draft = [
          for (final rows in schedule!.weekly) [...rows],
        ];
      } else {
        date = day.date;
        view = _View.change;
        kind = day.kind ?? kinds.keys.first;
        draft = [
          [...day.changes],
        ];
      }
    });
  }

  Future<void> remove(ScheduleDay day) async {
    if (await confirm(
          context,
          'Xóa ngoại lệ?',
          'Khôi phục giờ làm việc theo tuần.',
        ) &&
        mounted) {
      await load(
        write: () =>
            repo.save(selected!.id, schedule!.version, [], date: day.date),
      );
    }
  }

  Widget action(_View v) => TextButton(
    onPressed: () => v == _View.edit ? edit() : open(v),
    child: Text(v.title),
  );
  Widget selector() => DropdownButton<String>(
    value: selected!.id,
    isExpanded: true,
    items: [
      for (final doc in doctors)
        DropdownMenuItem(
          value: doc.id,
          child: Text(
            '${doc.name}${doc.own ? " (Tôi)" : ""}',
            overflow: TextOverflow.ellipsis,
          ),
        ),
    ],
    onChanged: (id) {
      selected = doctors.firstWhere((d) => d.id == id);
      load();
    },
  );
  Widget navigation() => Row(
    children: [
      IconButton(
        tooltip: 'Tuần trước',
        onPressed: monday.year == 2000 && monday.month == 1 && monday.day <= 7
            ? null
            : () => open(view, date.subtract(const Duration(days: 7))),
        icon: const Icon(Icons.chevron_left),
      ),
      Expanded(
        child: TextButton(
          onPressed: pick,
          child: Text(
            '${keyDate(monday)} – ${keyDate(monday.add(const Duration(days: 6)))}',
            textAlign: TextAlign.center,
          ),
        ),
      ),
      IconButton(
        tooltip: 'Tuần sau',
        onPressed: monday.add(const Duration(days: 13)).year > 2099
            ? null
            : () => open(view, date.add(const Duration(days: 7))),
        icon: const Icon(Icons.chevron_right),
      ),
      TextButton(
        onPressed: () => open(view, clinicDay(DateTime.now())),
        child: const Text('Hôm nay'),
      ),
    ],
  );
  Widget dayCard(ScheduleDay day) {
    final r = day.working;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: TextButton(
                    onPressed: () => open(_View.daily, day.date),
                    child: Text(
                      '${weekdays[day.date.weekday - 1]} · ${keyDate(day.date)}',
                    ),
                  ),
                ),
                if (canEdit)
                  IconButton(
                    tooltip: 'Thay đổi lịch theo ngày',
                    onPressed: () => edit(day),
                    icon: const Icon(Icons.edit_calendar_outlined),
                  ),
                if (canEdit && day.kind != null)
                  IconButton(
                    tooltip: 'Xóa ngoại lệ',
                    onPressed: () => remove(day),
                    icon: const Icon(Icons.delete_outline),
                  ),
              ],
            ),
            if (day.kind != null)
              Text(
                kinds[day.kind]!,
                style: TextStyle(
                  color: Theme.of(context).colorScheme.primary,
                  fontWeight: FontWeight.bold,
                ),
              ),
            if (day.kind == 'BLOCK_INTERVALS')
              Text('Tạm nghỉ: ${day.changes.join(", ")}'),
            if (r.isEmpty) const Text('Không làm việc'),
            for (var i = 0; i < r.length; i++) ...[
              if (i > 0)
                Text(
                  'Nghỉ ${clock(r[i - 1].end)} – ${clock(r[i].start)}',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              Text(
                r[i].toString(),
                style: Theme.of(context).textTheme.titleMedium,
              ),
            ],
          ],
        ),
      ),
    );
  }

  List<Widget> editor() {
    final weekly = view == _View.edit;
    final off = !weekly && kind == 'FULL_DAY_OFF';
    final ready =
        off ||
        ((weekly || draft.first.isNotEmpty) &&
            draft.every(valid) &&
            draft.expand((r) => r).length <= 112);
    return [
      Text(selected!.name),
      if (!weekly) ...[
        TextButton(onPressed: pick, child: Text(keyDate(date))),
        DropdownButton<String>(
          value: kind,
          isExpanded: true,
          items: [
            for (final k in kinds.entries)
              DropdownMenuItem(value: k.key, child: Text(k.value)),
          ],
          onChanged: (v) => setState(() {
            dirty = true;
            kind = v!;
          }),
        ),
        if (!off)
          Text(
            kind == 'BLOCK_INTERVALS'
                ? 'Khoảng giờ nghỉ'
                : 'Giờ làm việc thay thế',
          ),
      ],
      if (!off)
        for (var i = 0; i < draft.length; i++)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(8),
              child: Column(
                children: [
                  if (weekly)
                    Text(
                      weekdays[i],
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                  Intervals(
                    rows: draft[i],
                    onChange: (rows) => setState(() {
                      draft[i] = rows;
                      dirty = true;
                    }),
                    copy: !weekly
                        ? null
                        : () async {
                            final days = await copyDays(context, i);
                            if (days != null && mounted) {
                              setState(() {
                                for (final day in days) {
                                  draft[day] = [...draft[i]];
                                }
                                dirty = true;
                              });
                            }
                          },
                  ),
                ],
              ),
            ),
          ),
      if (!ready) const Text('Kiểm tra các khoảng giờ trước khi lưu.'),
      Row(
        mainAxisAlignment: MainAxisAlignment.end,
        children: [
          TextButton(onPressed: back, child: const Text('Hủy')),
          FilledButton(
            onPressed: !ready
                ? null
                : () => load(
                    write: () => repo.save(
                      selected!.id,
                      schedule!.version,
                      off ? [] : draft,
                      date: weekly ? null : date,
                      kind: weekly ? null : kind,
                    ),
                  ),
            child: const Text('Lưu'),
          ),
        ],
      ),
    ];
  }

  List<Widget> body() {
    if (editing) return editor();
    if (view == _View.settings) {
      final current = settings!;
      return [
        Text('Múi giờ: ${current.zone}'),
        for (final n in [5, 10, 15, 20, 30, 60])
          ListTile(
            title: Text('$n phút'),
            trailing: current.step == n ? const Icon(Icons.check) : null,
            onTap: current.step == n
                ? null
                : () async {
                    if (await confirm(
                          context,
                          'Đổi bước thời gian?',
                          'Áp dụng $n phút cho toàn phòng khám.',
                        ) &&
                        mounted) {
                      await load(
                        write: () => repo.configure(current.version, n),
                      );
                    }
                  },
          ),
      ];
    }
    if (view == _View.audit) {
      return [
        if (logs.isEmpty) const Text('Chưa có thay đổi'),
        for (final log in logs)
          ListTile(
            title: Text(
              const {
                    'DOCTOR_WEEKLY_SCHEDULE_UPDATED': 'Cập nhật lịch tuần',
                    'DOCTOR_SCHEDULE_EXCEPTION_CREATED': 'Thêm ngoại lệ',
                    'DOCTOR_SCHEDULE_EXCEPTION_UPDATED': 'Sửa ngoại lệ',
                    'DOCTOR_SCHEDULE_EXCEPTION_REMOVED': 'Xóa ngoại lệ',
                    'CLINIC_SCHEDULING_SETTINGS_UPDATED': 'Đổi bước thời gian',
                  }[log['action']] ??
                  'Thay đổi',
            ),
            subtitle: Text(
              '${log["occurredAt"]}\nNgười sửa: ${log["actorId"]}\n${log["doctorId"] ?? "Phòng khám"} · v${log["version"]}',
            ),
          ),
        Row(
          children: [
            TextButton(
              onPressed: page == 1
                  ? null
                  : () {
                      page--;
                      load();
                    },
              child: const Text('Trước'),
            ),
            TextButton(
              onPressed: logs.length < 20
                  ? null
                  : () {
                      page++;
                      load();
                    },
              child: const Text('Sau'),
            ),
          ],
        ),
      ];
    }
    return [
      if (view == _View.week && widget.access.admin)
        Wrap(children: [action(_View.settings), action(_View.audit)]),
      if (selected == null)
        const Text('Chưa có bác sĩ')
      else ...[
        selector(),
        if (view == _View.preview) ...[
          const Text(
            'Dự kiến theo lịch làm việc, chưa kiểm tra trùng lịch hẹn.',
          ),
          TextButton(onPressed: pick, child: Text(keyDate(date))),
          TextField(
            controller: duration,
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(labelText: 'Thời lượng (phút)'),
            onChanged: (_) => setState(() {
              schedule = null;
            }),
          ),
          FilledButton(
            onPressed: () => load(),
            child: const Text('Xem khung giờ'),
          ),
          if (schedule != null && error == null)
            if (schedule!.slots.isEmpty)
              const Text('Không có khung giờ khả dụng')
            else
              Wrap(
                spacing: 6,
                children: [
                  for (final s in schedule!.slots) Chip(label: Text(s.label)),
                ],
              ),
        ] else ...[
          if (view == _View.week)
            Wrap(
              children: [
                if (canEdit) action(_View.edit),
                action(_View.exceptions),
                action(_View.preview),
              ],
            ),
          if (view == _View.daily) ...[
            TextButton(onPressed: pick, child: Text(keyDate(date))),
            action(_View.preview),
          ] else
            navigation(),
          if (view == _View.exceptions &&
              schedule!.days.every((d) => d.kind == null))
            const Text('Tuần này không có ngoại lệ'),
          for (final d in schedule!.days)
            if (view == _View.week ||
                view == _View.daily && date == d.date ||
                view == _View.exceptions && d.kind != null)
              dayCard(d),
        ],
      ],
    ];
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: false,
    onPopInvokedWithResult: (popped, _) {
      if (!popped) back();
    },
    child: Scaffold(
      appBar: AppBar(
        leading: BackButton(onPressed: back),
        title: Text(
          view.title,
          maxLines: 2,
          style: Theme.of(context).textTheme.titleMedium,
        ),
      ),
      body: SafeArea(
        child: busy
            ? const Center(child: CircularProgressIndicator())
            : RefreshIndicator(
                onRefresh: editing ? () async {} : () => load(refresh: true),
                child: SingleChildScrollView(
                  key: ValueKey(view),
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (error != null) ...[
                        Text(error!),
                        if (!editing)
                          TextButton(
                            onPressed: () => load(refresh: true),
                            child: const Text('Tải lại'),
                          ),
                      ],
                      if (error == null ||
                          editing ||
                          view == _View.preview && selected != null)
                        ...body(),
                    ],
                  ),
                ),
              ),
      ),
    ),
  );
}
