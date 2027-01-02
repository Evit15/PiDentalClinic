import 'package:pi_dental_clinic/brand/layout.dart';
import 'package:pi_dental_clinic/brand/select.dart';

import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:timezone/timezone.dart' as tz;

import '../../../core/clinic_format.dart';
import '../../auth/auth_repository.dart';
import '../../auth/session.dart';
import '../../roles/roles.dart';
import '../../patients/presentation/form.dart' show confirm;
import '../domain/catalog.dart';
import '../data/service_repository.dart';
import 'form.dart';

class CatalogScreen extends ConsumerWidget {
  const CatalogScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    final user = ref.watch(sessionProvider).value;
    if (access == null || !access.catalog || user == null) {
      return const SizedBox.shrink();
    }
    final id = access.clinic!.id;
    return _Catalog(
      key: ValueKey((user.email, id, access.role)),
      access: access,
      repo: ref.watch(serviceRepositoryProvider(id)),
    );
  }
}

class _Catalog extends ConsumerStatefulWidget {
  const _Catalog({super.key, required this.access, required this.repo});
  final Access access;
  final ServiceRepository repo;
  @override
  ConsumerState<_Catalog> createState() => _State();
}

class _State extends ConsumerState<_Catalog> {
  final search = TextEditingController();
  Timer? timer;
  late final AppLifecycleListener lifecycle;
  int page = 1, historyPage = 1, generation = 0;
  bool groups = false,
      archived = false,
      editing = false,
      busy = false,
      more = false,
      audit = false;
  String? filter, error;
  List<ServiceCategory> choices = [];
  List<CatalogItem> items = [];
  CatalogItem? current;
  List<Json>? history;
  VoidCallback? retry;
  bool get editor => widget.access.editCatalog;
  @override
  void initState() {
    super.initState();
    lifecycle = AppLifecycleListener(
      onResume: () {
        if (mounted) ref.read(accessProvider.notifier).refresh();
      },
    );
    load(refresh: true);
  }

  @override
  void dispose() {
    lifecycle.dispose();
    timer?.cancel();
    search.dispose();
    super.dispose();
  }

  void denied() {
    ref.invalidate(accessProvider);
    context.go('/denied');
  }

  void toast(String value) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(value)));
  Future<void> run(
    Future<VoidCallback> Function() job,
    VoidCallback recover,
  ) async {
    timer?.cancel();
    final token = ++generation;
    setState(() {
      busy = true;
      error = null;
      retry = recover;
    });
    try {
      final apply = await job();
      if (mounted && token == generation) setState(apply);
    } catch (e) {
      if (!mounted || token != generation) return;
      if (e == AuthFailure.session || e == AuthFailure.forbidden) {
        denied();
        return;
      }
      error = switch (e) {
        AuthFailure.conflict =>
          'Dữ liệu đã thay đổi hoặc nhóm còn dịch vụ hoạt động. Hãy tải lại.',
        AuthFailure.invalid => 'Kiểm tra dữ liệu và trạng thái nhóm dịch vụ.',
        _ => 'Không thể tải dữ liệu. Vui lòng thử lại.',
      };
    } finally {
      if (mounted && token == generation) setState(() => busy = false);
    }
  }

  Future<void> load({bool refresh = false}) {
    current = null;
    history = null;
    editing = false;
    items = [];
    more = false;
    final term = search.text.trim();
    return run(() async {
      final options = refresh && !groups
          ? await widget.repo.choices()
          : choices;
      final selected = options.any((r) => r.id == filter) ? filter : null;
      final result = await widget.repo.list(
        groups,
        page,
        search: term,
        category: selected,
        archived: archived,
      );
      return () {
        choices = options;
        filter = selected;
        items = result.items;
        more = result.more;
      };
    }, () => load(refresh: true));
  }

  void reset(bool showGroups) {
    groups = showGroups;
    page = 1;
    archived = false;
    filter = null;
    search.clear();
    load(refresh: true);
  }

  void open(CatalogItem item) {
    run(() async {
      final row = await widget.repo.fetch(groups, item.id);
      return () {
        current = row;
        history = null;
      };
    }, () => load(refresh: true));
  }

  void edit() {
    ScaffoldMessenger.of(context).clearSnackBars();
    if (groups) {
      setState(() => editing = true);
      return;
    }
    run(() async {
      final options = await widget.repo.choices();
      return () {
        choices = options;
        if (options.isEmpty) {
          toast('Hãy tạo nhóm dịch vụ đang hoạt động trước.');
          return;
        }
        editing = true;
      };
    }, () => load(refresh: true));
  }

  void showHistory(bool events, int number) {
    final item = current!;
    run(() async {
      final result = await widget.repo.history(item, number, events);
      return () {
        history = result.items;
        audit = events;
        historyPage = number;
        more = result.more;
      };
    }, () => showHistory(events, number));
  }

  Future<void> toggle() async {
    final item = current!;
    final ok = await confirm(
      context,
      item.archived ? 'Khôi phục?' : 'Lưu trữ?',
      item.archived
          ? (groups
                ? 'Các dịch vụ đã lưu trữ sẽ không tự khôi phục.'
                : 'Nhóm dịch vụ phải đang hoạt động.')
          : (groups
                ? 'Hãy chuyển hoặc lưu trữ các dịch vụ đang hoạt động trước. Lịch sử vẫn được giữ.'
                : 'Dịch vụ sẽ không còn trong danh sách hoạt động. Lịch sử vẫn được giữ.'),
    );
    if (!mounted || !ok) return;
    await run(() async {
      final saved = await widget.repo.toggle(item);
      return () {
        current = saved;
        toast(saved.archived ? 'Đã lưu trữ' : 'Đã khôi phục');
      };
    }, () => open(item));
  }

  void back() {
    if (history != null) {
      setState(() {
        generation++;
        busy = false;
        history = null;
        error = null;
      });
    } else if (current != null) {
      load(refresh: true);
    } else if (groups) {
      reset(false);
    } else {
      context.go('/');
    }
  }

  Widget pager(int n, void Function(int) go) => Row(
    spacing: PiBrand.gap,
    mainAxisAlignment: MainAxisAlignment.center,
    children: [
      IconButton(
        tooltip: 'Trang trước',
        onPressed: n > 1 && !busy ? () => go(n - 1) : null,
        icon: const Icon(Icons.chevron_left),
      ),
      Text('Trang $n'),
      IconButton(
        tooltip: 'Trang sau',
        onPressed: more && !busy ? () => go(n + 1) : null,
        icon: const Icon(Icons.chevron_right),
      ),
    ],
  );
  Widget listing() => RefreshIndicator(
    onRefresh: () => load(refresh: true),
    child: PiList(
      key: ValueKey((groups, page)),
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.all(PiBrand.inset),
      children: [
        TextField(
          controller: search,
          maxLength: 150,
          decoration: InputDecoration(
            prefixIcon: const Icon(Icons.search),
            border: const OutlineInputBorder(),
            counterText: '',
            hintText: groups
                ? 'Tìm theo tên nhóm'
                : 'Tìm theo tên hoặc mã dịch vụ',
          ),
          onChanged: (_) {
            timer?.cancel();
            generation++;
            setState(() {
              page = 1;
              items = [];
              busy = true;
            });
            timer = Timer(const Duration(milliseconds: 320), () => load());
          },
        ),
        if (!groups) ...[
          piSelectField<String>(
            key: ValueKey(filter),
            isExpanded: true,
            initialValue: filter ?? '',
            decoration: const InputDecoration(
              labelText: 'Nhóm dịch vụ',
              border: OutlineInputBorder(),
            ),
            items: [
              const DropdownMenuItem(value: '', child: Text('Tất cả nhóm')),
              for (final g in choices)
                DropdownMenuItem(
                  value: g.id,
                  child: Text(g.name, overflow: TextOverflow.ellipsis),
                ),
            ],
            onChanged: (v) {
              filter = v == '' ? null : v;
              page = 1;
              load();
            },
          ),
        ],
        if (editor) ...[
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Xem mục đã lưu trữ'),
            value: archived,
            onChanged: (v) {
              archived = v;
              page = 1;
              load();
            },
          ),
          if (!archived)
            FilledButton.icon(
              onPressed: busy ? null : edit,
              icon: const Icon(Icons.add),
              label: Text(groups ? 'Thêm nhóm dịch vụ' : 'Thêm dịch vụ'),
            ),
        ],

        if (items.isEmpty && !busy && error == null)
          const Center(child: Text('Không có kết quả')),
        for (final row in items)
          piCard(
            child: ListTile(
              onTap: busy ? null : () => open(row),
              title: Text(row.name),
              subtitle: Text(summary(row)),
              trailing: const Icon(Icons.chevron_right),
            ),
          ),
        if (page > 1 || more)
          pager(page, (n) {
            page = n;
            load();
          }),
      ],
    ),
  );
  String summary(CatalogItem row) => row is Service
      ? '${row.code} · ${row.categoryName}\n${formatVnd(row.price)}${row.minutes == null ? '' : ' · ${row.minutes} phút'}\n${row.status}'
      : [row.status, ?row.description].join('\n');
  Widget detail(CatalogItem item) => PiList(
    padding: const EdgeInsets.all(PiBrand.inset),
    children: [
      Text(item.name, style: Theme.of(context).textTheme.headlineSmall),

      Text(summary(item), style: Theme.of(context).textTheme.titleMedium),
      if (item is Service && item.description != null) Text(item.description!),
      if (item is ServiceCategory) Text('Thứ tự: ${item.sortOrder}'),
      const Divider(height: 0),
      if (editor && !item.archived)
        FilledButton(
          onPressed: busy ? null : edit,
          child: const Text('Chỉnh sửa'),
        ),
      if (editor && !groups)
        OutlinedButton(
          onPressed: busy ? null : () => showHistory(false, 1),
          child: const Text('Lịch sử thay đổi giá'),
        ),
      if (widget.access.admin) ...[
        OutlinedButton(
          onPressed: busy ? null : () => showHistory(true, 1),
          child: const Text('Nhật ký thay đổi'),
        ),
        TextButton(
          onPressed: busy ? null : toggle,
          child: Text(item.archived ? 'Khôi phục' : 'Lưu trữ'),
        ),
      ],
    ],
  );
  String time(DateTime instant) {
    final local = tz.TZDateTime.from(
      instant,
      tz.getLocation('Asia/Ho_Chi_Minh'),
    );
    return '${formatClinicDate(instant)} ${local.hour.toString().padLeft(2, '0')}:${local.minute.toString().padLeft(2, '0')}';
  }

  Widget entry(Json row) {
    if (audit) {
      final name = const {
        'CREATED': 'Tạo mới',
        'UPDATED': 'Cập nhật',
        'ARCHIVED': 'Lưu trữ',
        'RESTORED': 'Khôi phục',
        'CHANGED': 'Đổi giá',
      }[(row['action'] as String).split('_').last];
      final labels = const {
        'name': 'Tên',
        'description': 'Mô tả',
        'sortOrder': 'Thứ tự',
        'categoryId': 'Nhóm',
        'currentPrice': 'Giá',
        'estimatedDurationMinutes': 'Thời gian',
        'status': 'Trạng thái',
        'archivedAt': 'Ngày lưu trữ',
        'archivedBy': 'Người lưu trữ',
      };
      final fields = (row['changedFields'] as List)
          .map((k) => labels[k] ?? k)
          .join(', ');
      return ListTile(
        title: Text('$name · $fields'),
        subtitle: Text(
          '${time(DateTime.parse(row['occurredAt']))}\nNgười thực hiện: ${row['actorId']}',
        ),
      );
    }
    final price = ServicePriceHistory(row);
    return ListTile(
      title: Text(
        '${price.previous == null ? 'Giá ban đầu' : formatVnd(price.previous!)} → ${formatVnd(price.price)}',
      ),
      subtitle: Text('${time(price.time)}\nNgười thực hiện: ${price.actor}'),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (editing) {
      return CatalogForm(
        groups: groups,
        row: current,
        choices: choices,
        repo: widget.repo,
        close: () => setState(() => editing = false),
        denied: denied,
        saved: (row) {
          setState(() {
            editing = false;
            current = row;
          });
          toast('Đã lưu thay đổi');
        },
      );
    }
    final title = history != null
        ? (audit ? 'Nhật ký thay đổi' : 'Lịch sử thay đổi giá')
        : groups
        ? 'Nhóm dịch vụ'
        : current == null
        ? 'Danh mục dịch vụ'
        : 'Thông tin dịch vụ';
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (p, _) {
        if (!p) back();
      },
      child: Scaffold(
        appBar: AppBar(
          leading: BackButton(onPressed: back),
          title: Text(title),
          actions: [
            if (!groups && current == null)
              IconButton(
                tooltip: 'Nhóm dịch vụ',
                onPressed: () => reset(true),
                icon: const Icon(Icons.category_outlined),
              ),
          ],
        ),
        body: SafeArea(
          child: PiColumn(
            children: [
              if (busy) const LinearProgressIndicator(),
              if (error != null)
                ListTile(
                  title: Text(error!),
                  trailing: TextButton(
                    onPressed: retry,
                    child: const Text('Thử lại'),
                  ),
                ),
              Expanded(
                child: history != null
                    ? PiList(
                        children: [
                          ...history!.map(entry),
                          if (more || historyPage > 1)
                            pager(historyPage, (n) => showHistory(audit, n)),
                        ],
                      )
                    : current != null
                    ? detail(current!)
                    : listing(),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
