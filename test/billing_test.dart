import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pi_dental_clinic/app/clinic_app.dart';
import 'package:pi_dental_clinic/features/auth/session.dart';
import 'package:pi_dental_clinic/features/auth/auth_repository.dart';
import 'package:pi_dental_clinic/features/billing/billing.dart';
import 'package:pi_dental_clinic/features/roles/roles.dart';

import 'fake_auth.dart';

class BillingFake extends FakeAuth {
  BillingFake(this.role) {
    saved = profile;
  }
  Role role;
  bool fail = true;
  @override
  Future<Object?> request(String method, String path, [Json? data]) async {
    if (path == 'clinics') {
      return [
        for (final id in ['a', 'b'])
          {
            'status': 'ACTIVE',
            'clinic': {'name': id, 'id': id},
            'roles': [role.code],
          },
      ];
    }
    if (!path.contains('invoices')) return [];
    if (fail) throw AuthFailure.network;
    if (path.contains('/b/')) return [];
    final row = <String, dynamic>{
      'id': 'i',
      'patientName': 'Test Patient',
      'patientCode': 'P1',
      'createdAt': '2026-12-31T01:00:00Z',
      'total': '2160000',
      'subtotal': '2500000',
      'lineDiscount': '100000',
      'invoiceDiscount': '240000',
      'totalDiscount': '340000',
      'status': 'DRAFT',
      'items': <Json>[],
    };
    return path.endsWith('/i') ? row : [row];
  }
}

void main() {
  test('Whole VND and half-up basis points', () {
    expect(vnd('999999999999999999'), '999.999.999.999.999.999 ₫');
    expect(percentReduction(BigInt.one, 5000), BigInt.one);
    expect(percentReduction(BigInt.from(2400000), 1000), BigInt.from(240000));
    expect(() => percentReduction(BigInt.one, 10001), throwsFormatException);
  });
  for (final role in Role.values) {
    testWidgets('Billing access and session isolation $role', (t) async {
      final fake = BillingFake(role);
      final container = ProviderContainer(
        overrides: [repositoryProvider.overrideWithValue(fake)],
      );
      addTearDown(container.dispose);
      await t.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: const ClinicApp(),
        ),
      );
      await t.pumpAndSettle();
      final link = find.text('Hóa đơn nội bộ');
      if (![Role.admin, Role.receptionist].contains(role)) {
        expect(link, findsNothing);
        return;
      }
      Future<void> tap(Finder f) async {
        await t.ensureVisible(f);
        await t.pumpAndSettle();
        await t.tap(f);
        await t.pumpAndSettle();
      }

      await tap(link);
      fake.fail = false;
      await tap(find.text('Thử lại'));
      await tap(find.textContaining('Test Patient'));
      expect(find.text('Tổng cộng · 2.160.000 ₫'), findsOneWidget);
      expect(
        find.text('Nhật ký tài chính'),
        role == Role.admin ? findsOneWidget : findsNothing,
      );
      expect(find.text('Phát hành'), findsNothing);
      container.read(accessProvider.notifier).select('b');
      await t.pumpAndSettle();
      expect(find.textContaining('Test Patient'), findsNothing);
      expect(find.text('Không có dữ liệu.'), findsOneWidget);
      fake.role = Role.doctor;
      await container.read(accessProvider.notifier).refresh();
      await t.pumpAndSettle();
      expect(find.text('Tạo hóa đơn'), findsNothing);
      await container.read(sessionProvider.notifier).signOut();
      await t.pumpAndSettle();
      expect(link, findsNothing);
    });
  }
}
