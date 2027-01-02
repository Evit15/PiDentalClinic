import 'picker_checks.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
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
  testWidgets('Isolated patient management workflows', (t) async {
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

    const first = 'Kiểm Thử Sao';
    const second = 'Kiểm Thử Mây';
    const phone = '0900000111';
    const directory = ValueKey('directory');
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
      fail('Expected patient workflow state missing');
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

    Future<void> enter(String key, String text) async {
      final field = find.byKey(ValueKey(key));
      await t.ensureVisible(field);
      await t.enterText(field, text);
      FocusManager.instance.primaryFocus?.unfocus();
      await settle();
    }

    Future<void> search(String value) async {
      await t.enterText(find.byType(TextField), value);
      FocusManager.instance.primaryFocus?.unfocus();
      await t.pump(const Duration(milliseconds: 450));
      await settle();
    }

    Future<void> open() async {
      await tap(find.byKey(directory));
      await wait(find.text('Danh sách bệnh nhân'));
    }

    Future<void> create(String name) async {
      await press('Thêm bệnh nhân');
      await enter('fullName', name);
      if (name == second) {
        await enter('phoneNumber', phone);
      }
      await press('Lưu');
    }

    await signIn('receptionist');
    final clinics = await repo.request('GET', 'clinics') as List;
    final path = "clinics/${clinics.first['clinic']['id']}/patients";
    await open();
    await create(first);
    await wait(find.text('Thông tin bệnh nhân'));
    expect(find.textContaining(RegExp(r'BN\d{6} ·')), findsOneWidget);
    expect(find.text('Lưu trữ'), findsNothing);
    await back();
    await search('kiem thu sao');
    await press(first);
    await press('Chỉnh sửa');
    await tap(find.byKey(const ValueKey('dateOfBirth')));
    await cancelPicker(t, DatePickerDialog);
    await enter('phoneNumber', phone);
    await press('Lưu');
    await wait(find.text(phone));
    await back();
    await create(second);
    await wait(find.text('Có thể trùng hồ sơ'));
    expect(find.textContaining(first), findsOneWidget);
    await press('Vẫn tạo mới');
    await wait(find.text(second));
    await back();
    await search(phone);
    expect(find.text(first), findsOneWidget);
    expect(find.text(second), findsOneWidget);
    final result =
        await repo.request('GET', '$path?search=kiem%20thu%20sao') as Map;
    final id = result['items'].single['id'];
    await back();
    debugPrint('PI_RECEPTIONIST_OK');
    await signIn('admin');
    await open();
    await search('kiem thu sao');
    await press(first);
    await press('Lưu trữ');
    await press('Xác nhận');
    await wait(find.text('Khôi phục'));
    await back();
    await search('kiem thu sao');
    expect(find.text(first), findsNothing);
    await press('Hồ sơ đã lưu trữ');
    await press(first);
    await press('Khôi phục');
    await press('Xác nhận');
    await wait(find.text('Lưu trữ'));
    await press('Lịch sử thay đổi');
    await wait(find.text('Khôi phục hồ sơ'));
    expect(find.text('Lưu trữ hồ sơ'), findsOneWidget);
    await back();
    await back();
    await search('kiem thu sao');
    expect(find.text(first), findsOneWidget);
    await back();
    debugPrint('PI_ADMIN_OK');
    for (final name in ['doctor', 'assistant']) {
      await signIn(name);
      await open();
      await search('kiem thu sao');
      await press(first);
      await wait(find.text('Thông tin bệnh nhân'));
      expect(find.text('Chỉnh sửa'), findsNothing);
      expect(find.text('Lưu trữ'), findsNothing);
      await back();
      await back();
    }
    debugPrint('PI_READERS_OK');
    for (final name in ['patient', 'unassigned']) {
      await signIn(name);
      expect(find.byKey(directory), findsNothing);
      GoRouter.of(t.element(find.byType(Scaffold))).go('/patients');
      await wait(find.text('Bạn không có quyền truy cập.'));
      await expectLater(
        repo.request('GET', path),
        throwsA(AuthFailure.forbidden),
      );
      await press('Về trang chủ');
    }
    await signIn('outside');
    await open();
    await search('kiem thu sao');
    expect(find.text('Không tìm thấy bệnh nhân.'), findsOneWidget);
    await expectLater(
      repo.request('GET', '$path/$id'),
      throwsA(AuthFailure.forbidden),
    );
    final outside = await repo.request('GET', 'clinics') as List;
    await expectLater(
      repo.request(
        'GET',
        "clinics/${outside.first['clinic']['id']}/patients/$id",
      ),
      throwsA(AuthFailure.missing),
    );
    debugPrint('PI_PATIENTS_OK');
  });
}
