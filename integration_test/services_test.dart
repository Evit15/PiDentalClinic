import 'package:go_router/go_router.dart';
import 'package:timezone/data/latest.dart' as tz;
import 'package:pi_dental_clinic/core/clinic_format.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:http/http.dart' as http;
import 'package:integration_test/integration_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pi_dental_clinic/app/clinic_app.dart';
import 'package:pi_dental_clinic/features/auth/auth_repository.dart';
import 'package:pi_dental_clinic/features/auth/data/profile_api.dart';
import 'package:pi_dental_clinic/features/auth/session.dart';

import 'auth_emulator_test.dart' show EmulatorRepository;
import 'emulator.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('Isolated catalog workflows', (t) async {
    tz.initializeTimeZones();
    final auth = await connectTestAuth();
    await auth.signOut();
    final client = http.Client();
    addTearDown(client.close);
    final repo = EmulatorRepository(ProfileApi(client, Uri.parse(testOrigin)));
    await t.pumpWidget(
      ProviderScope(
        overrides: [repositoryProvider.overrideWithValue(repo)],
        child: const ClinicApp(),
      ),
    );

    const login = 'Đăng nhập bằng Google';
    Future<void> settle() async {
      await t.pumpAndSettle(
        const Duration(milliseconds: 100),
        EnginePhase.sendSemanticsUpdate,
        const Duration(seconds: 18),
      );
    }

    Future<void> wait(Finder f) async {
      for (var i = 0; i < 120; i++) {
        await t.pump(const Duration(milliseconds: 100));
        if (f.evaluate().isNotEmpty) {
          await settle();
          return;
        }
      }
      fail('Expected catalog workflow state missing: $f');
    }

    Future<void> tap(Finder f) async {
      await wait(f);
      await t.ensureVisible(f);
      await settle();
      await t.tap(f);
      await settle();
    }

    Future<void> press(String label) => tap(find.text(label));
    Future<void> back() => tap(find.byType(BackButton));
    Future<void> signIn(String name) async {
      if (repo.identity != name && auth.currentUser != null) {
        await press('Đăng xuất');
      }
      repo.identity = name;
      await press(login);
      await wait(find.text('$name@example.test'));
    }

    const name = 'Khám tổng quát';
    const group = 'Khám nha khoa';
    Future<void> search(String query) async {
      await wait(find.byType(TextField));
      await t.enterText(find.byType(TextField), query);
      await t.pump(const Duration(milliseconds: 400));
      await settle();
    }

    Future<void> field(int index, String text) async {
      final f = find.byType(TextFormField).at(index);
      await t.ensureVisible(f);
      await t.enterText(f, text);
      await settle();
    }

    Future<void> denied(String method, String path) async {
      await expectLater(
        repo.request(method, path, method == 'GET' ? null : {'name': 'Denied'}),
        throwsA(AuthFailure.forbidden),
      );
    }

    await signIn('doctor');
    final clinic =
        (await repo.request('GET', 'clinics') as List).first['clinic']['id'];
    final api = 'clinics/$clinic/services';
    await press('Dịch vụ');
    await tap(find.byTooltip('Nhóm dịch vụ'));
    await press('Thêm nhóm dịch vụ');
    await field(0, group);
    await press('Lưu');
    await wait(find.text(group));
    await back();
    await back();
    await press('Thêm dịch vụ');
    await field(0, name);
    await tap(find.byType(DropdownButtonFormField<String>));
    await press(group);
    await field(1, '100000');
    await field(2, '30');
    await press('Lưu');
    await wait(find.text('Thông tin dịch vụ'));
    final result =
        (await repo.request('GET', '$api?search=kham') as Map)['items'] as List;
    final code = result.single['serviceCode'] as String;
    final path = "$api/${result.single['id']}";
    expect(code, matches(r'^DV\d{6,}$'));
    await back();
    await search('kham tong quat');
    await press(name);
    await wait(find.textContaining(code));
    expect(find.text('Lưu trữ'), findsNothing);
    await press('Chỉnh sửa');
    await field(1, '120000');
    await press('Lưu');
    await press('Xác nhận');
    await wait(find.textContaining(formatVnd(120000)));
    Future<void> prices() async {
      await press('Lịch sử thay đổi giá');
      await wait(find.text('${formatVnd(100000)} → ${formatVnd(120000)}'));
      expect(find.textContaining('Giá ban đầu'), findsOneWidget);
      await back();
    }

    debugPrint('PI_CATALOG_SCREEN');
    await t.runAsync(() => Future<void>.delayed(const Duration(seconds: 3)));
    await prices();
    await back();
    await back();
    debugPrint('PI_SERVICE_DOCTOR');
    await signIn('admin');
    await press('Dịch vụ');
    await search(code);
    await press(name);
    await press('Lưu trữ');
    await press('Xác nhận');
    await wait(find.text('Khôi phục'));
    await back();
    await wait(find.text('Không có kết quả'));
    await press('Xem mục đã lưu trữ');
    await press(name);
    await press('Khôi phục');
    await press('Xác nhận');
    await wait(find.text('Lưu trữ'));
    expect(find.textContaining(code), findsOneWidget);
    await prices();
    await back();
    await back();
    debugPrint('PI_SERVICE_ADMIN');
    for (final who in ['receptionist', 'assistant']) {
      await signIn(who);
      await press('Dịch vụ');
      await search(code);
      await press('Tất cả nhóm');
      await press(group);
      await wait(find.text(name));
      expect(find.text('Thêm dịch vụ'), findsNothing);
      await press(name);
      await wait(find.text('Thông tin dịch vụ'));
      expect(find.text('Chỉnh sửa'), findsNothing);
      expect(find.text('Lịch sử thay đổi giá'), findsNothing);
      await denied('PATCH', path);
      await back();
      await back();
    }
    debugPrint('PI_SERVICE_READERS');
    await signIn('patient');
    expect(find.text('Dịch vụ'), findsNothing);
    GoRouter.of(t.element(find.byType(Scaffold))).go('/services');
    await press('Về trang chủ');
    await denied('GET', api);
    await signIn('outside');
    await press('Dịch vụ');
    await search(name);
    await wait(find.text('Không có kết quả'));
    await denied('GET', path);
    await denied('PATCH', path);
    await back();
    await press('Đăng xuất');
    debugPrint('PI_SERVICES_OK');
  });
}
