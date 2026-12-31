import '../../notifications/inbox.dart';
import '../../reports/reports.dart';
import '../../billing/billing.dart';
import '../../appointments/domain/booking.dart';
import '../../doctor_schedule/domain/schedule.dart';
import '../../services/domain/catalog.dart';

import 'package:go_router/go_router.dart';

import '../../roles/roles.dart';
import '../../patients/domain/patient.dart';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../auth/auth_repository.dart';
import '../../auth/session.dart';
import '../../roles/screens.dart';
import 'connectivity.dart';

class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    final actions = ref.read(sessionProvider.notifier);
    final user = session.value;
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  CircleAvatar(
                    radius: 34,
                    backgroundColor: colors.primary,
                    foregroundColor: colors.onPrimary,
                    child: const Icon(Icons.local_hospital_outlined, size: 36),
                  ),
                  const SizedBox(height: 24),
                  Text(
                    'Nha khoa Pi',
                    style: theme.textTheme.headlineLarge?.copyWith(
                      fontWeight: FontWeight.bold,
                      color: colors.onSurface,
                    ),
                  ),
                  const SizedBox(height: 8),
                  if (session.isLoading)
                    const LinearProgressIndicator()
                  else if (user != null) ...[
                    Text(
                      'Xin chào, ${user.displayName ?? user.email}',
                      style: theme.textTheme.titleLarge,
                    ),
                    Text(user.email),
                    const NoticeBell(),
                    const RoleHome(),
                    if (ref.watch(accessProvider).value?.views.isNotEmpty ==
                        true)
                      TextButton(
                        onPressed: () => context.go('/reports'),
                        child: const Text('Báo cáo nội bộ'),
                      ),
                    if (ref.watch(accessProvider).value?.billing == true)
                      TextButton(
                        onPressed: () => context.go('/billing'),
                        child: const Text('Hóa đơn nội bộ'),
                      ),
                    if (ref.watch(accessProvider).value?.schedule == true)
                      TextButton.icon(
                        onPressed: () => context.go('/schedule'),
                        icon: const Icon(Icons.date_range),
                        label: const Text('Lịch làm việc'),
                      ),
                    if (ref.watch(accessProvider).value?.catalog == true)
                      TextButton.icon(
                        onPressed: () => context.go('/services'),
                        icon: const Icon(Icons.medical_services_outlined),
                        label: const Text('Dịch vụ'),
                      ),
                    TextButton.icon(
                      onPressed: () => context.go('/personal'),
                      icon: const Icon(Icons.family_restroom),
                      label: const Text('Hồ sơ của tôi'),
                    ),
                    if (ref.watch(accessProvider).value?.writePatients == true)
                      TextButton.icon(
                        onPressed: () => context.go('/reviews'),
                        icon: const Icon(Icons.fact_check_outlined),
                        label: const Text('Yêu cầu liên kết'),
                      ),
                    const SizedBox(height: 24),
                    OutlinedButton.icon(
                      onPressed: actions.signOut,
                      icon: const Icon(Icons.logout),
                      label: const Text('Đăng xuất'),
                    ),
                    for (final entry in {
                      '/book': 'Đặt lịch khám',
                      '/my-appointments': 'Lịch hẹn của tôi',
                      if (ref.watch(accessProvider).value?.staffAppointments ==
                          true)
                        '/appointments': 'Lịch hẹn',
                    }.entries)
                      TextButton.icon(
                        onPressed: () => context.go(entry.key),
                        icon: const Icon(Icons.event_available),
                        label: Text(entry.value),
                      ),
                  ] else ...[
                    Text(
                      'Đăng nhập để tiếp tục',
                      style: theme.textTheme.bodyLarge,
                    ),
                    if (session.hasError) ...[
                      const SizedBox(height: 16),
                      Text(switch (session.error) {
                        AuthFailure.network =>
                          'Không thể kết nối. Hãy kiểm tra mạng.',
                        AuthFailure.server => 'Máy chủ chưa sẵn sàng.',
                        AuthFailure.forbidden =>
                          'Tài khoản không được phép truy cập.',
                        AuthFailure.session => 'Phiên đăng nhập đã hết hạn.',
                        AuthFailure.logout => 'Chưa thể hoàn tất đăng xuất.',
                        _ => 'Đăng nhập không thành công. Vui lòng thử lại.',
                      }, style: TextStyle(color: colors.error)),
                      if (session.error == AuthFailure.network ||
                          session.error == AuthFailure.server)
                        TextButton(
                          onPressed: actions.retry,
                          child: const Text('Thử kết nối lại'),
                        ),
                    ],
                    const SizedBox(height: 24),
                    if (session.error == AuthFailure.logout)
                      FilledButton(
                        onPressed: actions.signOut,
                        child: const Text('Thử đăng xuất lại'),
                      )
                    else
                      FilledButton.icon(
                        onPressed: actions.signIn,
                        icon: const Icon(Icons.login),
                        label: const Text('Đăng nhập bằng Google'),
                      ),
                  ],
                  if (kDebugMode) ...[
                    const SizedBox(height: 32),
                    const _DevelopmentStatus(),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _DevelopmentStatus extends ConsumerWidget {
  const _DevelopmentStatus();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(connectivityProvider);
    final colors = Theme.of(context).colorScheme;
    final status = state.hasError ? Connectivity.offline : state.value;
    final ready = status == Connectivity.ready;
    final message = switch (status) {
      null => 'Đang kiểm tra kết nối…',
      Connectivity.unconfigured => 'Cấu hình API còn thiếu hoặc không hợp lệ. Ứng dụng đang chạy ngoại tuyến.',
      Connectivity.offline =>
        'Không thể kết nối máy chủ. Ứng dụng đang chạy ngoại tuyến.',
      Connectivity.unavailable =>
        'Đã kết nối máy chủ. Cơ sở dữ liệu chưa sẵn sàng.',
      Connectivity.ready => 'Đã kết nối máy chủ và cơ sở dữ liệu.',
    };
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: ready ? colors.primaryContainer : colors.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                ready ? Icons.check_circle_outline : Icons.info_outline,
                color: colors.primary,
              ),
              const SizedBox(width: 12),
              Expanded(child: Text(message)),
            ],
          ),
          if (status != Connectivity.unconfigured && !state.isLoading)
            TextButton.icon(
              onPressed: () => ref.invalidate(connectivityProvider),
              icon: const Icon(Icons.refresh),
              label: const Text('Kiểm tra lại'),
            ),
        ],
      ),
    );
  }
}
