import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';

import '../auth/session.dart';
import '../auth/auth_repository.dart';
import '../roles/roles.dart';
import 'access.dart';
import 'form.dart';
import 'review.dart';

class AccessScreen extends ConsumerWidget {
  const AccessScreen({super.key, this.review = false, this.patient});
  final bool review;
  final String? patient;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider).value;
    final a = ref.watch(accessProvider).value;
    if (session == null ||
        (review && !(a?.admin == true || a?.role == Role.receptionist))) {
      return const SizedBox.shrink();
    }
    return _Panel(
      key: ValueKey((session.email, a?.clinic?.id, a?.role, review, patient)),
      clinic: review ? a!.clinic!.id : null,
      patient: patient,
      repo: ref.watch(linkProvider),
    );
  }
}

class _Panel extends StatefulWidget {
  const _Panel({
    super.key,
    required this.clinic,
    required this.patient,
    required this.repo,
  });
  final String? clinic, patient;
  final PatientAccessRepository repo;
  @override
  State<_Panel> createState() => _PanelState();
}

class _PanelState extends State<_Panel> {
  late final AppLifecycleListener lifecycle;
  Timer? refresh;
  late bool history = widget.clinic != null;
  bool form = false, busy = false, more = false;
  String? error;
  int page = 1, generation = 0;
  RequestStatus filter = RequestStatus.pending;
  List<Json> rows = [];
  PatientAccess? selected;
  String get prefix => widget.clinic == null ? '' : 'clinics/${widget.clinic}/';
  String get path => widget.patient != null
      ? '${prefix}patients/${widget.patient}/access?page=$page'
      : history
      ? '$prefix$links?page=$page${widget.clinic != null ? '&status=${filter.code}' : ''}'
      : 'me/patients?page=$page';
  @override
  void initState() {
    super.initState();
    lifecycle = AppLifecycleListener(
      onResume: () {
        if (!form && !busy) load();
      },
    );
    if (widget.clinic == null) {
      refresh = Timer.periodic(const Duration(seconds: 30), (_) {
        if (!form && !busy && !history && rows.isNotEmpty) load();
      });
    }
    load();
  }

  @override
  void dispose() {
    refresh?.cancel();
    lifecycle.dispose();
    super.dispose();
  }

  Future<void> load() async {
    final previous = selected?.id;
    final ticket = ++generation;
    setState(() {
      busy = true;
      selected = null;
      error = null;
      rows = [];
      more = false;
    });
    try {
      final data = await widget.repo.get(path);
      if (!mounted || ticket != generation) return;
      final items = (data['items'] as List).cast<Json>();
      setState(() {
        rows = items;
        more = data['hasMore'];
        busy = false;
        if (!history && page == 1 && !more && items.length == 1) {
          selected = PatientAccess(items.first);
        } else if (!history && previous != null) {
          selected = items
              .map(PatientAccess.new)
              .where((p) => p.id == previous)
              .firstOrNull;
        }
      });
    } catch (_) {
      if (mounted && ticket == generation) {
        setState(() {
          error = 'Không thể tải dữ liệu';
          busy = false;
        });
      }
    }
  }

  Future<void> select(PatientAccess item) async {
    final ticket = ++generation;
    setState(() {
      busy = true;
      selected = null;
    });
    try {
      final current = PatientAccess(
        await widget.repo.get('me/patients/${item.clinicId}/${item.patientId}'),
      );
      if (mounted && ticket == generation) {
        setState(() {
          busy = false;
          selected = current;
        });
      }
    } catch (_) {
      if (mounted && ticket == generation) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Hồ sơ không còn khả dụng')),
        );
        await load();
      }
    }
  }

  Future<bool> act(String endpoint, Json? body, String label) async {
    if (busy) return false;
    if (label.isNotEmpty) {
      final ok = await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
          title: Text('$label?'),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(c, false),
              child: const Text('Quay lại'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(c, true),
              child: const Text('Xác nhận'),
            ),
          ],
        ),
      );
      if (!mounted || ok != true) return false;
    }
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await widget.repo.post(endpoint, body);
      if (!mounted) return true;
      if (form) {
        form = false;
        history = true;
        page = 1;
      }
      await load();
      return true;
    } catch (e) {
      if (!mounted) return false;
      final message = switch (e) {
        AuthFailure.rateLimited =>
          'Đã đạt giới hạn gửi yêu cầu. Thử lại sau một giờ.',
        AuthFailure.conflict => 'Yêu cầu trùng hoặc đã thay đổi.',
        AuthFailure.invalid => 'Kiểm tra thông tin và giấy tờ xác minh.',
        AuthFailure.forbidden => 'Bạn không có quyền thực hiện.',
        _ => 'Không thể thực hiện. Vui lòng thử lại sau.',
      };
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(message)));
      if (form) {
        setState(() => busy = false);
      } else {
        await load();
      }
      return false;
    }
  }

  Widget request(PatientLinkRequest r) {
    final d = r.data;
    final pending = r.status == RequestStatus.pending;
    final info = r.status == RequestStatus.info;
    return Card(
      key: ValueKey(r.id),
      child: ExpansionTile(
        title: Text(
          "${d['fullName'] ?? d['clinic']['name']} · ${r.relationship.label}",
        ),
        subtitle: Text(r.status.label),
        childrenPadding: const EdgeInsets.all(12),
        children: [
          Text(
            "Ngày gửi: ${d['createdAt'].substring(0, 10)} · ${r.id.substring(0, 8)}",
          ),
          if (d['reason'] != null)
            Text(
              d['reason'] == 'NO_AUTHORITY'
                  ? 'Chưa đủ thẩm quyền'
                  : 'Chưa đủ giấy tờ',
            ),
          if (d['question'] != null)
            Text(
              d['question'] == 'IDENTITY'
                  ? 'Vui lòng mang giấy tờ tùy thân'
                  : 'Vui lòng mang giấy tờ chứng minh thẩm quyền',
            ),
          if (d['answer'] != null)
            Text(
              d['answer'] == 'WILL_PRESENT'
                  ? 'Sẽ xuất trình'
                  : 'Không thể bổ sung',
            ),
          if (widget.clinic != null &&
              (pending || info) &&
              DateTime.now()
                      .difference(DateTime.parse(d['createdAt']))
                      .inDays >=
                  30)
            TextButton(
              onPressed: () => act(
                '$prefix$links/${r.id}/expire',
                null,
                'Đóng yêu cầu quá hạn',
              ),
              child: const Text('Đóng yêu cầu quá hạn'),
            ),
          if (widget.clinic != null)
            Trail(widget.repo, '$prefix$links/${r.id}/events'),
          if (widget.clinic == null) ...[
            if (info)
              for (final e in const {
                'WILL_PRESENT': 'Sẽ xuất trình',
                'UNAVAILABLE': 'Không thể bổ sung',
              }.entries)
                TextButton(
                  onPressed: () =>
                      act('$links/${r.id}/respond', {'answer': e.key}, e.value),
                  child: Text(e.value),
                ),
            if (pending || info)
              TextButton(
                onPressed: () =>
                    act('$links/${r.id}/cancel', null, 'Hủy yêu cầu'),
                child: const Text('Hủy yêu cầu'),
              ),
          ] else if (pending)
            Review(r, widget.clinic!, widget.repo, act),
        ],
      ),
    );
  }

  Widget grant(Json row) => Card(
    child: ExpansionTile(
      title: Text(Relationship.parse(row['relationship']).label),
      subtitle: Text(row['userId']),
      children: [
        for (final e in const {
          'AUTHORITY_ENDED': 'Hết thẩm quyền',
          'CONSENT_WITHDRAWN': 'Rút lại đồng ý',
          'CORRECTION': 'Cấp nhầm',
        }.entries)
          TextButton(
            onPressed: () => act(
              '${prefix}patient-access/${row['id']}/revoke',
              {'reason': e.key},
              'Thu hồi quyền',
            ),
            child: Text('Thu hồi · ${e.value}'),
          ),
      ],
    ),
  );
  @override
  Widget build(BuildContext context) {
    final embedded = widget.patient != null;
    final content = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (embedded)
          Text(
            'Tài khoản được liên kết',
            style: Theme.of(context).textTheme.titleMedium,
          ),
        if (!form && widget.clinic == null) ...[
          FilledButton.icon(
            onPressed: busy ? null : () => setState(() => form = true),
            icon: const Icon(Icons.link),
            label: const Text(linkTitle),
          ),
          TextButton(
            onPressed: busy
                ? null
                : () {
                    history = !history;
                    page = 1;
                    load();
                  },
            child: Text(history ? personalTitle : historyTitle),
          ),
        ],
        if (form) ...[
          LinkForm((body) => act(links, body, '')),
          TextButton(
            onPressed: busy ? null : () => setState(() => form = false),
            child: const Text('Quay lại'),
          ),
        ] else ...[
          if (widget.clinic != null && !embedded)
            DropdownButton<RequestStatus>(
              value: filter,
              items: [
                for (final s in RequestStatus.values)
                  DropdownMenuItem(value: s, child: Text(s.label)),
              ],
              onChanged: busy
                  ? null
                  : (v) {
                      filter = v!;
                      page = 1;
                      load();
                    },
            ),
          if (error != null) ...[
            Text(error!),
            TextButton(onPressed: load, child: const Text('Thử lại')),
          ] else if (rows.isEmpty && !busy)
            Text(
              history
                  ? 'Không có yêu cầu hoặc tài khoản liên kết'
                  : 'Chưa có hồ sơ được liên kết',
            ),
          if (embedded)
            for (final row in rows) grant(row)
          else if (history)
            for (final row in rows) request(PatientLinkRequest(row))
          else ...[
            for (final p in rows.map(PatientAccess.new))
              ListTile(
                selected: selected?.id == p.id,
                leading: const Icon(Icons.person_outline),
                title: Text(p.name),
                subtitle: Text(
                  '${p.code} · ${p.relationship.label} · ${p.clinic}',
                ),
                onTap: () => select(p),
              ),
            if (selected case final p?)
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    children: [
                      Text('Hồ sơ · ${p.name}'),
                      Text(p.code),
                      if (p.birth != null)
                        Text('Ngày sinh: ${p.birth!.substring(0, 10)}'),
                      TextButton(
                        onPressed: () => act(
                          'me/patient-access/${p.id}/relinquish',
                          null,
                          'Từ bỏ quyền truy cập',
                        ),
                        child: const Text('Từ bỏ quyền truy cập'),
                      ),
                    ],
                  ),
                ),
              ),
          ],
          if (page > 1 || more)
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                IconButton(
                  onPressed: page > 1
                      ? () {
                          page--;
                          load();
                        }
                      : null,
                  icon: const Icon(Icons.chevron_left),
                ),
                Text('$page'),
                IconButton(
                  onPressed: more
                      ? () {
                          page++;
                          load();
                        }
                      : null,
                  icon: const Icon(Icons.chevron_right),
                ),
              ],
            ),
        ],
        if (busy) const LinearProgressIndicator(),
      ],
    );
    final panel = AbsorbPointer(absorbing: busy, child: content);
    if (embedded) return panel;
    return Scaffold(
      appBar: AppBar(
        leading: BackButton(onPressed: () => context.go('/')),
        title: Text(history ? historyTitle : personalTitle),
        actions: [
          if (!form)
            IconButton(
              onPressed: busy ? null : load,
              icon: const Icon(Icons.refresh),
            ),
        ],
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: panel,
      ),
    );
  }
}
