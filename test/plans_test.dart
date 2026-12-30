import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pi_dental_clinic/features/auth/session.dart';
import 'package:pi_dental_clinic/features/auth/auth_repository.dart';
import 'package:pi_dental_clinic/features/clinical/plan_editor.dart';
import 'package:pi_dental_clinic/features/clinical/plans.dart' as plans;
import 'package:pi_dental_clinic/features/roles/roles.dart';
import 'package:pi_dental_clinic/features/services/data/service_repository.dart';

import 'clinical_test.dart' show FakeRecords;
import 'services_test.dart' show Fixture;

class PlanApi extends FakeRecords {
  int calls = 0;
  final loading = Completer<Json>();
  @override
  Future<Json> get(String path) async {
    calls++;
    if (failure != null) throw failure!;
    if (path.endsWith('options')) return {'encounters': <Json>[]};
    return loading.future;
  }
}

void main() {
  test('Plan input excludes snapshots, execution and audit. Cancelled work is not completion', () {
    final item = <String, dynamic>{
      'serviceId': 's',
      'execution': {},
      'serviceName': 'Old',
      'teeth': [
        {
          'tooth': 11,
          'surfaces': ['MESIAL', 'INCISAL'],
        },
      ],
    };
    expect(itemInput(item).keys, unorderedEquals(['serviceId', 'teeth']));
    expect(
      plans.matches(item, {
        ...item,
        'teeth': [
          {
            'tooth': 11,
            'surfaces': ['INCISAL', 'MESIAL'],
          },
        ],
      }),
      isTrue,
    );
    expect(plans.matches(item, {...item, 'teeth': []}), isFalse);
    expect(
      plans.summary({'actionable': 0, 'CANCELLED': 1}),
      isNot(contains('100')),
    );
    expect(planError(AuthFailure.conflict), contains('Tải lại'));
  });
  testWidgets(
    'Owner list loads, retries, hides create outside consultation and clears on revocation',
    (t) async {
      final scope = ProviderContainer(
        overrides: [repositoryProvider.overrideWithValue(Fixture('DOCTOR'))],
      );
      addTearDown(scope.dispose);
      final api = PlanApi();
      await t.pumpWidget(
        MaterialApp(
          home: plans.Plans(
            api,
            scope.read(serviceRepositoryProvider('a')),
            'visit',
          ),
        ),
      );
      expect(find.byType(LinearProgressIndicator), findsOneWidget);
      api.loading.complete({'ongoing': false, 'plans': <Json>[]});
      await t.pumpAndSettle();
      expect(find.text('Tạo kế hoạch'), findsNothing);
      expect(find.text('Chưa có kế hoạch điều trị'), findsOneWidget);
      api.failure = AuthFailure.forbidden;
      await t.tap(find.byIcon(Icons.refresh));
      await t.pumpAndSettle();
      expect(find.text('Chưa có kế hoạch điều trị'), findsNothing);
      expect(find.text('Không có quyền truy cập.'), findsOneWidget);
      api.failure = null;
      await t.tap(find.text('Thử lại'));
      await t.pumpAndSettle();
      expect(api.calls, 3);
    },
  );
  testWidgets(
    'Draft uses catalog provider, FDI and diagnosis and prevents duplicate submission',
    (t) async {
      final scope = ProviderContainer(
        overrides: [repositoryProvider.overrideWithValue(Fixture('DOCTOR'))],
      );
      addTearDown(scope.dispose);
      final saves = <Json>[];
      final saving = Completer<Json>();
      await t.pumpWidget(
        MaterialApp(
          home: PlanEditor(
            scope.read(serviceRepositoryProvider('a')),
            [
              {
                'id': 'v',
                'diagnoses': [
                  {'description': 'Test', 'position': 0},
                ],
              },
            ],
            'v',
            (d) {
              saves.add(d);
              return saving.future;
            },
          ),
        ),
      );
      Future<void> press(String text) async {
        final f = find.text(text).first;
        await t.ensureVisible(f);
        await t.pumpAndSettle();
        await t.tap(f);
        await t.pumpAndSettle();
      }

      Future<void> fill(String key, String text) async {
        await t.enterText(find.byKey(ValueKey(key)), text);
        await t.pumpAndSettle();
      }

      await fill('title', 'Test');
      await fill('rationale', 'Reason');
      await press('Thêm giai đoạn');
      await fill('name', 'Phase');
      await press('Thêm hạng mục');
      await press('Trám');
      await press('55\n–');
      await press('Nhai');
      await press('Chẩn đoán · Test');
      await fill('rationale', 'Item');
      await press('Lưu hạng mục');
      final save = find.text('Lưu kế hoạch nháp');
      await t.ensureVisible(save);
      await t.pumpAndSettle();
      await t.tap(save);
      await t.tap(save);
      expect(saves, hasLength(1));
      final i = saves.single['phases'].first['items'].first;
      expect(i['serviceId'], 's');
      expect(i['teeth'].first['surfaces'], ['OCCLUSAL']);
      expect(i['diagnoses'].first['position'], 0);
      saving.completeError(AuthFailure.conflict);
      await t.pumpAndSettle();
      expect(find.textContaining('Tải lại'), findsOneWidget);
    },
  );
}
