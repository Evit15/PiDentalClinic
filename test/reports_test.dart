import 'dart:async';

import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pi_dental_clinic/features/reports/report_api.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pi_dental_clinic/app/clinic_app.dart';
import 'package:pi_dental_clinic/features/auth/session.dart';
import 'package:pi_dental_clinic/features/auth/auth_repository.dart';
import 'package:pi_dental_clinic/features/roles/roles.dart';

import 'fake_auth.dart';

class ReportsFake extends FakeAuth {
  ReportsFake(this.role) {
    saved = profile;
  }
  final Role role;
  bool fail = true;
  Completer<Object?>? pending;
  String query = '';
  @override
  Future<Object?> request(String method, String path, [Json? data]) async {
    if (path == 'clinics') {
      return [
        {
          'status': 'ACTIVE',
          'clinic': {'id': 'a', 'name': 'Test'},
          'roles': [role.code],
        },
      ];
    }
    if (!path.contains('/reports')) return [];
    query = path;
    if (fail) throw AuthFailure.network;
    if (pending != null && path.contains('yesterday')) {
      return pending!.future;
    }
    final view = Uri.parse(path).queryParameters['view'];
    return <String, dynamic>{
      if (view == 'outstanding' || view == 'doctors' || view == 'services') ...{
        'items': [
          <String, dynamic>{
            'code': path.contains('page=2') ? 'ROW2' : 'ROW1',
            'amount': '25',
            'procedures': 1,
          },
        ],
        'more': !path.contains('page=2'),
      },
      if (view == 'management') ...{
        'finance': <String, dynamic>{
          'calculatedAt': '2026-12-31T04:00:00Z',
          'netInvoiced': '-500000',
        },
        'operations': <String, dynamic>{
          'appointments': <String, dynamic>{'operational': 0},
        },
        'services': [],
        'doctors': [],
      },
      'netInvoiced': '-500000',
      'view': Uri.parse(path).queryParameters['view'],
      'timeZone': 'Asia/Ho_Chi_Minh',
      'empty': true,
      'from': '2026-12-31',
      'to': '2026-12-31',
      'appointments': {'operational': 0, 'statuses': <String, dynamic>{}},
      'tomorrow': {'operational': 0, 'statuses': <String, dynamic>{}},
      'arrivals': <String, dynamic>{},
      'calculatedAt': '2026-12-31T04:00:00Z',
      'gross': '0',
      'available': '9007199254740993',
      'outstanding': '0',
    };
  }
}

void main() {
  test('Calendar filter and report model', () {
    expect(
      ReportPeriod(
        'custom',
        from: DateTime(2024, 2, 29),
        to: DateTime(2024, 3, 1),
        weekly: true,
      ).toQuery(),
      {
        'period': 'custom',
        'from': '2024-02-29',
        'to': '2024-03-01',
        'grouping': 'week',
      },
    );
    expect(
      () => Report.parse({'view': 'finance'}, 'operations'),
      throwsFormatException,
    );
  });

  for (final role in Role.values) {
    testWidgets('Report views and retry for $role', (t) async {
      final fake = ReportsFake(role);
      await t.pumpWidget(
        ProviderScope(
          overrides: [repositoryProvider.overrideWithValue(fake)],
          child: const ClinicApp(),
        ),
      );
      await t.pumpAndSettle();
      final link = find.text('Báo cáo nội bộ');
      if (role == Role.patient || role == Role.assistant) {
        expect(link, findsNothing);
        GoRouter.of(t.element(find.text('Đăng xuất'))).go('/reports');
        await t.pumpAndSettle();
        expect(find.text('Bạn không có quyền truy cập.'), findsOneWidget);
        return;
      }
      Future<void> press(Finder f) async {
        await t.ensureVisible(f);
        await t.pumpAndSettle();
        await t.tap(f);
        await t.pumpAndSettle();
      }

      await press(link);
      expect(
        fake.query,
        contains(role == Role.doctor ? 'view=personal' : 'view=operations'),
      );
      expect(fake.query, contains('period=today'));
      fake.fail = false;
      await press(find.text('Thử lại'));
      expect(find.text('Không có phát sinh trong kỳ.'), findsOneWidget);
      expect(
        find.text('Tài chính'),
        role == Role.admin ? findsOneWidget : findsNothing,
      );
      if (role == Role.admin) {
        await press(find.text('Tổng quan phòng khám'));
        expect(find.text('-500.000 ₫'), findsOneWidget);
        await press(find.text('Công nợ'));
        await press(find.text('Trang sau'));
        expect(find.text('ROW2'), findsOneWidget);
        expect(find.textContaining('Tính lúc'), findsOneWidget);
        for (final label in ['Bác sĩ', 'Dịch vụ']) {
          await press(find.text(label));
          expect(find.text('ROW1'), findsOneWidget);
        }
        fake.pending = Completer();
        await t.ensureVisible(find.text('Hôm qua'));
        await t.pumpAndSettle();
        await t.tap(find.text('Hôm qua'));
        await t.pump();
        expect(find.byType(LinearProgressIndicator), findsOneWidget);
        await t.tap(find.text('Tài chính'));
        await t.pumpAndSettle();
        fake.pending!.completeError(AuthFailure.network);
        await t.pumpAndSettle();
        expect(find.text('Thử lại'), findsNothing);
        await press(find.byTooltip('Làm mới'));
        expect(fake.query, contains('period=month'));
        expect(find.text('9.007.199.254.740.993 ₫'), findsOneWidget);
      }
    });
  }
}
