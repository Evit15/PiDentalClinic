import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'connectivity.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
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
                  Text(
                    'Ứng dụng quản lý phòng khám đang được phát triển.',
                    style: theme.textTheme.bodyLarge,
                  ),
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
