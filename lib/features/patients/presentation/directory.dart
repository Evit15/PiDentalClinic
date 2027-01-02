import 'package:pi_dental_clinic/brand/layout.dart';

import '../../billing/billing.dart';
import '../../patient_access/screens.dart';

import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../roles/roles.dart';
import '../../auth/auth_repository.dart';
import '../data/patient_api.dart';
import '../domain/patient.dart';
import 'form.dart';

class PatientDirectory extends ConsumerWidget {
  const PatientDirectory({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null || !access.directory) return const SizedBox.shrink();
    final clinic = access.clinic!.id;
    return _Directory(
      key: ValueKey((clinic, access.role)),
      access: access,
      repo: ref.watch(patientRepositoryProvider(clinic)),
    );
  }
}

class _Directory extends ConsumerStatefulWidget {
  const _Directory({super.key, required this.access, required this.repo});
  final PatientRepository repo;
  final Access access;
  @override
  ConsumerState<_Directory> createState() => _DirectoryState();
}

class _DirectoryState extends ConsumerState<_Directory> {
  late final AppLifecycleListener lifecycle;
  final search = TextEditingController();
  Timer? timer;
  int page = 1, historyPage = 1, generation = 0;
  bool archived = false, loading = false, editing = false;
  Object? error;
  PatientPage? list;
  Patient? current;
  HistoryPage? history;
  VoidCallback? retry;

  @override
  void initState() {
    super.initState();
    lifecycle = AppLifecycleListener(
      onResume: () {
        if (mounted) {
          unawaited(ref.read(accessProvider.notifier).refresh());
        }
      },
    );
    unawaited(fetch());
  }

  @override
  void dispose() {
    generation++;
    timer?.cancel();
    lifecycle.dispose();
    search.dispose();
    super.dispose();
  }

  void denied() {
    if (!mounted) return;
    generation++;
    timer?.cancel();
    setState(() {
      current = null;
      history = null;
      list = null;
      editing = false;
    });
    context.go('/denied');
    unawaited(ref.read(accessProvider.notifier).refresh());
  }

  Future<void> perform(
    Future<void> Function(int) job,
    VoidCallback recover,
  ) async {
    final ticket = ++generation;
    setState(() {
      loading = true;
      error = null;
      retry = recover;
    });
    try {
      await job(ticket);
    } catch (e) {
      if (!mounted || ticket != generation) return;
      if (e == AuthFailure.forbidden || e == AuthFailure.session) {
        denied();
        return;
      }
      error = e;
    } finally {
      if (mounted && ticket == generation) setState(() => loading = false);
    }
  }

  Future<void> fetch() {
    timer?.cancel();
    current = null;
    history = null;
    list = null;
    editing = false;
    return perform((ticket) async {
      final result = await widget.repo.list(search.text.trim(), page, archived);
      if (ticket == generation) list = result;
    }, fetch);
  }

  void open(String id) {
    timer?.cancel();
    perform((ticket) async {
      final p = await widget.repo.get(id);
      if (ticket == generation) {
        current = p;
        history = null;
        list = null;
        editing = false;
      }
    }, () => open(id));
  }

  void saved(Patient p) {
    setState(() {
      current = p;
      list = null;
      editing = false;
      page = 1;
      error = null;
    });
    ScaffoldMessenger.of(context)
      ..clearSnackBars()
      ..showSnackBar(
        SnackBar(
          content: const Text('Đã lưu hồ sơ.'),
          duration: const Duration(seconds: 1),
        ),
      );
  }

  Future<void> toggle(Patient p) async {
    final ok = await confirm(
      context,
      p.archived ? 'Khôi phục hồ sơ?' : 'Lưu trữ hồ sơ?',
      p.archived
          ? 'Hồ sơ sẽ xuất hiện trong danh sách đang hoạt động.'
          : 'Hồ sơ được giữ lại và quản trị viên có thể khôi phục sau.',
    );
    if (!mounted || !ok) return;
    await perform((ticket) async {
      final next = await widget.repo.toggle(p);
      if (ticket == generation) {
        archived = false;
        search.clear();
        saved(next);
      }
    }, () => open(p.id));
  }

  void events(Patient p, int number) {
    perform((ticket) async {
      final result = await widget.repo.history(p.id, number);
      if (ticket == generation) {
        history = result;
        historyPage = number;
      }
    }, () => events(p, number));
  }

  void back() {
    if (history != null) {
      generation++;
      setState(() {
        history = null;
        error = null;
        loading = false;
      });
    } else if (current != null) {
      fetch();
    } else {
      context.go('/');
    }
  }

  Widget pages(int number, bool more, ValueChanged<int> go) => Row(
    spacing: PiBrand.gap,
    mainAxisAlignment: MainAxisAlignment.center,
    children: [
      IconButton(
        tooltip: 'Trang trước',
        onPressed: number > 1 ? () => go(number - 1) : null,
        icon: const Icon(Icons.chevron_left),
      ),
      Text('Trang $number'),
      IconButton(
        tooltip: 'Trang sau',
        onPressed: more ? () => go(number + 1) : null,
        icon: const Icon(Icons.chevron_right),
      ),
    ],
  );
  Widget listing() => PiColumn(
    children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
        child: TextField(
          controller: search,
          autocorrect: false,
          enableSuggestions: false,
          decoration: const InputDecoration(
            prefixIcon: Icon(Icons.search),
            hintText: 'Tìm theo tên, SĐT hoặc mã bệnh nhân',
            border: OutlineInputBorder(),
          ),
          onChanged: (_) {
            timer?.cancel();
            generation++;
            setState(() {
              page = 1;
              list = null;
              loading = true;
              error = null;
            });
            timer = Timer(const Duration(milliseconds: 350), fetch);
          },
        ),
      ),
      if (widget.access.admin)
        SwitchListTile(
          title: const Text('Hồ sơ đã lưu trữ'),
          value: archived,
          onChanged: (v) {
            archived = v;
            page = 1;
            fetch();
          },
        ),
      if (widget.access.writePatients && !archived)
        Align(
          alignment: Alignment.centerRight,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: PiBrand.inset),
            child: FilledButton.icon(
              onPressed: loading
                  ? null
                  : () {
                      timer?.cancel();
                      setState(() => editing = true);
                    },
              icon: const Icon(Icons.person_add_alt),
              label: const Text('Thêm bệnh nhân'),
            ),
          ),
        ),
      Expanded(
        child: RefreshIndicator(
          onRefresh: fetch,
          child: PiList(
            physics: const AlwaysScrollableScrollPhysics(),
            children: [
              if (list?.items.isEmpty == true)
                const Padding(
                  padding: EdgeInsets.all(32),
                  child: Center(child: Text('Không tìm thấy bệnh nhân.')),
                ),
              for (final p in list?.items ?? <Patient>[])
                ListTile(
                  title: Text(p.name),
                  subtitle: Text(
                    [
                      p.code,
                      ?p.fields['phoneNumber'],
                      if (p.birth != null) displayDate(p.birth!),
                      p.statusText,
                    ].join(' · '),
                  ),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => open(p.id),
                ),
            ],
          ),
        ),
      ),
      if (list != null)
        pages(page, list!.hasMore, (n) {
          page = n;
          fetch();
        }),
    ],
  );
  Widget detail(Patient p) {
    final writer = widget.access.writePatients;
    return PiList(
      padding: const EdgeInsets.all(PiBrand.inset),
      children: [
        Text(p.name, style: Theme.of(context).textTheme.headlineSmall),
        Text('${p.code} · ${p.statusText}'),

        Wrap(
          spacing: PiBrand.gap,
          runSpacing: PiBrand.gap,
          children: [
            if (widget.access.billing)
              OutlinedButton(
                onPressed: () => context.go('/billing', extra: p),
                child: const Text('Lịch sử hóa đơn'),
              ),
            if (writer && !p.archived)
              FilledButton(
                onPressed: () => setState(() => editing = true),
                child: const Text('Chỉnh sửa'),
              ),
            if (widget.access.admin) ...[
              OutlinedButton(
                onPressed: () => toggle(p),
                child: Text(p.archived ? 'Khôi phục' : 'Lưu trữ'),
              ),
              TextButton(
                onPressed: () => events(p, 1),
                child: const Text('Lịch sử thay đổi'),
              ),
            ],
          ],
        ),
        if (writer) AccessScreen(review: true, patient: p.id),
        for (final key in labels.keys)
          if (key != 'fullName' &&
              (writer ||
                  ['phoneNumber', 'gender', 'dateOfBirth'].contains(key)))
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(labels[key]!),
              subtitle: Text(switch (key) {
                'gender' => genders[p.fields[key]] ?? '—',
                'dateOfBirth' =>
                  p.birth == null
                      ? '—'
                      : '${displayDate(p.birth!)} · ${ageAt(DateTime.parse(p.birth!), todayInClinic())} tuổi',
                _ => p.fields[key] ?? '—',
              }),
            ),
      ],
    );
  }

  Widget audit(HistoryPage value) => PiList(
    padding: const EdgeInsets.all(PiBrand.inset),
    children: [
      for (final e in value.items)
        ListTile(
          title: Text(
            const {
                  'PATIENT_CREATED': 'Tạo hồ sơ',
                  'PATIENT_UPDATED': 'Chỉnh sửa hồ sơ',
                  'PATIENT_ARCHIVED': 'Lưu trữ hồ sơ',
                  'PATIENT_RESTORED': 'Khôi phục hồ sơ',
                }[e['action']] ??
                'Thay đổi',
          ),
          subtitle: Text(
            "${DateTime.parse(e['occurredAt']).toLocal()}\nNgười thực hiện: ${e['actorId']}",
          ),
        ),
      pages(historyPage, value.hasMore, (n) => events(current!, n)),
    ],
  );
  @override
  Widget build(BuildContext context) {
    if (editing) {
      return PatientForm(
        repository: widget.repo,
        current: current,
        cancel: () {
          if (current == null) {
            fetch();
          } else {
            open(current!.id);
          }
        },
        saved: saved,
        denied: denied,
      );
    }
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (popped, _) {
        if (!popped) back();
      },
      child: Scaffold(
        appBar: AppBar(
          leading: BackButton(onPressed: back),
          title: Text(
            history != null
                ? 'Lịch sử thay đổi'
                : current == null
                ? 'Danh sách bệnh nhân'
                : 'Thông tin bệnh nhân',
          ),
        ),
        body: SafeArea(
          child: PiColumn(
            children: [
              if (loading) const LinearProgressIndicator(),
              Expanded(
                child: error != null
                    ? Center(
                        child: PiColumn(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(patientError(error)),
                            TextButton(
                              onPressed: retry,
                              child: const Text('Tải lại'),
                            ),
                          ],
                        ),
                      )
                    : current == null
                    ? listing()
                    : loading
                    ? const SizedBox.shrink()
                    : history != null
                    ? audit(history!)
                    : detail(current!),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
