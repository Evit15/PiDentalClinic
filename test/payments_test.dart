import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pi_dental_clinic/features/auth/auth_repository.dart';
import 'package:pi_dental_clinic/features/auth/session.dart';
import 'package:pi_dental_clinic/features/billing/billing.dart';
import 'package:pi_dental_clinic/features/roles/roles.dart';

import 'billing_test.dart' show BillingFake;

class FinanceFake extends BillingFake {
  FinanceFake(super.role);
  final attempts = <Json>[];
  bool paid = false;
  @override
  Future<Object?> request(String method, String path, [Json? data]) async {
    if (!path.contains('/finance/')) return super.request(method, path, data);
    if (method == 'POST') {
      attempts.add(data!);
      if (attempts.length == 1) throw AuthFailure.network;
      if (attempts.length == 3) throw AuthFailure.conflict;
      paid = true;
      return {'number': 'PAY-2026-000001'};
    }
    if (path.contains('/history')) {
      if (path.contains('kind=DEPOSIT')) {
        return [
          {
            'id': 'd',
            'number': 'D',
            'kind': 'DEPOSIT',
            'postedAt': '2026-12-31T01:00:00Z',
            'amount': '80',
            'remaining': '80',
          },
        ];
      }
      return [];
    }
    return {
      'count': paid ? 0 : 1,
      'deposit': '80',
      'outstanding': paid ? '0' : '100',
      'invoices': [],
      'invoice': {
        'total': '100',
        'outstanding': paid ? '0' : '100',
        'settled': paid ? '100' : '0',
        'status': paid ? 'PAID' : 'UNPAID',
        'number': 'INV',
      },
    };
  }
}

void main() {
  test('exact settlement and zero invoice', () {
    final invoice = Settlement({
      'number': 'INV',
      'status': 'PAID',
      'total': '0',
      'settled': '0',
      'outstanding': '0',
    });
    expect(invoice.status, 'Đã thanh toán đủ');
    expect(invoice.due, BigInt.zero);
    expect(
      vnd(BigInt.parse('999999999999999999')),
      '999.999.999.999.999.999 ₫',
    );
  });
  for (final role in [Role.admin, Role.receptionist]) {
    testWidgets('validation, adjustment grants, safe retry and refresh $role', (
      t,
    ) async {
      final fake = FinanceFake(role);
      final container = ProviderContainer(
        overrides: [repositoryProvider.overrideWithValue(fake)],
      );
      addTearDown(container.dispose);
      await container.read(sessionProvider.future);
      await container.read(accessProvider.future);
      final keys = <String, String>{};
      t.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        FinanceApi.channel,
        (call) async {
          final k = call.arguments as String;
          if (call.method == 'clear') return keys.remove(k);
          return keys.putIfAbsent(k, () => '${keys.length}');
        },
      );
      await t.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: const MaterialApp(
            home: Scaffold(
              body: SingleChildScrollView(
                child: FinancePanel('p', 'Test', invoiceId: 'i'),
              ),
            ),
          ),
        ),
      );
      expect(find.byType(LinearProgressIndicator), findsOneWidget);
      await t.pumpAndSettle();
      Future<void> tap(String text) async {
        final f = find.text(text);
        await t.ensureVisible(f);
        await t.pumpAndSettle();
        await t.tap(f);
        await t.pumpAndSettle();
      }

      const check = 'Kiểm tra giao dịch';
      Future<void> invalid() async {
        await tap(check);
        expect(find.textContaining('Kiểm tra số tiền'), findsOneWidget);
      }

      expect(find.text('Chưa có giao dịch.'), findsOneWidget);
      await tap('Nhận tiền đặt cọc');
      await invalid();
      await tap('Bỏ qua');
      await tap('Sử dụng tiền đặt cọc');
      expect(
        find.text('Hoàn tiền đặt cọc'),
        role == Role.admin ? findsOneWidget : findsNothing,
      );
      if (role == Role.admin) {
        for (final a in ['Hoàn tiền đặt cọc', 'Đảo khoản đặt cọc']) {
          await tap(a);
          await invalid();
          await tap('Bỏ qua');
        }
      }
      await tap('Phân bổ khoản này');
      await t.enterText(find.byType(TextField), '81');
      await invalid();
      await tap('Bỏ qua');
      await tap('Ghi nhận thanh toán');
      for (final v in ['101', '0', '1.2', '-1']) {
        await t.enterText(find.byType(TextField), v);
        await invalid();
      }
      await t.enterText(find.byType(TextField), '100');
      await tap('Thẻ');
      await invalid();
      await tap('Tiền mặt');
      await tap(check);
      final submit = find.text('Xác nhận giao dịch');
      await t.ensureVisible(submit);
      await t.pumpAndSettle();
      await t.tap(submit);
      await t.tap(submit);
      await t.pumpAndSettle();
      expect(fake.attempts.length, 1);
      await tap('Thử lại giao dịch');
      expect(fake.attempts.first, fake.attempts.last);
      expect(keys, isEmpty);
      expect(find.text('Đã thanh toán đủ'), findsOneWidget);
      expect(find.text('Ghi nhận thanh toán'), findsNothing);
      await tap('Nhận tiền đặt cọc');
      await t.enterText(find.byType(TextField), '10');
      await tap(check);
      await tap('Xác nhận giao dịch');
      expect(find.textContaining('Dữ liệu đã thay đổi'), findsOneWidget);
    });
  }
}
