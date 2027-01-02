import 'package:timezone/data/latest.dart' as tz;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:integration_test/integration_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pi_dental_clinic/app/clinic_app.dart';
import 'package:pi_dental_clinic/features/auth/data/profile_api.dart';
import 'package:pi_dental_clinic/features/auth/session.dart';
import 'package:flutter/services.dart';
import 'package:pi_dental_clinic/features/notifications/push.dart';
import 'package:pi_dental_clinic/features/notifications/inbox.dart';

import 'auth_emulator_test.dart' show EmulatorRepository;
import 'emulator.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  tz.initializeTimeZones();
  testWidgets('Notification A-L', (tester) async {
    final auth = await connectTestAuth();
    await auth.authStateChanges().first;
    const probe = MethodChannel('test/notice');
    final cold = await probe.invokeMethod<bool>('restarted') ?? false;
    final client = http.Client();
    addTearDown(client.close);
    final repo = EmulatorRepository(ProfileApi(client, Uri.parse(testOrigin)))
      ..identity = 'noticeguardian';
    final container = ProviderContainer(
      overrides: [repositoryProvider.overrideWithValue(repo)],
    );
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(container: container, child: const ClinicApp()),
    );
    Future<void> wait(Finder finder) async {
      for (var i = 0; i < 250; i++) {
        await tester.pump(const Duration(milliseconds: 100));
        if (finder.evaluate().isNotEmpty) {
          await tester.pumpAndSettle();
          if (finder.evaluate().isNotEmpty) return;
        }
      }
      fail('Missing notice workflow state');
    }

    Future<void> tap(Finder finder) async {
      await wait(finder);
      await tester.ensureVisible(finder);
      await tester.pumpAndSettle();
      await tester.tap(finder);
      await tester.pumpAndSettle();
    }

    final login = find.text('Đăng nhập bằng Google');
    await tap(login);
    Future<List<Map<String, dynamic>>> rows() async {
      final page = await repo.request('GET', 'notifications') as Map;
      return (page['items'] as List).cast<Map<String, dynamic>>();
    }

    Future<void> switchUser(String name) async {
      await container.read(sessionProvider.notifier).signOut();
      repo.identity = name;
      await tap(login);
      await wait(find.byType(NoticeBell));
    }

    if (cold) {
      await wait(find.text('Hồ sơ của tôi'));
      expect(await syncPush(repo), isFalse);
      expect((await rows()).isNotEmpty, isTrue);
      await switchUser('noticedoctor');
      final staff = await rows();
      expect(
        staff.map((r) => r['kind']),
        containsAll(['confirmed', 'assigned', 'review', 'cancelled', 'moved']),
      );
      final id = staff.first['id'];
      await expectLater(
        repo.request(
          'GET',
          'notifications/$id/destination?clinicId=01234567-abcd-4123-8123-0123456789ab',
        ),
        throwsA(anything),
      );
      const device = {
        'installation': '01234567-abcd-4123-8123-0123456789ab',
        'token': 'synthetic-notice-device-000001',
      };
      await repo.request('PUT', 'notifications/devices', device);
      await switchUser('noticeother');
      expect(await rows(), isEmpty);
      await repo.request('PUT', 'notifications/devices', device);
      await repo.request('POST', 'notifications/devices/remove', {
        'installation': device['installation'],
      });
      await tap(find.byType(NoticeBell));
      await wait(find.text('Chưa có thông báo'));
      await expectLater(
        repo.request('GET', 'notifications/$id/destination'),
        throwsA(anything),
      );
      debugPrint('PI_NOTICES_OK');
      return;
    }
    await wait(find.byType(NoticeBell));
    final list = await rows();
    expect(
      list.map((r) => r['kind']),
      containsAll(['confirmed', 'cancelled', 'moved', 'rejected']),
    );
    expect(list.where((r) => r['kind'] == 'reminder'), hasLength(2));
    expect(list.any((r) => r['kind'] == 'assigned'), isFalse);
    final id = list.firstWhere((r) => r['kind'] == 'rejected')['id'] as String;
    await wait(find.byTooltip('Thông báo, ${list.length} chưa đọc'));
    await tap(find.byType(NoticeBell));
    await wait(find.text('Thông báo'));
    await tap(find.byTooltip('Cài đặt thông báo'));
    await tap(find.text('Thời gian nhắc trước (phút)'));
    await wait(find.text('Nhắc trước (phút)'));
    await tap(find.text('Hủy'));
    await tap(find.byType(BackButton));
    await tap(find.text('Lịch hẹn đã bị hủy.'));
    await wait(find.text('Thông tin lịch hẹn'));
    expect((await rows()).where((r) => r['readAt'] != null), hasLength(1));
    await tap(find.text('Đóng'));
    await tap(find.text('Đánh dấu tất cả đã đọc'));
    await wait(find.byIcon(Icons.drafts_outlined).first);
    expect((await rows()).every((r) => r['readAt'] != null), isTrue);
    expect(await syncPush(repo, ask: true), isTrue);
    final data = {'id': id, 'kind': 'rejected', 'version': '1'};
    for (final bad in [
      {'route': '/billing'},
      {'version': '2'},
      {'id': '$id?path=admin'},
    ]) {
      expect(
        await probe.invokeListMethod<String>('present', {...data, ...bad}),
        isEmpty,
      );
    }
    await probe.invokeMethod('present', data);
    await tester.pump(const Duration(milliseconds: 500));
    expect(await probe.invokeListMethod<String>('present', data), [id]);
    await probe.invokeMethod('tap', id);
    await wait(find.text('Hồ sơ của tôi'));
    final next = list.firstWhere((r) => r['kind'] == 'approved')['id'];
    expect(
      await probe.invokeMethod<bool>('background', {
        ...data,
        'id': next,
        'kind': 'approved',
      }),
      isTrue,
    );
    await tester.pump(const Duration(milliseconds: 500));
    await probe.invokeMethod('cold', next);
    await auth.signOut();
    debugPrint('PI_NOTICE_LOGIN_OK');
  });
}
