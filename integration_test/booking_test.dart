import 'picker_checks.dart';

import 'package:go_router/go_router.dart';
import 'package:pi_dental_clinic/features/billing/billing.dart' show vnd;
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

// Exercise the real API validation failure and retry on the device.
class BookingApi extends ProfileApi {
  BookingApi(super.client, super.origin);
  bool invalidDateOnce = false;
  bool requestedHistoryRange = false;

  @override
  Future<Object?> request(
    Future<String?> Function(bool) token,
    String method,
    String path, [
    Map<String, Object?>? data,
  ]) async {
    if (path.contains('/history?')) {
      final filters = Uri.parse(path).queryParameters;
      if (filters['from'] == '2000-01-01' &&
          filters['through'] == '2099-12-31' &&
          !filters.containsKey('cursor')) {
        requestedHistoryRange = true;
      }
    }
    if (invalidDateOnce && path.contains('/daily-schedule')) {
      invalidDateOnce = false;
      await Future<void>.delayed(const Duration(seconds: 1));
      path = '${path.split('?').first}?date=invalid';
    }
    return super.request(token, method, path, data);
  }
}

void main() => bookingWorkflow(noGrant: false);

void bookingWorkflow({required bool noGrant}) {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  final title = noGrant
      ? 'Unlinked booking and report denial'
      : 'Clinic journey';
  testWidgets(title, (t) async {
    tz.initializeTimeZones();
    final auth = await connectTestAuth();
    await auth.signOut();
    final client = http.Client();
    addTearDown(client.close);
    final api = BookingApi(client, Uri.parse(testOrigin));
    final repo = EmulatorRepository(api);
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

    // The keyboard can leave a submit button at the viewport edge.
    Future<void> submitCentered(Finder button) async {
      await wait(button);
      await Scrollable.ensureVisible(t.element(button), alignment: 0.5);
      await settle();
      expect(button.hitTestable(), findsOneWidget);
      await t.tap(button);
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
    Future<void> denyReports(String reports) async {
      expect(find.text('Báo cáo nội bộ'), findsNothing);
      GoRouter.of(t.element(find.text('Đăng xuất'))).go('/reports');
      await wait(find.text('Bạn không có quyền truy cập.'));
      await press('Về trang chủ');
      await expectLater(
        get('${reports}operations'),
        throwsA(AuthFailure.forbidden),
      );
    }

    if (noGrant) {
      // Resolve the real fixture clinic before switching to the unlinked user.
      await signIn('receptionist');
      final clinic =
          (await repo.request('GET', 'clinics') as List).first['clinic']['id'];
      final reports = 'clinics/$clinic/reports?view=';
      final daily = 'clinics/$clinic/appointments/daily-schedule';
      await signIn('booking-no-grant');
      await denyReports(reports);
      debugPrint('PI_REPORTS_OK');
      await expectLater(get(daily), throwsA(AuthFailure.forbidden));
      await press('Đặt lịch khám');
      await wait(find.text('Liên kết hồ sơ bệnh nhân'));
      await expectLater(get(me), throwsA(AuthFailure.forbidden));
      await back();
      await press('Đăng xuất');
      debugPrint('PI_NO_GRANT_OK');
      return;
    }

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
    Future<void> agree(String label, {bool reason = false}) async {
      await press(label);
      if (reason) {
        await tap(find.byType(DropdownButtonFormField<String>));
        await tap(find.text('Lý do khác').last);
      }
      await press('Đồng ý');
    }

    Future<Map> byCode(String code) async =>
        ((await get('$me?code=$code'))['items'] as List).single;
    Future<Map> book(DateTime start) async =>
        await ProfileApi(competitor, Uri.parse(testOrigin)).request(
          auth.currentUser!.getIdToken,
          'POST',
          me,
          {
            'patientId': pid,
            'serviceId': svc['id'],
            'serviceVersion': svc['version'],
            'doctorId': doc['id'],
            'start': start.toIso8601String(),
            'submissionId': const Uuid().v4(),
          },
        ) as Map;
    Future<bool> available(DateTime instant) async {
      final date = instant
          .add(const Duration(hours: 7))
          .toIso8601String()
          .split('T')
          .first;
      final data = await get(
        "$me/availability?patientId=$pid&doctorId=${doc['id']}&serviceId=${svc['id']}&date=$date",
      );
      return (data['slots'] as List).any(
        (s) => DateTime.parse(s['start']) == instant,
      );
    }

    final initial = await byCode(first);
    await press('Đổi lịch hẹn');
    await press('doctor');
    await tap(find.textContaining(RegExp(r'^\d{2}/\d{2}/\d{4}$')).first);
    await cancelPicker(t, DatePickerDialog);
    await tap(find.byTooltip('Ngày sau'));
    await press('11:00');
    await wait(find.textContaining('Lịch cũ'));
    await book(next.add(const Duration(minutes: 90)));
    await agree('Xác nhận đổi lịch');
    await wait(find.textContaining('Lịch cũ được giữ nguyên'));
    expect((await byCode(first))['start'], initial['start']);
    expect(await available(DateTime.parse(initial['start'])), isFalse);
    await press('11:30');
    await agree('Xác nhận đổi lịch');
    await wait(find.text(first));
    await wait(find.textContaining('11:30'));
    expect(find.text('Chờ xác nhận'), findsOneWidget);
    expect(await available(DateTime.parse(initial['start'])), isTrue);
    await press('Lịch sử lịch hẹn');
    await wait(find.text('Đã đổi lịch'));
    await back();
    await back();
    await tap(find.textContaining('$family · $child'));
    await agree('Hủy lịch hẹn');
    await wait(find.text('Đã hủy'));
    expect(await available(next.add(const Duration(minutes: 30))), isTrue);
    await press('Lịch sử lịch hẹn');
    await wait(find.text('Đã hủy'));
    await back();
    await press('Về trang chủ');
    // The isolated server is at 12:00 in the clinic.
    final visit = await book(DateTime.parse("${doctors['today']}T08:00:00Z"));
    expect(visit['status'], 'PENDING');
    debugPrint('PI_PERSONAL_MANAGEMENT_OK');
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
    await expectLater(
      repo.request('POST', "$me/${initial['id']}/cancel", {
        'version': 2,
        'submissionId': const Uuid().v4(),
      }),
      throwsA(AuthFailure.missing),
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
    final visitLabel = "${visit['appointmentCode']} · $parent";
    await press('Lịch hẹn');
    await press('Tất cả bệnh nhân');
    await wait(find.text('Chọn hồ sơ bệnh nhân'));
    await back();
    await press('Tìm và lọc lịch hẹn');
    await press('Khoảng ngày');
    await cancelPicker(t, DateRangePickerDialog);
    await press('Tất cả bác sĩ');
    await wait(find.text('Lọc theo bác sĩ'));
    await back();
    await press('Lịch khám hôm nay');
    await wait(find.text(visitLabel));
    await tap(
      find.descendant(
        of: find.widgetWithText(Card, visitLabel),
        matching: find.text('Xem lịch hẹn'),
      ),
    );
    await agree('Xác nhận lịch hẹn');
    await wait(find.text('Đã xác nhận'));
    await agree('Check-in');
    await wait(find.text('Đã đến phòng khám'));
    await back();
    await wait(find.textContaining('Đang chờ 1 ·'));
    await back();
    await tap(find.textContaining('$desk · $guest'));
    await agree('Từ chối lịch hẹn', reason: true);
    await wait(find.text('Đã từ chối'));
    final released = await get(
      "$staff/availability?patientId=${items.firstWhere((r) => r['appointmentCode'] == desk)['patientId']}&doctorId=${doc['id']}&serviceId=${svc['id']}&date=${next.toIso8601String().split('T').first}",
    );
    expect(
      (released['slots'] as List).any(
        (r) => DateTime.parse(r['start']) == next.add(const Duration(hours: 1)),
      ),
      isTrue,
    );
    await back();
    await press('Đã qua');
    final past =
        (await get('$staff?period=past&status=CONFIRMED'))['items'] as List;
    final missed = past.firstWhere((r) => r['patient']['fullName'] == guest);
    await tap(find.textContaining("${missed['appointmentCode']} · $guest"));
    await agree('Đánh dấu không đến');
    await wait(find.text('Không đến'));
    await press('Lịch sử lịch hẹn');
    await wait(find.text('Không đến'));
    await back();
    await back();
    await press('Tiếp nhận bệnh nhân');
    await press('Chọn bệnh nhân');
    await wait(find.byType(TextField));
    await t.enterText(find.byType(TextField), guest);
    await tap(find.widgetWithText(ListTile, guest));
    await press('Đồng ý');
    await wait(find.textContaining('Đã tiếp nhận TN'));
    await wait(find.textContaining('Chờ phân công'));
    await agree('Hủy tiếp nhận', reason: true);
    await wait(find.text('Đã hủy tiếp nhận.'));
    await back();
    await press('Lịch khám hôm nay');
    await wait(find.textContaining('Đang chờ 1 ·'));
    api.invalidDateOnce = true;
    await t.tap(find.byTooltip('Làm mới'));
    await t.pump();
    expect(find.byType(LinearProgressIndicator), findsOneWidget);
    await wait(find.text('Dữ liệu có thể đã cũ.'));
    await wait(find.textContaining('Đang chờ 1 ·'));
    await press('Thử lại');
    expect(find.text('Dữ liệu có thể đã cũ.'), findsNothing);
    await tap(find.byTooltip('Ngày sau'));
    await wait(find.text(next.toIso8601String().split('T').first));
    await press(next.toIso8601String().split('T').first);
    await cancelPicker(t, DatePickerDialog);
    await press('Hôm nay');
    await wait(find.text(doctors['today']));
    await tap(find.byType(DropdownButtonFormField<String>).first);
    await tap(find.text('doctor').last);
    await wait(find.text(visitLabel));
    await press('Danh sách chờ');
    await press('Xem lịch hẹn');
    await wait(find.text('Đã đến phòng khám'));
    await back();
    await wait(find.text(visitLabel));
    final daily = '$staff/daily-schedule';
    final guestId = items.firstWhere(
      (r) => r['appointmentCode'] == desk,
    )['patientId'];
    await tap(find.byType(DropdownButtonFormField<String>).first);
    await tap(find.text('Tất cả').last);
    final registration =
        await ProfileApi(competitor, Uri.parse(testOrigin)).request(
          auth.currentUser!.getIdToken,
          'POST',
          '$staff/walk-ins',
          {'patientId': guestId, 'submissionId': const Uuid().v4()},
        ) as Map;
    final code = registration['arrivalCode'];
    final walkId = registration['id'];
    Future<Map> arrival() async => ((await get(daily))['items'] as List)
        .firstWhere((i) => i['id'] == walkId);
    final at = (await arrival())['arrivedAt'];
    // The second client registered after the last filter refresh.
    expect(find.text('$code · $guest'), findsNothing);
    await t.pump(const Duration(seconds: 31));
    await wait(find.text('$code · $guest'));
    await wait(find.textContaining('Đang chờ 2 ·'));
    expect(
      t.getTopLeft(find.text(visitLabel)).dy,
      lessThan(t.getTopLeft(find.text('$code · $guest')).dy),
    );
    await press('Phân công bác sĩ');
    final choices = find.descendant(
      of: find.byType(SimpleDialog),
      matching: find.byType(ListTile),
    );
    expect(choices.evaluate().length, greaterThan(1));
    for (var i = 1; i < choices.evaluate().length; i++) {
      expect(
        t.getRect(choices.at(i)).top - t.getRect(choices.at(i - 1)).bottom,
        closeTo(12, 0.1),
      );
    }
    await tap(find.widgetWithText(ListTile, 'multi'));
    await press('Đồng ý');
    await wait(find.textContaining('Đang chờ khám'));
    await press('Đổi bác sĩ');
    await tap(find.widgetWithText(ListTile, 'doctor'));
    await press('Đồng ý');
    await wait(find.text('Đổi bác sĩ'));
    expect((await arrival())['arrivedAt'], at);
    expect((await arrival())['doctorId'], doc['id']);
    await agree('Bỏ phân công');
    await wait(find.text('Phân công bác sĩ'));
    expect((await arrival())['doctorId'], isNull);
    await press('Phân công bác sĩ');
    await tap(find.widgetWithText(ListTile, 'doctor'));
    await press('Đồng ý');
    await wait(find.text('Đổi bác sĩ'));
    expect((await arrival())['arrivedAt'], at);
    await press('Lịch sử tiếp nhận');
    await wait(find.text('Đóng'));
    expect(
      ((await get('$staff/walk-ins/$walkId/history'))['items'] as List).length,
      4,
    );
    await press('Đóng');
    await back();
    await back();
    debugPrint('PI_STAFF_MANAGEMENT_OK');
    Future<void> enter(String label, String value) async {
      final f = find.byWidgetPredicate(
        (w) => w is TextField && w.decoration?.labelText == label,
      );
      await tap(f);
      await t.enterText(f, value);
      await t.testTextInput.receiveAction(TextInputAction.done);
      FocusManager.instance.primaryFocus?.unfocus();
      await settle();
    }

    Future<Map> examine(String source, String id) async {
      final button = find.byKey(ValueKey('clinical-$id'));
      await tap(button);
      await wait(find.text('Tiền sử bệnh'));
      await enter('Tiền sử y khoa và nha khoa', 'Synthetic history');
      if (source == 'APPOINTMENT') {
        await wait(find.text('Test A'));
        expect(
          t.widget<CheckboxListTile>(find.byType(CheckboxListTile).first).value,
          isFalse,
        );
      } else {
        await tap(find.byType(DropdownButtonFormField<String>).first);
        await tap(find.text('Chưa xác định').last);
      }
      await press('Xác nhận tình trạng dị ứng');
      await enter('Lý do đến khám', 'Synthetic complaint');
      await press('18\n–');
      await tap(find.byType(DropdownButtonFormField<String>).at(2));
      await tap(find.text('Sâu răng').last);
      await enter('Đánh giá lâm sàng', 'Synthetic assessment');
      await press('Thêm chẩn đoán');
      await enter('Chẩn đoán chính', 'Synthetic diagnosis');
      await press('Lưu bản nháp');
      await wait(find.text('Đã lưu bản nháp'));
      Future<Map> open() async => await repo.request(
        'POST',
        '$staff/clinical/open',
        {'source': source, 'sourceId': id},
      ) as Map;
      final draft = await open();
      expect(draft['status'], 'DRAFT');
      expect(draft['allergyConfirmed'], isTrue);
      expect(
        draft['allergyStatus'],
        source == 'APPOINTMENT' ? 'KNOWN' : 'UNKNOWN',
      );
      expect(draft['history'], 'Synthetic history');
      await back();
      await tap(button);
      await wait(find.text('Synthetic complaint'));
      await wait(find.text('Synthetic diagnosis'));
      if (source == 'APPOINTMENT') {
        Future<void> add(bool linked) async {
          await press('Thêm thủ thuật');
          await enter('Tìm dịch vụ', service);
          await press('Tìm kiếm dịch vụ');
          await tap(find.widgetWithText(ListTile, service));
          if (linked) {
            await press('18\n–');
            await press('Nhai');
            await press('Liên kết · Synthetic diagnosis');
            await enter('Ghi chú thủ thuật', 'Synthetic procedure');
          }
          await press('Lưu thủ thuật');
          await wait(find.text('Đã cập nhật thủ thuật'));
        }

        Future<void> command(
          String text, {
          String? reason,
          bool units = false,
        }) async {
          await tap(find.text(text).first);
          if (reason != null) await enter('Lý do', reason);
          if (units) await enter('Số đơn vị hoàn thành', '1');
          await press('Xác nhận');
        }

        Future<void> openPlan() async {
          await tap(find.byKey(const ValueKey('plans')));
          await press('Synthetic plan');
        }

        await tap(find.byKey(const ValueKey('plans')));
        await press('Tạo kế hoạch');
        await enter('Tên kế hoạch', 'Synthetic plan');
        await enter('Cơ sở lâm sàng', 'Synthetic rationale');
        for (final n in [1, 2]) {
          await press('Thêm giai đoạn');
          final phase = find
              .byWidgetPredicate(
                (w) =>
                    w is TextField &&
                    w.decoration?.labelText == 'Tên giai đoạn',
              )
              .last;
          await tap(phase);
          await t.enterText(phase, 'Phase $n');
          await t.testTextInput.receiveAction(TextInputAction.done);
          await tap(find.text('Thêm hạng mục').last);
          await enter('Tìm dịch vụ', service);
          await press('Tìm kiếm dịch vụ');
          await tap(find.widgetWithText(ListTile, service));
          if (n == 1) {
            await press('18\n–');
            await press('Nhai');
            await press('Chẩn đoán · Synthetic diagnosis');
          }
          if (n == 1) {
            await tap(find.textContaining('Ngày dự kiến ·').last);
            await cancelPicker(t, DatePickerDialog);
          }
          await enter('Chỉ định', 'Synthetic item $n');
          await press('Lưu hạng mục');
        }
        await press('Lưu kế hoạch nháp');
        await command('Đề xuất');
        await command('Ghi nhận đồng ý');
        await wait(find.text('Đang áp dụng · Đã đồng ý'));
        expect(find.text('Sửa bản nháp'), findsNothing);
        await command('Bắt đầu điều trị');
        await command('Tạm hoãn điều trị', reason: 'Synthetic');
        await command('Tiếp tục điều trị');
        await back();
        await back();
        await add(true);
        await wait(find.text('Ghi nhận · Synthetic procedure'));
        await press('Ký xác nhận');
        await wait(find.textContaining('Hoàn tất hoặc hủy'));
        await press('Bắt đầu thủ thuật');
        await press('Xác nhận thao tác');
        await wait(find.text('Đang thực hiện'));
        await press('Hoàn tất thủ thuật');
        await press('Xác nhận thao tác');
        await wait(find.text('Đã thực hiện'));
        await add(false);
        await press('Hủy thủ thuật');
        await tap(find.byType(DropdownButtonFormField<String>).first);
        await tap(find.text('Bệnh nhân từ chối').last);
        await press('Xác nhận thao tác');
        await wait(find.text('Đã hủy'));
        final procedures = (await open())['procedures'] as List;
        expect(procedures.first['teeth'].first['surfaces'], ['OCCLUSAL']);
        expect(procedures.first['diagnosisIds'].length, 1);
        expect(procedures.last['status'], 'CANCELLED');
        await openPlan();
        await command('Liên kết thủ thuật', units: true);
        await command('Hoàn tất hạng mục');
        await wait(find.textContaining('Hoàn tất 1/2'));
        await command('Tạo bản sửa đổi', reason: 'Synthetic change');
        await wait(find.text('Đang áp dụng · Đã đồng ý'));
        await wait(find.text('Đang chờ · Bản nháp'));
        await command('Đề xuất');
        await command('Ghi nhận đồng ý');
        await wait(find.textContaining('Hoàn tất 1/2'));
        await command('Bắt đầu điều trị');
        await press('Soạn thủ thuật cho lần khám này');
        await wait(find.text('Đã chọn · $service'));
        await press('Lưu thủ thuật');
        await wait(find.text('Đã cập nhật thủ thuật'));
        await press('Hoàn tất thủ thuật');
        await press('Xác nhận thao tác');
        await openPlan();
        await command('Liên kết thủ thuật', units: true);
        await command('Hoàn tất hạng mục');
        await command('Hoàn tất kế hoạch');
        await wait(find.textContaining('Hoàn tất 2/2'));
        await press('Lịch sử · Bản 1 · Đã thay thế');
        expect(
          find.textContaining('Bác sĩ ghi nhận · Đã đồng ý'),
          findsNWidgets(2),
        );
        await back();
        await back();
        final planPath = "$staff/clinical/${draft['id']}/plans";
        for (final refuse in [true, false]) {
          final title = refuse ? 'Synthetic refusal' : 'Synthetic cancellation';
          await repo.request('POST', planPath, {
            'requestId': const Uuid().v4(),
            'title': title,
            'rationale': 'Test',
            'phases': [
              {
                'name': 'Test',
                'items': [
                  {
                    'serviceId': svc['id'],
                    'quantity': 1,
                    'priority': 'NORMAL',
                    'rationale': 'Test',
                    'teeth': [],
                    'diagnoses': [],
                  },
                ],
              },
            ],
          });
          await tap(find.byKey(const ValueKey('plans')));
          await press(title);
          if (refuse) await command('Đề xuất');
          await command(
            refuse ? 'Ghi nhận từ chối' : 'Hủy kế hoạch',
            reason: 'Test',
          );
          await wait(find.text(refuse ? 'Đã từ chối' : 'Đã hủy'));
          await back();
          await back();
        }
        debugPrint('PI_TREATMENT_PLANS_OK');
      }
      await press('Ký xác nhận');
      await press('Xác nhận');
      await wait(find.text('Hồ sơ khám · Đã ký'));
      expect(find.text('Lưu bản nháp'), findsNothing);
      expect(find.text('Thêm thủ thuật'), findsNothing);
      expect(find.text('Sửa thủ thuật'), findsNothing);
      if (source == 'APPOINTMENT') {
        expect(find.text('Đã thực hiện'), findsNWidgets(2));
        expect(find.text('Đã hủy'), findsOneWidget);
      }
      final signed = await open();
      expect(signed['id'], draft['id']);
      expect(signed['findings'].first['tooth'], 18);
      expect(signed['findings'].first['kind'], 'CARIES');
      expect(signed['status'], 'SIGNED');
      await back();
      return signed;
    }

    await signIn('doctor');
    await press('Lịch hẹn');
    await wait(find.textContaining('$desk · $guest'));
    expect(find.text('Tạo lịch hẹn'), findsNothing);
    expect(find.textContaining(unrelated['appointmentCode']), findsNothing);
    await expectLater(
      get("$staff/detail/${unrelated['id']}"),
      throwsA(AuthFailure.missing),
    );
    await expectLater(
      repo.request('POST', "$staff/${unrelated['id']}/start", {
        'version': 1,
        'submissionId': const Uuid().v4(),
      }),
      throwsA(AuthFailure.missing),
    );
    await tap(find.textContaining(visitLabel));
    await agree('Bắt đầu khám');
    await wait(find.text('Đang khám'));
    await back();
    await press('Lịch khám của tôi');
    await wait(find.textContaining('Đang chờ 1 · Đang khám 1'));
    await press('Danh sách chờ');
    await agree('Bắt đầu khám');
    await wait(find.textContaining('Dữ liệu đã thay đổi'));
    final clinical = await examine('APPOINTMENT', visit['id']);
    expect((await get(daily))['current'], ["APPOINTMENT:${visit['id']}"]);
    await press('Xem lịch hẹn');
    await agree('Hoàn thành buổi khám');
    await wait(find.text('Đã hoàn thành'));
    await press('Lịch sử lịch hẹn');
    for (final label in [
      'Đã đặt lịch',
      'Đã xác nhận',
      'Đã đến phòng khám',
      'Bắt đầu khám',
      'Đã hoàn thành',
    ]) {
      await wait(find.text(label));
    }
    await back();
    await back();
    await wait(find.textContaining('Đang chờ 1 · Đang khám 0'));
    await agree('Bắt đầu khám');
    await wait(find.textContaining('Đang chờ 0 · Đang khám 1'));
    expect((await arrival())['status'], 'IN_PROGRESS');
    final walkRecord = await examine('WALK_IN', walkId);
    await agree('Hoàn thành buổi khám');
    await wait(find.textContaining('Đang chờ 0 · Đang khám 0'));
    expect((await arrival())['status'], 'COMPLETED');
    expect(
      (await get("$staff/clinical/${walkRecord['id']}"))['status'],
      'SIGNED',
    );
    await press('Danh sách');
    await tap(find.byKey(ValueKey("clinical-${visit['id']}")));
    await wait(find.text('Bổ sung hồ sơ'));
    await enter('Lý do bổ sung', 'Synthetic reason');
    await enter('Nội dung bổ sung', 'Synthetic addition');
    await submitCentered(find.widgetWithText(FilledButton, 'Ký bổ sung'));
    await press('Xác nhận');
    await wait(find.text('Đã ký bổ sung'));
    final path = "$staff/clinical/${clinical['id']}";
    final updated = await get(path);
    expect(updated['addenda'].length, 1);
    expect({...updated, 'addenda': []}, clinical);
    final history = '$path/history';
    final page = await get('$history?limit=10');
    expect(page['visits'], greaterThanOrEqualTo(2));
    expect(page['completed'], 2);
    expect((await get('$history?search=PrivateVisit'))['entries'], isEmpty);
    final firstPage = page['entries'] as List;
    final nextPage =
        (await get(
              '$history?limit=10&cursor=${Uri.encodeComponent(page['next'])}',
            ))['entries']
            as List;
    final combined = [...firstPage, ...nextPage];
    final keys = combined.map((e) => "${e['at']}|${e['key']}").toList();
    expect(keys, keys.toSet().toList()..sort((a, b) => b.compareTo(a)));
    await tap(find.byKey(const ValueKey('history')));
    await wait(find.text("${page['visits']} lần khám · 2 thủ thuật hoàn tất"));
    expect(find.textContaining('PrivateVisit'), findsNothing);
    expect(find.textContaining('Test A'), findsOneWidget);
    await wait(find.byKey(ValueKey<String>(firstPage.first['key'])));
    await press('Trang tiếp');
    await wait(find.byKey(ValueKey<String>(nextPage.first['key'])));
    await press('Bộ lọc');
    await enter('Từ ngày (YYYY-MM-DD)', '2000-01-01');
    await enter('Đến ngày (YYYY-MM-DD)', '2099-12-31');
    // Center the control after the keyboard has closed. An edge tap can miss
    // while the viewport is still adjusting to the new insets.
    final applyRange = find.widgetWithText(FilledButton, 'Áp dụng');
    await wait(applyRange);
    await Scrollable.ensureVisible(t.element(applyRange), alignment: 0.5);
    await settle();
    expect(applyRange.hitTestable(), findsOneWidget);
    api.requestedHistoryRange = false;
    await tap(applyRange);
    expect(api.requestedHistoryRange, isTrue);
    await wait(find.byKey(ValueKey<String>(firstPage.first['key'])));
    Future<void> section(String label, String kind) async {
      await tap(find.widgetWithText(ActionChip, label));
      await wait(find.textContaining('$label · ').first);
      final data = (await get('$history?kind=$kind'))['entries'] as List;
      await wait(find.byKey(ValueKey<String>(data.first['key'])));
    }

    await press('Tiền sử và dị ứng theo lần khám');
    await wait(find.textContaining('Synthetic history'));
    expect(find.textContaining('Dị ứng tại lần khám'), findsAtLeastNWidgets(2));
    await section('Lần khám', 'VISIT');
    await tap(find.byKey(ValueKey("VISIT:${clinical['id']}:0")));
    await wait(find.textContaining('Ký lúc'));
    expect(find.textContaining('Synthetic history'), findsOneWidget);
    expect(find.textContaining('Test A'), findsOneWidget);
    expect(find.text('18\n•'), findsOneWidget);
    expect(find.text('Lưu bản nháp'), findsNothing);
    await back();
    await section('Chẩn đoán', 'DIAGNOSIS');
    expect(find.textContaining('Synthetic diagnosis'), findsWidgets);
    await section('Thủ thuật', 'PROCEDURE');
    expect(find.textContaining(service), findsNWidgets(3));
    expect(find.textContaining('Đã hủy'), findsOneWidget);
    await press('Chọn răng');
    await press('18\n–');
    await wait(find.text('Răng 18'));
    await wait(find.textContaining(service));
    // Newer plan and procedure events can push the original finding past page one.
    final finding = find.byKey(ValueKey("FINDING:${clinical['id']}:0"));
    for (
      var pageIndex = 0;
      pageIndex < 5 && finding.evaluate().isEmpty;
      pageIndex++
    ) {
      await press('Trang tiếp');
      await wait(find.text('Răng 18'));
    }
    expect(finding, findsOneWidget);
    expect(
      find.descendant(of: finding, matching: find.textContaining('Sâu răng')),
      findsOneWidget,
    );
    await press('Xóa bộ lọc');
    await wait(find.text('Synthetic plan'));
    await press('Synthetic plan');
    await wait(find.textContaining('Hiện tại · Hoàn tất 2/2'));
    expect(find.textContaining('Có hiệu lực'), findsOneWidget);
    expect(find.textContaining('Đã thay thế'), findsOneWidget);
    expect(
      find.textContaining('Bác sĩ ghi nhận · Đã đồng ý'),
      findsNWidgets(2),
    );
    await back();
    await back();
    debugPrint('PI_HISTORY_OK');
    await back();
    await back();
    await back();
    final finance = 'clinics/$clinic/finance/$pid';
    await expectLater(get(finance), throwsA(AuthFailure.forbidden));
    final invoices = 'clinics/$clinic/invoices';
    await expectLater(get(invoices), throwsA(AuthFailure.forbidden));
    expect(find.text('Hóa đơn nội bộ'), findsNothing);
    await signIn('receptionist');
    final procedure = clinical['procedures'].first['id'];
    final projection =
        await repo.request('GET', '$invoices/procedures/$pid') as List;
    expect(
      projection.any((p) => p['id'] == procedure && p['eligible'] == true),
      isTrue,
    );
    expect(projection.toString(), isNot(contains('clinicalNotes')));
    Future<Map> command(
      String kind,
      Map? row, [
      Map<String, dynamic> fields = const {},
    ]) async => await repo.request('POST', invoices, {
      'kind': kind,
      'requestId': const Uuid().v4(),
      if (row != null) ...{'invoiceId': row['id'], 'version': row['version']},
      ...fields,
    }) as Map;
    Future<void> homeBilling() async {
      await press('Hóa đơn nội bộ');
      await wait(find.text('Tạo hóa đơn'));
    }

    Future<void> leaveBilling() async {
      await back();
      await back();
    }

    Future<Map> latest() async {
      final summaries =
          await repo.request('GET', '$invoices?patientId=$pid') as List;
      return get("$invoices/${summaries.first['id']}");
    }

    await homeBilling();
    await press('Tạo hóa đơn');
    await enter('Tìm bệnh nhân', parent);
    await press('Tìm kiếm');
    await tap(find.widgetWithText(ListTile, parent));
    await press('Xác nhận');
    await press('Thêm thủ thuật');
    await tap(find.widgetWithText(ListTile, service).first);
    await press('Xác nhận');
    await press('Thêm dịch vụ');
    await enter('Tìm dịch vụ', 'No Duration');
    await press('Tìm kiếm');
    await tap(find.widgetWithText(ListTile, 'No Duration'));
    await press('Xác nhận');
    await press('Số lượng');
    await enter('Số lượng', '2');
    await press('Xác nhận');
    await wait(find.text('Phát hành'));
    final bill = await latest();
    final line = bill['items'].first;
    expect(line['quantity'], 1);
    expect(line['serviceName'], service);
    expect(bill['items'].last['quantity'], 2);
    expect(find.text('Đổi đơn giá'), findsNothing);
    expect(find.text('Giảm toàn hóa đơn'), findsNothing);
    final priceChange = {
      'itemId': line['id'],
      'value': '10',
      'reason': 'Synthetic',
    };
    await expectLater(
      command('OVERRIDE', bill, priceChange),
      throwsA(AuthFailure.forbidden),
    );
    await expectLater(
      command('DISCOUNT', bill, {...priceChange, 'discountKind': 'FIXED'}),
      throwsA(AuthFailure.forbidden),
    );
    await leaveBilling();
    Future<void> reopen() async {
      await homeBilling();
      await tap(find.widgetWithText(ListTile, 'Bản nháp').first);
    }

    await signIn('admin');
    await press('Báo cáo nội bộ');
    await wait(find.text('Lịch hẹn trong kỳ'));
    await press('Tài chính');
    await wait(find.text('Số dư hiện tại'));
    await back();
    await reopen();
    await press('Nhật ký tài chính');
    await wait(find.text('Nhật ký tài chính'));
    await back();
    await tap(find.text('Giảm theo dòng').first);
    await enter('Số tiền (VND)', '1.2');
    await enter('Lý do', 'Synthetic');
    await press('Xác nhận');
    await wait(find.textContaining('Nhập giá trị hợp lệ'));
    await enter('Số tiền (VND)', '100');
    await press('Xác nhận');
    await press('Giảm toàn hóa đơn');
    await press('Phần trăm');
    await enter('Điểm cơ bản (100 = 1%)', '1000');
    await enter('Lý do', 'Synthetic');
    await press('Xác nhận');
    await wait(find.text('Phát hành'));
    final reduced = await latest();
    final net = int.parse(bill['total']) - 100;
    expect(reduced['total'], '${net - (net + 5) ~/ 10}');
    await expectLater(
      command('OVERRIDE', bill, priceChange),
      throwsA(AuthFailure.conflict),
    );
    await leaveBilling();
    await signIn('receptionist');
    await reopen();
    await press('Phát hành');
    await press('Xác nhận');
    await wait(find.textContaining('Nội dung đã khóa'));
    final issued = await latest();
    expect(issued['number'], matches(r'^INV-\d{4}-\d{6}$'));
    expect(issued.containsKey('paymentStatus'), isFalse);
    expect(find.text('Hủy hóa đơn'), findsNothing);
    expect(find.text('Thêm dịch vụ'), findsNothing);
    const cancelFields = {'confirmed': true, 'reason': 'Synthetic'};
    await expectLater(
      command('CANCEL', issued, cancelFields),
      throwsA(AuthFailure.forbidden),
    );
    Future<void> postMoney(
      String action, {
      String? amount,
      bool admin = false,
      bool last = false,
    }) async {
      await tap(last ? find.text(action).last : find.text(action));
      if (amount != null) await enter('Số tiền giao dịch (VND)', amount);
      if (admin) await enter('Lý do bắt buộc', 'Synthetic');
      await submitCentered(
        find.widgetWithText(OutlinedButton, 'Kiểm tra giao dịch'),
      );
      await press('Xác nhận giao dịch');
      await wait(find.textContaining('Đã ghi nhận PAY-'));
      await wait(find.text('Lịch sử bệnh nhân'));
    }

    await postMoney('Ghi nhận thanh toán', amount: '100');
    expect(find.text('Thanh toán một phần'), findsOneWidget);
    await postMoney('Ghi nhận thanh toán');
    expect(find.text('Đã thanh toán đủ'), findsOneWidget);
    await postMoney('Nhận tiền đặt cọc', amount: '800');
    expect(find.text('Tiền cọc khả dụng 800 ₫'), findsOneWidget);
    expect(find.text('Hoàn tiền thanh toán'), findsNothing);
    expect(find.text('Đảo thanh toán'), findsNothing);
    final spare = await command('CREATE', null, {'patientId': pid});
    final selection = {'procedureId': line['procedureId']};
    await expectLater(
      command('PROCEDURE', spare, selection),
      throwsA(AuthFailure.conflict),
    );
    await command('CANCEL', spare, cancelFields);
    await leaveBilling();
    await signIn('admin');
    await homeBilling();
    await press(issued['number']);
    await expectLater(
      command('CANCEL', issued, cancelFields),
      throwsA(AuthFailure.conflict),
    );
    await postMoney('Hoàn tiền thanh toán', admin: true, last: true);
    expect(find.text('Thanh toán một phần'), findsOneWidget);
    await leaveBilling();
    await signIn('receptionist');
    await homeBilling();
    await press(issued['number']);
    await press('Sử dụng tiền đặt cọc');
    await postMoney('Phân bổ khoản này', amount: '100');
    expect(find.text('Tiền cọc khả dụng 700 ₫'), findsOneWidget);
    expect(find.text('Đã thanh toán đủ'), findsOneWidget);
    await leaveBilling();
    await signIn('admin');
    await homeBilling();
    await press(issued['number']);
    await postMoney('Đảo phân bổ', admin: true);
    expect(find.text('Tiền cọc khả dụng 800 ₫'), findsOneWidget);
    await press('Các khoản cọc');
    await postMoney('Hoàn tiền đặt cọc', amount: '200', admin: true);
    expect(find.text('Tiền cọc khả dụng 600 ₫'), findsOneWidget);
    await postMoney('Đảo thanh toán', admin: true);
    expect(find.text('Chưa thanh toán'), findsOneWidget);
    final ledger = await repo.request('GET', '$finance/history') as List;
    expect(
      ledger.map((e) => e['kind']),
      containsAll([
        'PAYMENT',
        'DEPOSIT',
        'ALLOCATION',
        'ALLOCATION_REVERSAL',
        'PAYMENT_REFUND',
        'DEPOSIT_REFUND',
        'PAYMENT_REVERSAL',
      ]),
    );
    await press('Hủy hóa đơn');
    await enter('Lý do', 'Synthetic');
    await press('Xác nhận');
    await press('Tạo bản thay thế');
    await press('Xác nhận');
    await wait(find.text('Xem hóa đơn gốc'));
    final original = await get("$invoices/${bill['id']}");
    expect(original['total'], issued['total']);
    expect(original['number'], issued['number']);
    expect(original['items'].first['released'], true);
    final replacement = await command('PROCEDURE', await latest(), selection);
    final free = await command('DISCOUNT', replacement, {
      'discountKind': 'BPS',
      'value': '10000',
      'reason': 'Synthetic',
    });
    final newBill = await command('ISSUE', free, {'confirmed': true});
    expect(newBill['number'], isNot(issued['number']));
    expect(newBill['total'], '0');
    final settlement = (await get(
      "$finance?invoiceId=${newBill['id']}",
    ))['invoice'];
    expect(settlement['settled'], '0');
    expect(settlement['status'], 'PAID');
    expect(newBill['replacementFor'], issued['id']);
    final audit =
        await repo.request('GET', "$invoices/${issued['id']}/audit") as List;
    expect(audit.first['kind'], 'CANCEL');
    await leaveBilling();
    final reports = 'clinics/$clinic/reports?view=';
    await press('Báo cáo nội bộ');
    await wait(find.text('Đến trực tiếp'));
    expect(find.text('Bệnh nhân quay lại'), findsOneWidget);
    await press('Tổng quan phòng khám');
    await wait(find.text('Tài chính trong kỳ'));
    await press('Tùy chọn');
    await cancelPicker(t, DateRangePickerDialog);
    await press('7 ngày qua');
    await wait(find.text('Tổng quan vận hành'));
    await tap(find.byTooltip('Làm mới'));
    await wait(find.text('Số dư hiện tại'));
    await press('Tài chính');
    await wait(find.text('Dòng tiền'));
    final f = await get('${reports}finance');
    expect(f['available'], '600');
    expect(f['netReceipts'], '600');
    expect(f['DEPOSIT_REFUND'], '200');
    expect(f['ALLOCATION'], '100');
    expect(f['ALLOCATION_REVERSAL'], '100');
    expect(int.parse(f['correctionEffect']), lessThan(0));
    expect(int.parse(f['PAYMENT_REFUND']), greaterThan(0));
    for (final field in [
      'issued',
      'cancelled',
      'netInvoiced',
      'gross',
      'refunds',
      'correctionEffect',
      'netReceipts',
    ]) {
      expect(find.text(vnd(f[field])), findsWidgets);
    }
    expect(find.text('Chưa xuất hóa đơn'), findsOneWidget);
    await press('Tháng trước');
    await wait(find.text('Không có phát sinh trong kỳ.'));
    await press('Công nợ');
    await wait(find.textContaining('Tính lúc'));
    expect(find.text('600 ₫'), findsWidgets);
    await press('Bác sĩ');
    await wait(find.text('Lượt khám xong').first);
    final doctorRows = (await get('${reports}doctors'))['items'] as List;
    expect(doctorRows.any((r) => r['procedures'] > 0), true);
    await tap(find.text('Xem riêng').first);
    await wait(find.text('Bỏ bộ lọc'));
    await press('Dịch vụ');
    await wait(find.text('Số lượng đã lập hóa đơn').first);
    final serviceRows = (await get('${reports}services'))['items'] as List;
    expect(serviceRows.any((r) => r['procedures'] > 0), true);
    expect(find.textContaining(serviceRows.first['name']), findsWidgets);
    expect(
      serviceRows
          .fold<BigInt>(BigInt.zero, (a, r) => a + BigInt.parse(r['gross']))
          .toString(),
      f['gross'],
    );
    await back();
    await signIn('doctor');
    await press('Báo cáo nội bộ');
    await wait(find.text('Thủ thuật hoàn tất'));
    expect(find.text('Bệnh nhân quay lại'), findsNothing);
    expect(find.text('Tài chính'), findsNothing);
    final mine = await get('${reports}personal');
    expect(mine['procedures'], greaterThan(0));
    for (final view in ['doctors', 'management', 'finance']) {
      await expectLater(get('$reports$view'), throwsA(AuthFailure.forbidden));
    }
    await back();
    expect(find.textContaining(issued['number']), findsNothing);
    expect(await get(path), updated);
    debugPrint('PI_BILLING_OK');
    await signIn('receptionist');
    await press('Báo cáo nội bộ');
    await wait(find.text('Lịch hẹn trong kỳ'));
    expect(find.text('Bệnh nhân mới'), findsOneWidget);
    expect(find.text('Tài chính'), findsNothing);
    for (final view in [
      'finance',
      'outstanding',
      'services',
      'doctors',
      'management',
    ]) {
      await expectLater(get('$reports$view'), throwsA(AuthFailure.forbidden));
    }
    await back();
    await expectLater(get(path), throwsA(AuthFailure.forbidden));
    await expectLater(get('$path/plans'), throwsA(AuthFailure.forbidden));
    await expectLater(get(history), throwsA(AuthFailure.forbidden));
    expect(find.textContaining('Synthetic history'), findsNothing);
    expect((await arrival())['status'], 'COMPLETED');
    expect(
      (await get(daily)).toString(),
      isNot(contains('Synthetic complaint')),
    );
    await signIn('multi');
    await expectLater(get(path), throwsA(AuthFailure.missing));
    await expectLater(get('$path/plans'), throwsA(AuthFailure.missing));
    await expectLater(get(history), throwsA(AuthFailure.missing));
    expect(find.textContaining('Synthetic history'), findsNothing);
    expect(
      ((await get(daily))['items'] as List).any((i) => i['id'] == walkId),
      isFalse,
    );
    await expectLater(
      get("$daily?doctorId=${doc['id']}"),
      throwsA(AuthFailure.forbidden),
    );
    await signIn('outside');
    await expectLater(get(daily), throwsA(AuthFailure.forbidden));
    await expectLater(
      repo.request('POST', "$staff/${visit['id']}/confirm", {
        'version': 5,
        'submissionId': const Uuid().v4(),
      }),
      throwsA(AuthFailure.forbidden),
    );
    await expectLater(get(staff), throwsA(AuthFailure.forbidden));
    await signIn('booking-owner');
    await expectLater(get(finance), throwsA(AuthFailure.forbidden));
    expect(find.text('Hóa đơn nội bộ'), findsNothing);
    await denyReports(reports);
    debugPrint('PI_PAYMENTS_OK');
    await press('Đăng xuất');
    debugPrint('PI_BOOKING_OK');
  });
}
