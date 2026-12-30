import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pi_dental_clinic/features/auth/session.dart';
import 'package:pi_dental_clinic/features/clinical/procedures.dart';
import 'package:pi_dental_clinic/features/clinical/record.dart';
import 'package:pi_dental_clinic/features/services/data/service_repository.dart';

import 'clinical_test.dart' show FakeRecords;
import 'services_test.dart' show Fixture;

void main() {
  testWidgets('catalog provider, retry and linked procedure submission', (
    t,
  ) async {
    final fixture = Fixture('DOCTOR')..fail = true;
    final scope = ProviderContainer(
      overrides: [repositoryProvider.overrideWithValue(fixture)],
    );
    addTearDown(scope.dispose);
    final record = RecordData({
      ...FakeRecords().data,
      'diagnoses': [
        {'description': 'Test', 'position': 0},
      ],
    });
    Map? saved;
    await t.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ProcedureEditor(
            record,
            'CREATE',
            null,
            scope.read(serviceRepositoryProvider('a')),
            (data) => saved = data,
            () {},
          ),
        ),
      ),
    );
    await t.pumpAndSettle();
    Future<void> press(String text) async {
      final f = find.text(text).first;
      await t.ensureVisible(f);
      await t.pumpAndSettle();
      await t.tap(f);
      await t.pumpAndSettle();
    }

    fixture.fail = false;
    await press('Thử lại');
    await t.enterText(find.byType(TextField).first, 'Trám');
    await press('Tìm kiếm dịch vụ');
    final result = find.widgetWithText(ListTile, 'Trám');
    expect(result, findsOneWidget);
    await t.ensureVisible(result);
    await t.pumpAndSettle();
    await t.tap(result);
    await t.pumpAndSettle();
    await press('55\n–');
    await press('Nhai');
    await press('Liên kết · Test');
    await press('Lưu thủ thuật');
    expect(saved!['serviceId'], 's');
    expect(saved!['diagnosisIds'], ['test:0']);
    expect(saved!['teeth'].first['surfaces'], ['OCCLUSAL']);
  });
  test('unresolved procedures prevent confirmation', () {
    expect(
      RecordData({
        ...FakeRecords().data,
        'procedures': [
          {'status': 'IN_PROGRESS'},
        ],
      }).unresolved,
      isTrue,
    );
  });
}
