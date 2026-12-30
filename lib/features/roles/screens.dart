import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../auth/auth_repository.dart';
import '../auth/session.dart';
import 'roles.dart';
import '../patients/domain/patient.dart';

class RoleHome extends ConsumerWidget {
  const RoleHome({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(accessProvider);
    final actions = ref.read(accessProvider.notifier);
    final access = state.value ?? Access.empty;
    final clinic = access.clinic;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Divider(height: 28),
        if (state.isLoading)
          const LinearProgressIndicator()
        else if (state.hasError)
          const Text('Không tải được quyền truy cập.')
        else ...[
          if (clinic != null) ...[
            if (access.clinics.length > 1)
              DropdownButton<String>(
                isExpanded: true,
                value: clinic.id,
                items: [
                  for (final c in access.clinics)
                    DropdownMenuItem(value: c.id, child: Text(c.name)),
                ],
                onChanged: (id) {
                  if (id != null) actions.select(id);
                },
              )
            else
              Text(clinic.name, style: Theme.of(context).textTheme.labelLarge),
            if (clinic.roles.length > 1)
              DropdownButton<Role>(
                isExpanded: true,
                value: access.role,
                items: [
                  for (final role in clinic.roles)
                    DropdownMenuItem(value: role, child: Text(role.label)),
                ],
                onChanged: (r) => actions.select(clinic.id, r),
              )
            else if (access.role != null)
              Text(
                access.role!.label,
                style: Theme.of(context).textTheme.headlineSmall,
              ),
          ],
          if (access.directory)
            FilledButton.tonalIcon(
              key: const ValueKey('directory'),
              onPressed: () => context.go('/patients'),
              icon: const Icon(Icons.people_outline),
              label: const Text('Bệnh nhân'),
            ),
          if (access.role == null)
            const Text(
              'Bạn chưa được cấp quyền sử dụng phòng khám. Vui lòng liên hệ quản trị viên.',
            )
          else if (access.admin) ...[
            const SizedBox(height: 12),
            FilledButton.icon(
              onPressed: () => context.go('/members'),
              icon: const Icon(Icons.people_outline),
              label: const Text('Quản lý thành viên'),
            ),
            TextButton(
              onPressed: () => context.go('/audit'),
              child: const Text('Lịch sử phân quyền'),
            ),
          ] else
            const Text('Các chức năng chuyên môn sẽ được cập nhật sau.'),
          TextButton(
            onPressed: () async {
              try {
                final profile =
                    await ref.read(repositoryProvider).request('GET', 'auth/me')
                        as Json;
                if (context.mounted) {
                  await showDialog<void>(
                    context: context,
                    builder: (c) => AlertDialog(
                      title: const Text('Mã tài khoản'),
                      content: SelectableText(profile['id']),
                      actions: [
                        TextButton(
                          onPressed: () => Navigator.pop(c),
                          child: const Text('Đóng'),
                        ),
                      ],
                    ),
                  );
                }
              } catch (_) {
                if (context.mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Text('Không lấy được mã tài khoản.'),
                    ),
                  );
                }
              }
            },
            child: const Text('Xem mã tài khoản'),
          ),
        ],
        TextButton.icon(
          onPressed: state.isLoading ? null : actions.refresh,
          icon: const Icon(Icons.refresh),
          label: const Text('Cập nhật quyền'),
        ),
      ],
    );
  }
}

class Denied extends StatelessWidget {
  const Denied({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
    body: Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Text('Bạn không có quyền truy cập.'),
          TextButton(
            onPressed: () => context.go('/'),
            child: const Text('Về trang chủ'),
          ),
        ],
      ),
    ),
  );
}

String statusLabel(String status) => switch (status) {
  'ACTIVE' => 'Đang hoạt động',
  'SUSPENDED' => 'Tạm ngưng',
  _ => 'Đã thu hồi',
};
String errorText(Object? e) => switch (e) {
  AuthFailure.conflict => 'Thay đổi không hợp lệ. Kiểm tra trạng thái, vai trò trùng hoặc quản trị viên cuối cùng.',
  AuthFailure.forbidden => 'Bạn không có quyền thực hiện thao tác này.',
  AuthFailure.missing => 'Không tìm thấy tài khoản hoặc thành viên.',
  _ => 'Không thể kết nối hoặc xử lý yêu cầu. Vui lòng thử lại.',
};

class MembersPage extends ConsumerStatefulWidget {
  const MembersPage(
    this.clinic, {
    required super.key,
    this.member,
    this.audit = false,
  });
  final String clinic;
  final String? member;
  final bool audit;
  @override
  ConsumerState<MembersPage> createState() => _MembersState();
}

class _MembersState extends ConsumerState<MembersPage> {
  late Future<Json> data;
  var page = 1;
  var search = '';
  bool busy = false;
  @override
  void initState() {
    super.initState();
    data = load();
  }

  Future<Json> load() async {
    final repo = ref.read(rolesProvider);
    try {
      return await (widget.member == null
          ? repo.members(widget.clinic, search, page, audit: widget.audit)
          : repo.details(widget.clinic, widget.member!));
    } on AuthFailure catch (e) {
      if (mounted && (e == AuthFailure.forbidden || e == AuthFailure.session)) {
        await ref.read(accessProvider.notifier).refresh();
      }
      rethrow;
    }
  }

  void reload() => setState(() {
    data = load();
  });
  Future<void> change(
    String label,
    String method,
    String path, [
    Map<String, String>? body,
  ]) async {
    if (busy) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Xác nhận thay đổi'),
        content: Text(label),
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
    );
    if (!mounted || confirmed != true) return;
    setState(() => busy = true);
    String message = 'Đã cập nhật thành công.';
    try {
      await ref.read(rolesProvider).change(widget.clinic, method, path, body);
    } catch (e) {
      message = errorText(e);
    }
    if (!mounted) return;
    await ref.read(accessProvider.notifier).refresh();
    if (!mounted) return;
    busy = false;
    reload();
    ScaffoldMessenger.of(context)
      ..clearSnackBars()
      ..showSnackBar(
        SnackBar(content: Text(message), duration: const Duration(seconds: 2)),
      );
  }

  Future<void> add() async {
    String id = '';
    final value = await showDialog<String>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Thêm thành viên'),
        content: TextField(
          onChanged: (v) => id = v.trim(),
          decoration: const InputDecoration(labelText: 'Mã tài khoản (UUID)'),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(c),
            child: const Text('Hủy'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(c, id),
            child: const Text('Tiếp tục'),
          ),
        ],
      ),
    );
    if (!mounted || value == null) return;
    if (!RegExp(r'^[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}$')
        .hasMatch(value)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Mã tài khoản không hợp lệ.')),
      );
      return;
    }
    await change('Thêm tài khoản $value vào phòng khám?', 'POST', '', {
      'userId': value,
    });
  }

  @override
  Widget build(BuildContext context) {
    final detail = widget.member != null;
    return Scaffold(
      appBar: AppBar(
        leading: BackButton(
          onPressed: () => context.go(detail ? '/members' : '/'),
        ),
        title: Text(
          detail
              ? 'Quản lý vai trò'
              : widget.audit
              ? 'Lịch sử phân quyền'
              : 'Quản lý thành viên',
        ),
        actions: [
          if (!detail && !widget.audit)
            IconButton(
              tooltip: 'Thêm thành viên',
              onPressed: busy ? null : add,
              icon: const Icon(Icons.person_add_alt),
            ),
        ],
      ),
      body: SafeArea(
        child: Column(
          children: [
            if (!detail && !widget.audit)
              Padding(
                padding: const EdgeInsets.all(12),
                child: TextField(
                  textInputAction: TextInputAction.search,
                  decoration: const InputDecoration(
                    prefixIcon: Icon(Icons.search),
                    labelText: 'Tìm theo tên hoặc email',
                  ),
                  onSubmitted: (v) {
                    page = 1;
                    search = v.trim();
                    reload();
                  },
                ),
              ),
            if (busy) const LinearProgressIndicator(),
            Expanded(
              child: FutureBuilder<Json>(
                future: data,
                builder: (context, snap) {
                  if (snap.connectionState != ConnectionState.done) {
                    return const Center(child: CircularProgressIndicator());
                  }
                  if (snap.hasError) {
                    return Center(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(errorText(snap.error)),
                          TextButton(
                            onPressed: reload,
                            child: const Text('Thử lại'),
                          ),
                        ],
                      ),
                    );
                  }
                  final result = snap.requireData;
                  return detail ? details(result) : listing(result);
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget listing(Json result) {
    final items = result['items'] as List;
    return ListView(
      children: [
        if (items.isEmpty) const Center(child: Text('Không có kết quả.')),
        for (final Json m in items)
          if (widget.audit)
            ListTile(
              title: Text(
                '${eventLabel(m['action'])} ${m['role'] == null ? '' : Role.parse(m['role']).label}',
              ),
              subtitle: Text(
                "${DateTime.parse(m['occurredAt']).toLocal()}\nNgười thực hiện: ${m['actorId']}\nThành viên: ${m['memberId'] ?? '—'}",
              ),
            )
          else
            ListTile(
              title: Text(m['user']['displayName'] ?? m['user']['email']),
              subtitle: Text(
                "${m['user']['email']} · ${statusLabel(m['status'])}",
              ),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => context.go('/members/${m['id']}'),
            ),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            IconButton(
              onPressed: page > 1
                  ? () {
                      page--;
                      reload();
                    }
                  : null,
              icon: const Icon(Icons.chevron_left),
            ),
            Text('$page'),
            IconButton(
              onPressed: result['hasMore'] == true
                  ? () {
                      page++;
                      reload();
                    }
                  : null,
              icon: const Icon(Icons.chevron_right),
            ),
          ],
        ),
      ],
    );
  }

  Widget details(Json member) {
    final id = member['id'];
    final active = member['status'] == 'ACTIVE';
    final roles = parseRoles(member);
    final email = member['user']['email'];
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text(email, style: Theme.of(context).textTheme.titleLarge),
        Text(statusLabel(member['status'])),
        for (final role in Role.values)
          SwitchListTile(
            title: Text(role.label),
            value: roles.contains(role),
            onChanged: active && !busy
                ? (grant) => change(
                    "${grant ? 'Cấp' : 'Thu hồi'} quyền ${role.label} cho $email?",
                    grant ? 'POST' : 'DELETE',
                    grant ? '/$id/roles' : '/$id/roles/${role.code}',
                    grant ? {'role': role.code} : null,
                  )
                : null,
          ),
        if (member['status'] != 'REVOKED')
          OutlinedButton(
            onPressed: busy
                ? null
                : () => change(
                    "${active ? 'Tạm ngưng' : 'Kích hoạt'} $email?",
                    'PATCH',
                    '/$id/status',
                    {'status': active ? 'SUSPENDED' : 'ACTIVE'},
                  ),
            child: Text(
              active ? 'Tạm ngưng thành viên' : 'Kích hoạt thành viên',
            ),
          ),
      ],
    );
  }
}

String eventLabel(String action) =>
    const {
      'GRANT': 'Cấp quyền',
      'REVOKE': 'Thu hồi quyền',
      'BOOTSTRAP': 'Khởi tạo quản trị viên',
      'ADD_MEMBER': 'Thêm thành viên',
      'READ_MEMBER': 'Xem thành viên',
      'LIST_MEMBERS': 'Xem danh sách',
      'READ_AUDIT': 'Xem lịch sử',
      'MEMBERSHIP_ACTIVE': 'Kích hoạt',
      'MEMBERSHIP_SUSPENDED': 'Tạm ngưng',
      'MEMBERSHIP_REVOKED': 'Thu hồi tư cách thành viên',
    }[action] ??
    'Thay đổi';
