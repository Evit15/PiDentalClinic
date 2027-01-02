import 'package:pi_dental_clinic/brand/layout.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../auth/session.dart';
import '../roles/roles.dart';
import 'inbox.dart';
import 'push.dart';

final preferences = FutureProvider.autoDispose((ref) async {
  if (ref.watch(noticeScope) == null) throw StateError('Unavailable');
  return (await ref
              .watch(repositoryProvider)
              .request('GET', 'notifications/preferences')
          as List)
      .cast<Json>();
}, retry: (_, _) => null);

List<int>? parseOffsets(String input) {
  if (input.trim().isEmpty) return [];
  final parts = input
      .split(',')
      .map((s) => int.tryParse(s.trim()) ?? 0)
      .toList();
  if (parts.length > 8 ||
      parts.toSet().length != parts.length ||
      parts.any((i) => i < 1 || i > 10080)) {
    return null;
  }
  return parts;
}

class NoticeSettings extends ConsumerWidget {
  const NoticeSettings({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    Future<void> save(Json p, bool enabled, List offsets) async {
      try {
        await ref.read(repositoryProvider).request(
          'PUT',
          'notifications/preferences',
          {'category': p['category'], 'enabled': enabled, 'offsets': offsets},
        );
        if (context.mounted) ref.invalidate(preferences);
      } catch (_) {
        if (context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Không lưu được. Vui lòng thử lại.')),
          );
        }
      }
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Cài đặt thông báo')),
      body: SafeArea(
        child: ref
            .watch(preferences)
            .when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (_, _) => Center(
                child: TextButton(
                  onPressed: () => ref.invalidate(preferences),
                  child: const Text('Thử lại'),
                ),
              ),
              data: (rows) => PiList(
                padding: const EdgeInsets.all(PiBrand.inset),
                children: [
                  const Text(
                    'Thông báo trên điện thoại là tùy chọn. Bạn vẫn xem được lịch sử trong ứng dụng.',
                  ),
                  FilledButton(
                    onPressed: () async {
                      final ok = await syncPush(
                        ref.read(repositoryProvider),
                        ask: true,
                      );
                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content: Text(
                              ok ? 'Đã bật thông báo' : 'Chưa bật được. Kiểm tra quyền trong cài đặt Android và kết nối mạng.',
                            ),
                          ),
                        );
                      }
                    },
                    child: const Text('Cho phép thông báo trên máy này'),
                  ),
                  for (final row in rows) ...[
                    SwitchListTile(
                      title: Text(labels[row['category']]!),
                      value: row['enabled'],
                      onChanged: (v) => save(row, v, row['offsets']),
                    ),
                    if (row['category'] == 'reminders')
                      ListTile(
                        title: const Text('Thời gian nhắc trước (phút)'),
                        subtitle: Text(
                          ((row['offsets'] as List).isEmpty
                                  ? row['defaults']
                                  : row['offsets'])
                              .join(', '),
                        ),
                        trailing: const Icon(Icons.edit_outlined),
                        onTap: () async {
                          final scope = ref.read(noticeScope);
                          var input = (row['offsets'] as List).join(', ');
                          final result = await showDialog<List<int>>(
                            context: context,
                            builder: (ctx) => StatefulBuilder(
                              builder: (ctx, set) => AlertDialog(
                                title: const Text('Nhắc trước (phút)'),
                                scrollable: true,
                                content: TextFormField(
                                  initialValue: input,
                                  onChanged: (v) => set(() => input = v),
                                  decoration: InputDecoration(
                                    helperMaxLines: 5,
                                    helperText: 'Tối đa 8 số từ 1 đến 10080, cách nhau bằng dấu phẩy. Để trống để dùng mặc định.',
                                    errorText: parseOffsets(input) == null
                                        ? 'Kiểm tra lại thời gian'
                                        : null,
                                  ),
                                ),
                                actions: [
                                  TextButton(
                                    onPressed: () => Navigator.pop(ctx),
                                    child: const Text('Hủy'),
                                  ),
                                  FilledButton(
                                    onPressed: parseOffsets(input) == null
                                        ? null
                                        : () => Navigator.pop(
                                            ctx,
                                            parseOffsets(input),
                                          ),
                                    child: const Text('Lưu'),
                                  ),
                                ],
                              ),
                            ),
                          );
                          if (result != null &&
                              context.mounted &&
                              scope == ref.read(noticeScope)) {
                            await save(row, row['enabled'], result);
                          }
                        },
                      ),
                  ],
                ],
              ),
            ),
      ),
    );
  }
}
