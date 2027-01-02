import 'picker_checks.dart';

import 'package:go_router/go_router.dart';
import 'package:timezone/data/latest.dart' as tz;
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
  testWidgets('Isolated schedule workflows', (t) async {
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
      fail('Expected schedule workflow state missing: $f');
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

    Future<void> denied(String method, String path) async {
      await expectLater(
        repo.request(
          method,
          path,
          method == 'GET' ? null : {'version': 1, 'intervals': []},
        ),
        throwsA(AuthFailure.forbidden),
      );
    }

    const edit = 'Thiết lập lịch làm việc',
        preview = 'Khung giờ khả dụng',
        change = 'Thay đổi lịch theo ngày';
    final add = find.byTooltip('Thêm khoảng giờ');
    final monday = find.textContaining('Thứ hai ·');
    Future<void> choose() async {
      await press('Lịch làm việc');
      await tap(find.byType(DropdownButton<String>));
      await tap(find.text('doctor').last);
      await tap(find.byTooltip('Tuần sau'));
    }

    Future<void> inspect() async {
      await tap(monday);
      await press(preview);
    }

    Future<void> exception(String kind) async {
      await tap(find.byTooltip(change).first);
      if (kind != 'Nghỉ cả ngày') {
        await tap(find.byType(DropdownButton<String>));
        await tap(find.text(kind).last);
        if (find.text('08:00').evaluate().isEmpty) {
          await tap(add);
        }
      }
      await press('Lưu');
      await wait(find.text(kind));
    }

    await signIn('doctor');
    final clinic =
        (await repo.request('GET', 'clinics') as List).first['clinic']['id'];
    final api = 'clinics/$clinic/doctors';
    final items = (await repo.request('GET', api) as Map)['items'] as List;
    final own = items.firstWhere((d) => d['own'])['id'];
    final other = items.firstWhere((d) => !d['own'])['id'];
    await denied('PUT', '$api/$other/weekly-schedule');
    await press('Lịch làm việc');
    await wait(find.text('doctor (Tôi)'));
    await tap(find.textContaining(RegExp(r'^\d{4}-\d{2}-\d{2} – ')).first);
    await cancelPicker(t, DatePickerDialog);
    await press(edit);
    await tap(add.first);
    await tap(find.text('08:00').first);
    await cancelPicker(t, TimePickerDialog);
    await tap(find.byTooltip('Sao chép').first);
    await cancelPicker(t, AlertDialog);
    await tap(add.first);
    await press('Lưu');
    await wait(find.text('08:00 – 12:00'));
    await wait(find.text('13:00 – 18:00'));
    await tap(find.byTooltip('Tuần sau'));
    await inspect();
    await wait(find.text('11:15'));
    expect(find.text('11:30'), findsNothing);
    expect(find.text('12:00'), findsNothing);
    expect(find.text('13:00'), findsOneWidget);
    debugPrint('PI_SCHEDULE_SCREEN');
    await t.pump(const Duration(seconds: 2));
    await back();
    await exception('Nghỉ cả ngày');
    await inspect();
    await wait(find.text('Không có khung giờ khả dụng'));
    await back();
    await tap(find.byTooltip('Xóa ngoại lệ'));
    await press('Xác nhận');
    await inspect();
    await wait(find.text('08:15'));
    await back();
    await exception('Nghỉ một phần trong ngày');
    await inspect();
    expect(find.text('08:00'), findsNothing);
    await wait(find.text('13:00'));
    await back();
    await exception('Thay đổi giờ làm việc');
    await inspect();
    await wait(find.text('08:00'));
    expect(find.text('13:00'), findsNothing);
    await back();
    await back();
    debugPrint('PI_SCHEDULE_DOCTOR');
    await signIn('admin');
    await choose();
    await press(edit);
    await tap(add.at(1));
    await press('Lưu');
    await wait(find.textContaining('Thứ ba ·'));
    expect(find.text('08:00 – 12:00'), findsNWidgets(2));
    await press('Ngoại lệ lịch làm việc');
    await wait(find.text('Ngoại lệ lịch làm việc'));
    await back();
    await press('Lịch sử thay đổi');
    await wait(find.text('Cập nhật lịch tuần').first);
    await back();
    await press('Cài đặt lịch khám');
    await press('30 phút');
    await press('Xác nhận');
    await inspect();
    await wait(find.text('08:30'));
    expect(find.text('08:15'), findsNothing);
    await back();
    final logs =
        (await repo.request('GET', 'clinics/$clinic/schedule-audit-logs')
                as Map)['items']
            as List;
    expect(logs.first['action'], 'CLINIC_SCHEDULING_SETTINGS_UPDATED');
    expect(logs[1]['doctorId'], own);
    await back();
    for (final actor in ['assistant', 'receptionist']) {
      await signIn(actor);
      await choose();
      expect(find.text(edit), findsNothing);
      expect(find.byTooltip(change), findsNothing);
      await inspect();
      await wait(find.text('08:30'));
      await denied('PUT', '$api/$own/weekly-schedule');
      await back();
      await back();
    }
    await signIn('patient');
    expect(find.text('Lịch làm việc'), findsNothing);
    GoRouter.of(t.element(find.byType(Scaffold))).go('/schedule');
    await press('Về trang chủ');
    await denied('GET', api);
    await signIn('outside');
    await denied('GET', '$api/$own/schedule?date=2026-01-05');
    await denied('PUT', '$api/$own/weekly-schedule');
    await press('Đăng xuất');
    debugPrint('PI_SCHEDULE_OK');
  });
}
