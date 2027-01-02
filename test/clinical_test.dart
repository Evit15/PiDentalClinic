import 'package:pi_dental_clinic/brand/layout.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pi_dental_clinic/features/clinical/record.dart';
import 'package:pi_dental_clinic/features/clinical/screen.dart';
import 'package:pi_dental_clinic/features/appointments/domain/daily.dart';
import 'package:pi_dental_clinic/features/appointments/data/repository.dart';
import 'package:pi_dental_clinic/features/auth/auth_repository.dart';
import 'package:pi_dental_clinic/features/roles/roles.dart';

class FakeRecords extends Fake implements AppointmentRepository {
  AuthFailure? failure;
  Json data = {
    'id': 'test',
    'authorId': 'doctor',
    'status': 'DRAFT',
    'version': 1,
    'dentition': 'MIXED',
    'allergyConfirmed': false,
    'addenda': [],
    'diagnoses': [],
    'findings': [],
    'allergies': [],
  };
  @override
  Future<Json> post(String path, Json body) async {
    if (failure != null) throw failure!;
    if (path.endsWith('draft')) data = {...data, ...body, 'version': 2};
    if (path.endsWith('sign')) {
      data = {
        ...data,
        'status': 'SIGNED',
        'signedAt': 'Test',
        'addenda': [
          {
            'authorId': 'doctor',
            'createdAt': 'Test',
            'reason': 'Correction',
            'content': 'Test',
          },
        ],
      };
    }
    return data;
  }
}

void main() {
  test('FDI modes and orientation', () {
    expect(arches('PERMANENT').first, [
      18,
      17,
      16,
      15,
      14,
      13,
      12,
      11,
      21,
      22,
      23,
      24,
      25,
      26,
      27,
      28,
    ]);
    expect(arches('PRIMARY').last, [85, 84, 83, 82, 81, 71, 72, 73, 74, 75]);
    expect(arches('MIXED').expand((a) => a).toSet().length, 52);
  });
  test(
    'draft accepts incomplete content but not silent allergy confirmation',
    () {
      final r = RecordData(FakeRecords().data);
      expect(r.validate(), isNull);
      expect(r.validate(signing: true), isNotNull);
      r.rows('diagnoses').add({'description': 'Test', 'tooth': 99});
      expect(r.validate(), isNotNull);
    },
  );
  Future<void> show(WidgetTester t, FakeRecords api) async {
    await t.pumpWidget(
      MaterialApp(
        theme: PiBrand.theme(),
        home: ClinicalScreen(
          api,
          DailyVisit({
            'id': 'source',
            'source': 'WALK_IN',
            'patient': 'Test',
            'code': 'Test',
          }),
        ),
      ),
    );
    await t.pumpAndSettle();
  }

  Future<void> press(WidgetTester t, String text) async {
    final f = find.text(text);
    await t.ensureVisible(f);
    await t.pumpAndSettle();
    await t.tap(f);
    await t.pumpAndSettle();
  }

  testWidgets('Record spacing and unobscured actions on a compact screen', (
    t,
  ) async {
    t.view.physicalSize = const Size(360, 740);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await show(t, FakeRecords());
    final rect = t.getRect;
    final version = rect(find.text('Phiên bản 1'));
    expect(version.top - rect(find.text('Test · Test')).bottom, 8);
    expect(rect(find.text('Tiền sử bệnh')).top - version.bottom, 16);
    final inputs = find.byType(TextField);
    final first = rect(inputs.first);
    expect(first.left, 16);
    expect(first.right, 344);
    expect(rect(inputs.at(1)).top - first.bottom, 8);
    expect(t.widget<Scaffold>(find.byType(Scaffold)).backgroundColor, isNull);
    t.view.viewInsets = const FakeViewPadding(bottom: 270);
    await t.pumpAndSettle();
    await t.ensureVisible(inputs.last);
    await t.pumpAndSettle();
    final bar = rect(find.byType(PiActionBar));
    expect(bar.bottom, lessThanOrEqualTo(470));
    expect(rect(inputs.last).bottom, lessThanOrEqualTo(bar.top));
    for (final label in ['Lưu bản nháp', 'Ký xác nhận']) {
      expect(find.text(label).hitTestable(), findsOneWidget);
    }
    expect(t.takeException(), isNull);
  });
  testWidgets('denial and retry hide clinical content', (t) async {
    final api = FakeRecords()..failure = AuthFailure.network;
    await show(t, api);
    api.failure = AuthFailure.forbidden;
    await press(t, 'Thử lại');
    expect(find.text('Không có quyền truy cập.'), findsOneWidget);
    expect(find.text('Tiền sử bệnh'), findsNothing);
  });
  testWidgets('chart, diagnosis, conflict, back protection and save', (
    t,
  ) async {
    final api = FakeRecords();
    await show(t, api);
    await press(t, '55\n–');
    await press(t, 'Thêm chẩn đoán');
    await t.enterText(
      find.widgetWithText(TextField, 'Chẩn đoán chính'),
      'Test',
    );
    await t.binding.handlePopRoute();
    await t.pumpAndSettle();
    await press(t, 'Hủy');
    api.failure = AuthFailure.conflict;
    await press(t, 'Lưu bản nháp');
    expect(find.textContaining('Dữ liệu đã thay đổi'), findsOneWidget);
    api.failure = null;
    await press(t, 'Lưu bản nháp');
    expect(api.data['findings'].first['tooth'], 55);
    expect(api.data['diagnoses'].first['description'], 'Test');
  });
  testWidgets('explicit signing, immutable display and separate additions', (
    t,
  ) async {
    final api = FakeRecords();
    api.data.addAll({
      'allergyStatus': 'UNKNOWN',
      'allergyConfirmed': true,
      'complaint': 'Test',
      'assessment': 'Test',
      'diagnoses': [
        {'description': 'Test', 'uncertain': true},
      ],
    });
    await show(t, api);
    await press(t, 'Ký xác nhận');
    expect(api.data['status'], 'DRAFT');
    await press(t, 'Xác nhận');
    expect(find.text('Lưu bản nháp'), findsNothing);
    expect(find.text('Correction'), findsOneWidget);
    expect(find.byType(TextField), findsNWidgets(2));
  });
}
