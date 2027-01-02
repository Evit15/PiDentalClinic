import 'package:pi_dental_clinic/brand/layout.dart';

import '../appointments/domain/booking.dart';
import 'push.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../auth/session.dart';
import '../roles/roles.dart';

const labels = {
  'appointments': 'Lịch hẹn',
  'reminders': 'Nhắc lịch',
  'queue': 'Hàng đợi',
  'access': 'Quyền truy cập',
};
final noticeScope = Provider((ref) {
  final user = ref.watch(sessionProvider).value;
  final access = ref.watch(accessProvider).value;
  if (user == null || access == null) return null;
  return (user: user, clinic: access.clinic?.id, role: access.role);
});

final inboxProvider = FutureProvider.autoDispose.family<Json, String?>((
  ref,
  before,
) async {
  final scope = ref.watch(noticeScope);
  if (scope == null) throw StateError('Unavailable');
  final query = Uri(
    queryParameters: {
      if (scope.clinic != null) 'clinicId': scope.clinic!,
      'before': ?before,
    },
  ).query;
  return await ref
          .watch(repositoryProvider)
          .request('GET', 'notifications${query.isEmpty ? '' : '?$query'}')
      as Json;
}, retry: (_, _) => null);

String relativeTime(DateTime timestamp, DateTime now) {
  final age = now.difference(timestamp);
  if (age.inMinutes < 1) return 'Vừa xong';
  if (age.inHours < 1) return '${age.inMinutes} phút trước';
  if (age.inDays < 1) return '${age.inHours} giờ trước';
  return '${age.inDays} ngày trước';
}

class NoticeBell extends ConsumerWidget {
  const NoticeBell({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final count =
        ref.watch(inboxProvider(null)).asData?.value['unread'] as int? ?? 0;
    return IconButton(
      tooltip: 'Thông báo, $count chưa đọc',
      onPressed: () {
        ref.invalidate(inboxProvider);
        context.push('/notifications');
      },
      icon: Badge.count(
        count: count,
        isLabelVisible: count > 0,
        child: const Icon(Icons.notifications_outlined),
      ),
    );
  }
}

class Inbox extends ConsumerStatefulWidget {
  const Inbox({super.key, this.openId});
  final String? openId;
  @override
  ConsumerState<Inbox> createState() => _InboxState();
}

class _InboxState extends ConsumerState<Inbox> {
  final pages = <String?>[null];
  bool busy = false;
  @override
  void initState() {
    super.initState();
    if (widget.openId != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) handle(widget.openId);
      });
    }
  }

  Future<void> refresh() async {
    setState(() => pages.length = 1);
    ref.invalidate(inboxProvider);
    try {
      await ref.read(inboxProvider(null).future);
    } catch (_) {
      /* Render retry in the page. */
    }
  }

  Future<void> handle(String? id) async {
    if (busy) return;
    final scope = ref.read(noticeScope);
    if (scope == null) return;
    final api = ref.read(repositoryProvider);
    final clinic = scope.clinic;
    setState(() => busy = true);
    try {
      final body = {'clinicId': ?clinic};
      String? path;
      Appointment? detail;
      if (id != null) {
        if (!validNoticeId(id)) throw const FormatException();
        final d = await api.request(
          'GET',
          'notifications/$id/destination${clinic == null ? '' : '?clinicId=$clinic'}',
        ) as Json;
        if (!mounted || scope != ref.read(noticeScope)) return;
        if (!validNoticeId(d['resourceId']) ||
            !validNoticeId(d['clinicId']) ||
            d['id'] != id ||
            d['version'] != 1 ||
            clinic != null && d['clinicId'] != clinic) {
          throw const FormatException();
        }
        path = switch (d['audience']) {
          'personal' => '/my-appointments',
          'requester' => '/personal',
          'reviewer'
              when scope.role == Role.admin ||
                  scope.role == Role.receptionist =>
            '/reviews',
          'desk' when scope.role == Role.receptionist => '/appointments',
          'doctor' when scope.role == Role.doctor => '/appointments',
          _ => throw const FormatException(),
        };
        if ((path == '/appointments' || path == '/my-appointments') &&
            d['kind'] != 'assigned') {
          final base = path == '/appointments' ? 'clinics/$clinic' : 'me';
          detail = Appointment(
            await api.request(
              'GET',
              '$base/appointments/detail/${d['resourceId']}',
            ) as Json,
          );
          if (!mounted || scope != ref.read(noticeScope)) return;
          if (detail.id != d['resourceId']) throw const FormatException();
        }
      }
      await api.request(
        'POST',
        id == null ? 'notifications/read-all' : 'notifications/$id/read',
        body,
      );
      if (!mounted || scope != ref.read(noticeScope)) return;
      ref.invalidate(inboxProvider);
      if (detail case final a?) {
        setState(() => busy = false);
        await showDialog<void>(
          context: context,
          builder: (ctx) => Consumer(
            builder: (_, ref, _) {
              if (ref.watch(noticeScope) != scope) {
                return const AlertDialog(
                  content: Text('Không thể mở thông báo.'),
                );
              }
              return AlertDialog(
                scrollable: true,
                title: const Text('Thông tin lịch hẹn'),
                content: Text(
                  '${a.clinic}\n${a.slot.label}\n${a.status.label}',
                ),
                actions: [
                  TextButton(
                    onPressed: () => Navigator.pop(ctx),
                    child: const Text('Đóng'),
                  ),
                ],
              );
            },
          ),
        );
      } else if (path != null) {
        context.go(path);
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Không thể mở hoặc cập nhật thông báo.'),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(noticeScope, (_, _) => setState(() => pages.length = 1));
    final page = ref.watch(inboxProvider(pages.last));
    return Scaffold(
      appBar: AppBar(
        title: const Text('Thông báo'),
        actions: [
          IconButton(
            tooltip: 'Làm mới',
            onPressed: refresh,
            icon: const Icon(Icons.refresh),
          ),
          IconButton(
            tooltip: 'Cài đặt thông báo',
            onPressed: () => context.push('/notification-settings'),
            icon: const Icon(Icons.settings_outlined),
          ),
        ],
      ),
      body: SafeArea(
        child: page.when(
          skipLoadingOnRefresh: false,
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (_, _) => Center(
            child: TextButton(
              onPressed: refresh,
              child: const Text('Không tải được thông báo. Thử lại'),
            ),
          ),
          data: (data) => RefreshIndicator(
            onRefresh: refresh,
            child: PiList(
              physics: const AlwaysScrollableScrollPhysics(),
              children: [
                if (busy) const LinearProgressIndicator(),
                if ((data['items'] as List).isEmpty)
                  const Center(child: Text('Chưa có thông báo')),
                if (data['unread'] > 0)
                  TextButton(
                    onPressed: busy ? null : () => handle(null),
                    child: const Text('Đánh dấu tất cả đã đọc'),
                  ),
                for (final Json item in data['items'])
                  ListTile(
                    enabled: !busy,
                    leading: Icon(
                      item['readAt'] == null
                          ? Icons.mark_email_unread_outlined
                          : Icons.drafts_outlined,
                      semanticLabel: item['readAt'] == null
                          ? 'Chưa đọc'
                          : 'Đã đọc',
                    ),
                    title: Text(
                      item['body'],
                      style: TextStyle(
                        fontWeight: item['readAt'] == null
                            ? FontWeight.bold
                            : FontWeight.normal,
                      ),
                    ),
                    subtitle: Text(
                      '${labels[item['category']]} · ${relativeTime(DateTime.parse(item['createdAt']), DateTime.now())}',
                    ),
                    onTap: () => handle(item['id']),
                  ),
                if (pages.length > 1)
                  TextButton(
                    onPressed: () => setState(() => pages.removeLast()),
                    child: const Text('Trang trước'),
                  ),
                if (data['next'] != null)
                  TextButton(
                    onPressed: () => setState(() => pages.add(data['next'])),
                    child: const Text('Trang sau'),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
