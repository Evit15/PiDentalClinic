import 'dart:convert';

import 'package:firebase_auth/firebase_auth.dart';

import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:pi_dental_clinic/features/roles/roles.dart';

import 'emulator.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:integration_test/integration_test.dart';
import 'package:pi_dental_clinic/app/clinic_app.dart';
import 'package:pi_dental_clinic/features/auth/auth_repository.dart';
import 'package:pi_dental_clinic/features/auth/data/firebase_auth_repository.dart';
import 'package:pi_dental_clinic/features/auth/data/profile_api.dart';
import 'package:pi_dental_clinic/features/auth/session.dart';

// Only replace the native chooser. Firebase issues the token and the normal
// repository restores, verifies and signs out the resulting session.
class EmulatorRepository extends FirebaseAuthRepository {
  EmulatorRepository(super.api);
  String identity = 'patient';

  @override
  Future<Profile?> signIn() async {
    final claims = jsonEncode({
      'sub': identity,
      'email': '$identity@example.test',
      'email_verified': true,
      'name': identity,
    });
    await FirebaseAuth.instance.signInWithCredential(
      GoogleAuthProvider.credential(idToken: claims),
    );
    return restore();
  }
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('Google fixture, cold restart, logout and account switch', (
    tester,
  ) async {
    final auth = await connectTestAuth();
    final returning = await auth.authStateChanges().first != null;
    final client = http.Client();
    addTearDown(client.close);
    final repo = EmulatorRepository(ProfileApi(client, Uri.parse(testOrigin)));
    await tester.pumpWidget(
      ProviderScope(
        overrides: [repositoryProvider.overrideWithValue(repo)],
        child: const ClinicApp(),
      ),
    );
    Future<void> waitFor(String text) async {
      for (var i = 0; i < 150; i++) {
        await tester.pump(const Duration(milliseconds: 100));
        if (find.text(text).evaluate().isNotEmpty) {
          await tester.pumpAndSettle();
          return;
        }
      }
      fail('Missing expected state: $text');
    }

    const login = 'Đăng nhập bằng Google';
    if (!returning) {
      await waitFor(login);
      await tester.tap(find.text(login));
      await waitFor('patient@example.test');
      expect((await auth.currentUser!.getIdToken(true))?.isNotEmpty, isTrue);
      debugPrint('PI_TEST_AUTHENTICATED');
      return;
    }
    await waitFor('patient@example.test');
    await tester.pumpAndSettle();
    await tester.tap(find.text('Đăng xuất'));
    await waitFor(login);
    expect(auth.currentUser, isNull);
    expect(find.text('patient@example.test'), findsNothing);
    repo.identity = 'doctor';
    await tester.pumpAndSettle();
    await tester.tap(find.text(login));
    await waitFor('doctor@example.test');
    expect(find.text('patient@example.test'), findsNothing);
    Future<void> tap(Finder finder) async {
      await tester.pumpAndSettle();
      await tester.ensureVisible(finder);
      await tester.pumpAndSettle();
      await tester.tap(finder);
      await tester.pumpAndSettle();
    }

    Future<void> switchTo(String identity, String label) async {
      await tap(find.text('Đăng xuất'));
      await waitFor(login);
      repo.identity = identity;
      await tap(find.text(login));
      await waitFor('$identity@example.test');
      await waitFor(label);
    }

    await waitFor('Bác sĩ');
    GoRouter.of(tester.element(find.byType(Scaffold))).go('/members');
    await waitFor('Bạn không có quyền truy cập.');
    await tap(find.text('Về trang chủ'));
    await switchTo('assistant', 'Trợ thủ');
    await switchTo('receptionist', 'Lễ tân');
    await switchTo('patient', 'Bệnh nhân');
    const unassigned =
        'Bạn chưa được cấp quyền sử dụng phòng khám. Vui lòng liên hệ quản trị viên.';
    await switchTo('unassigned', unassigned);
    await switchTo('inactive', unassigned);
    await switchTo('multi', 'Bác sĩ');
    await tap(find.byType(DropdownButton<Role>));
    await tap(find.text('Bệnh nhân').last);
    expect(
      tester
          .widget<DropdownButton<Role>>(find.byType(DropdownButton<Role>))
          .value,
      Role.patient,
    );
    await switchTo('both', 'Các chức năng chuyên môn sẽ được cập nhật sau.');
    final current = tester
        .widget<DropdownButton<String>>(find.byType(DropdownButton<String>))
        .value;
    final next = find.text('Clinic A').evaluate().isEmpty
        ? 'Clinic A'
        : 'Clinic B';
    await tap(find.byType(DropdownButton<String>));
    await tap(find.text(next).last);
    expect(
      tester
          .widget<DropdownButton<String>>(find.byType(DropdownButton<String>))
          .value,
      isNot(current),
    );
    await switchTo('admin', 'Quản trị phòng khám');
    await tap(find.text('Xem mã tài khoản'));
    await waitFor('Mã tài khoản');
    await tap(find.text('Đóng'));
    await tap(find.text('Lịch sử phân quyền'));
    await waitFor('Lịch sử phân quyền');
    await tap(find.byType(BackButton));
    await tap(find.text('Quản lý thành viên'));
    await tap(find.byTooltip('Thêm thành viên'));
    await waitFor('Tiếp tục');
    await tap(find.text('Hủy'));
    await tester.enterText(find.byType(TextField), 'doctor');
    await tester.testTextInput.receiveAction(TextInputAction.search);
    await tester.pumpAndSettle();
    await waitFor('doctor');
    await tap(find.widgetWithText(ListTile, 'doctor'));
    await waitFor('Trợ thủ');
    for (final enabled in [true, false]) {
      await tap(find.text('Trợ thủ'));
      await tap(find.text('Xác nhận'));
      await waitFor('Đã cập nhật thành công.');
      await waitFor('Trợ thủ');
      expect(
        tester
            .widget<SwitchListTile>(
              find.widgetWithText(SwitchListTile, 'Trợ thủ'),
            )
            .value,
        enabled,
      );
    }
    debugPrint('PI_TEST_SWITCHED');
  });
}
