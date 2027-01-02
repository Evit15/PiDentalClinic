import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:integration_test/integration_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pi_dental_clinic/app/clinic_app.dart';
import 'package:pi_dental_clinic/features/auth/data/profile_api.dart';
import 'package:pi_dental_clinic/features/auth/session.dart';
import 'package:pi_dental_clinic/features/reports/reports.dart';

import 'auth_emulator_test.dart' show EmulatorRepository;
import 'emulator.dart';

// Exercise a recoverable membership outage before the existing warm link.
class _SharingRepository extends EmulatorRepository {
  _SharingRepository(super.api);
  bool offline = false;

  @override
  Future<Object?> request(
    String method,
    String path, [
    Map<String, Object?>? data,
  ]) async {
    if (offline && method == 'GET' && path == 'clinics') {
      await Future<void>.delayed(const Duration(milliseconds: 650));
      throw http.ClientException('Synthetic offline fixture');
    }
    return super.request(method, path, data);
  }
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('Protected report intents and chooser cancellation', (
    tester,
  ) async {
    final auth = await connectTestAuth();
    final restored = await auth.authStateChanges().first != null;
    final client = http.Client();
    addTearDown(client.close);
    final repo = _SharingRepository(ProfileApi(client, Uri.parse(testOrigin)))
      ..identity = 'admin';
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
      fail('Missing report workflow state');
    }

    Future<void> tap(Finder finder) async {
      await wait(finder);
      await tester.ensureVisible(finder);
      await tester.pumpAndSettle();
      await tester.tap(finder);
      await tester.pumpAndSettle();
    }

    final share = find.byTooltip('Chia sẻ');
    final login = find.text('Đăng nhập bằng Google');
    final denied = find.text('Không có quyền truy cập');
    Future<void> switchTo(String identity) async {
      await container.read(sessionProvider.notifier).signOut();
      repo.identity = identity;
      await tap(login);
      await wait(find.text('$identity@example.test'));
    }

    if (!restored) {
      await tap(login);
    }
    await wait(share);
    expect(find.text('Clinic A'), findsWidgets);
    final destination = tester
        .widget<ReportScreen>(find.byType(ReportScreen))
        .target;
    expect(destination?.view, 'finance');
    expect(destination?.from, '2026-01-01');
    await wait(find.textContaining('2026-01-01 – 2026-01-02'));
    expect(find.text('Dòng tiền'), findsOneWidget);
    if (!restored) {
      debugPrint('PI_SHARE_LOGIN_OK');
      return;
    }
    for (final format in ['Văn bản', 'Hình ảnh']) {
      await tap(share);
      await tap(find.text(format));
      if (format == 'Hình ảnh') {
        await wait(find.byType(Image));
      }
      await wait(find.text(disclosure));
      expect(
        find.textContaining('pidental-dev://reports/open?'),
        findsOneWidget,
      );
      if (format == 'Hình ảnh') {
        expect(find.byType(Image), findsOneWidget);
      } else {
        expect(find.textContaining('Phát hành ròng'), findsOneWidget);
      }
      var resumed = false;
      final listener = AppLifecycleListener(onResume: () => resumed = true);
      try {
        await tap(find.text('Chia sẻ ngay'));
        for (var i = 0; i < 200 && !resumed; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
        expect(resumed, isTrue);
      } finally {
        listener.dispose();
      }
      await wait(share);
    }
    repo.offline = true;
    debugPrint('PI_WARM');
    await wait(find.text('Không thể tải báo cáo.'));
    repo.offline = false;
    await tap(find.text('Thử lại'));
    await wait(find.text('Lịch hẹn trong kỳ'));
    expect(find.textContaining('2026-01-03 – 2026-01-04'), findsWidgets);
    expect(find.text('Clinic A'), findsWidgets);
    for (var i = 0; i < 6; i++) {
      debugPrint('PI_INVALID_$i');
      await wait(
        find.text('Liên kết báo cáo không hợp lệ hoặc không còn được hỗ trợ.'),
      );
      await tap(find.text('Về trang chủ'));
    }
    debugPrint('PI_CROSS');
    await wait(denied);
    expect(find.text('Dòng tiền'), findsNothing);
    await switchTo('receptionist');
    debugPrint('PI_RESTRICT');
    await wait(denied);
    expect(find.text('Dòng tiền'), findsNothing);
    await switchTo('doctor');
    debugPrint('PI_SELF');
    await wait(share);
    expect(find.text('Hoạt động của tôi'), findsOneWidget);
    debugPrint('PI_PEER');
    await wait(denied);
    await switchTo('inactive');
    debugPrint('PI_REVOKED');
    await wait(denied);
    expect(share, findsNothing);
    debugPrint('PI_SHARING_OK');
  });
}
