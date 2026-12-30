import 'package:uuid/uuid.dart';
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
  testWidgets('Isolated booking workflows', (t) async {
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
      fail('Expected booking workflow state missing: $f');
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

    Future<Map> get(String path) async =>
        await repo.request('GET', path) as Map;
    const me = 'me/appointments';
    const parent = 'Booking Parent',
        child = 'Booking Child',
        guest = 'Booking Guest',
        service = 'Mobile Booking';
    Future<void> select(String name, String time, {bool staff = false}) async {
      if (staff) {
        await press('Lịch hẹn');
        await press('Tạo lịch hẹn');
        await wait(find.byType(TextField));
        await t.enterText(find.byType(TextField), name);
      } else {
        await press('Đặt lịch khám');
        await wait(find.text(name));
        expect(find.text(guest), findsNothing);
      }
      await tap(find.widgetWithText(ListTile, name));
      await press(service);
      await press('doctor');
      await tap(find.byTooltip('Ngày sau'));
      await press(time);
      await wait(find.text('Xác nhận thông tin đặt lịch'));
      expect(find.textContaining(name), findsOneWidget);
    }

    Future<String> submit(String name) async {
      await press('Đặt lịch khám');
      await wait(find.text('Đặt lịch thành công'));
      expect(find.text(name), findsOneWidget);
      expect(find.text('Chờ xác nhận'), findsOneWidget);
      final code = t
          .widget<Text>(find.textContaining(RegExp(r'^LH[0-9]+$')))
          .data!;
      await press('Xem lịch hẹn');
      await wait(find.text('Thông tin lịch hẹn'));
      await wait(find.text(code));
      await back();
      await wait(find.textContaining('$code · $name'));
      await back();
      return code;
    }

    await signIn('booking-owner');
    await select(parent, '09:00');
    final first = await submit(parent);
    await select(child, '09:30');
    final patients = (await get('$me/patients'))['items'] as List;
    final pid = patients.firstWhere((p) => p['fullName'] == parent)['id'];
    final svc = ((await get('$me/services?patientId=$pid'))['items'] as List)
        .firstWhere((s) => s['name'] == service);
    final doctors = await get('$me/doctors?patientId=$pid');
    final doc = (doctors['items'] as List).firstWhere(
      (d) => d['name'] == 'doctor',
    );
    final next = DateTime.parse("${doctors['today']}T02:30:00Z")
        .add(const Duration(days: 1));
    final competitor = http.Client();
    addTearDown(competitor.close);
    await ProfileApi(competitor, Uri.parse(testOrigin)).request(
      auth.currentUser!.getIdToken,
      'POST',
      me,
      {
        'patientId': pid,
        'serviceId': svc['id'],
        'serviceVersion': svc['version'],
        'doctorId': doc['id'],
        'start': next.toIso8601String(),
        'submissionId': const Uuid().v4(),
      },
    );
    await press('Đặt lịch khám');
    await wait(find.textContaining('Khung giờ này không còn'));
    await wait(find.text('10:00'));
    expect(find.text('09:30'), findsNothing);
    await press('10:00');
    final family = await submit(child);
    await press('Lịch hẹn của tôi');
    await wait(find.textContaining('$family · $child'));
    await tap(find.textContaining('$first · $parent'));
    await wait(find.text(first));
    debugPrint('PI_BOOKING_SCREEN');
    await t.pump(const Duration(seconds: 2));
    await press('Về trang chủ');
    final grants = (await get('me/patients'))['items'] as List;
    final grant = grants.firstWhere((r) => r['patientId'] == pid);
    await repo.request('POST', "me/patient-access/${grant['id']}/relinquish");
    await expectLater(
      get('$me/services?patientId=$pid'),
      throwsA(AuthFailure.forbidden),
    );
    await expectLater(
      repo.request('POST', me, {
        'patientId': pid,
        'serviceId': svc['id'],
        'serviceVersion': svc['version'],
        'doctorId': doc['id'],
        'start': next.add(const Duration(hours: 2)).toIso8601String(),
        'submissionId': const Uuid().v4(),
      }),
      throwsA(AuthFailure.forbidden),
    );
    await signIn('receptionist');
    await select(guest, '10:30', staff: true);
    final desk = await submit(guest);
    final clinic =
        (await repo.request('GET', 'clinics') as List).first['clinic']['id'];
    final staff = 'clinics/$clinic/appointments';
    final items = (await get(staff))['items'] as List;
    expect(
      items.firstWhere((r) => r['appointmentCode'] == desk)['source'],
      'STAFF_ASSISTED',
    );
    final unrelated = items.firstWhere((r) => r['doctorName'] == 'multi');
    await signIn('doctor');
    await press('Lịch hẹn');
    await wait(find.textContaining('$desk · $guest'));
    expect(find.text('Tạo lịch hẹn'), findsNothing);
    expect(find.textContaining(unrelated['appointmentCode']), findsNothing);
    await expectLater(
      get("$staff/detail/${unrelated['id']}"),
      throwsA(AuthFailure.missing),
    );
    await back();
    await signIn('outside');
    await expectLater(get(staff), throwsA(AuthFailure.forbidden));
    await signIn('booking-no-grant');
    await press('Đặt lịch khám');
    await wait(find.text('Liên kết hồ sơ bệnh nhân'));
    await expectLater(get(me), throwsA(AuthFailure.forbidden));
    await back();
    await press('Đăng xuất');
    debugPrint('PI_BOOKING_OK');
  });
}
