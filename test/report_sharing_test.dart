import 'package:material_ui/material_ui.dart';

import 'dart:ui' as ui;

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pi_dental_clinic/app/clinic_app.dart';
import 'package:pi_dental_clinic/features/auth/session.dart';
import 'package:pi_dental_clinic/features/auth/auth_repository.dart';
import 'package:pi_dental_clinic/features/reports/reports.dart';
import 'package:pi_dental_clinic/features/roles/roles.dart';

import 'reports_test.dart' show ReportsFake;

const id = 'e3fc45a7-7a37-4561-b38c-a3a05c43bc42';
const link =
    'pidental-dev://reports/open?version=1&clinic=$id&type=finance&from=2024-02-29&to=2024-03-01';
const fields = <String, dynamic>{
  'timeZone': 'Asia/Ho_Chi_Minh',
  'grouping': 'week',
  'from': '2024-02-29',
  'to': '2024-03-01',
  'generatedAt': '2024-03-01T17:30:00Z',
  'view': 'finance',
  'calculatedAt': '2024-03-01T17:00:00Z',
  'issued': '9007199254740993',
  'cancelled': '0',
  'netInvoiced': '9007199254740993',
  'receipts': '0',
  'refunds': '0',
  'correctionEffect': '-1000',
  'netReceipts': '-1000',
  'outstanding': '300',
  'available': '400',
  'gross': '0',
  'items': [
    {
      'name': 'SECRET',
      'amount': '1234567',
      'procedures': 0,
      'visits': 1,
      'served': 1,
      'assigned': 2,
      'unbilled': 0,
    },
  ],
  'diagnosis': 'SECRET',
  'patient': 'SECRET',
  'token': 'SECRET',
  'appointments': {'scheduled': 2},
  'completedAppointments': 1,
  'completedWalkIns': 0,
  'newPatients': 0,
  'returningPatients': 1,
  'procedures': 1,
};
Access access(Role role) => Access.select([
  Membership(id, 'Phòng khám Việt Nam ' * 8, [role]),
]);

class SharingFake extends ReportsFake {
  SharingFake(super.role);
  int requests = 0;
  bool revoked = false;
  @override
  Future<Object?> request(String method, String path, [Json? data]) async {
    if (path == 'clinics') {
      return [
        {
          'status': 'ACTIVE',
          'clinic': {'id': id, 'name': 'Phòng khám'},
          'roles': [role.code],
        },
      ];
    }
    if (!path.contains('/reports')) return [];
    requests++;
    if (revoked) throw AuthFailure.forbidden;
    query = path;
    return {...fields}..remove('items');
  }
}

void main() {
  test('Strict links preserve leap day, grouping, page and typed filter', () {
    expect(ReportDestination.parse(link)!.link, link);
    final grouped =
        "${link.replaceFirst('finance', 'services')}&grouping=week&filter=$id&page=2";
    expect(ReportDestination.parse(grouped)!.link, grouped);
    for (final bad in [
      '',
      link.replaceFirst('pidental-dev', 'https'),
      link.replaceFirst('pidental-dev', 'pidental'),
      link.replaceFirst('reports', 'evil'),
      link.replaceFirst('open', 'open/'),
      link.replaceFirst(id, 'bad'),
      link.replaceFirst('finance', 'other'),
      link.replaceFirst('version=1', 'version=2'),
      link.replaceFirst('02-29', '02-30'),
      link.replaceFirst('03-01', '01-01'),
      link.replaceFirst('2024-03', '2026-03'),
      link.replaceFirst('finance', '%66inance'),
      for (final suffix in [
        '#x',
        '&type=finance',
        '&page=1',
        '&filter=$id',
        '&redirect=home',
        '&token=x',
        '&grouping=year',
        'x' * 513,
      ])
        '$link$suffix',
    ]) {
      expect(ReportDestination.parse(bad), isNull, reason: bad);
    }
  });
  test('All projections allowlist by role and exclude detail', () {
    for (final role in Role.values) {
      for (final view in titles.keys) {
        final a = access(role);
        final result = ReportSummary.build(
          a,
          {...fields, 'view': view, 'finance': fields, 'operations': fields},
          null,
          1,
        );
        expect(result != null, a.views.contains(view), reason: '$role $view');
        if (result != null) {
          expect(result.text, isNot(contains('SECRET')));
          expect(
            result.text.contains('₫'),
            ['finance', 'management', 'outstanding'].contains(view),
          );
          expect(result.text, contains('29/02/2024'));
        }
      }
    }
    expect(
      ReportSummary.build(
        access(Role.admin),
        {...fields, 'issued': 1.2},
        null,
        1,
      ),
      isNull,
    );
  });
  testWidgets('Exact VND, timestamps and bounded PNG', (t) async {
    final s = ReportSummary.build(access(Role.admin), fields, null, 1)!;
    for (final value in [
      '9.007.199.254.740.993 ₫',
      '-1.000 ₫',
      '0 ₫',
      '00:00 02/03/2024',
      '00:30 02/03/2024',
      '300 ₫',
      '400 ₫',
    ]) {
      expect(s.text, contains(value));
    }
    await t.runAsync(() async {
      final png = await reportPng(s);
      final codec = await ui.instantiateImageCodec(png);
      final frame = await codec.getNextFrame();
      expect(frame.image.width, 1080);
      expect(frame.image.height, lessThanOrEqualTo(4096));
      frame.image.dispose();
      codec.dispose();
    });
  });
  for (final role in [Role.admin, Role.receptionist]) {
    testWidgets(
      'Cold link, preview, cancellation and current permission $role',
      (t) async {
        final fake = SharingFake(role);
        final messenger = t.binding.defaultBinaryMessenger;
        int shares = 0;
        messenger.setMockMethodCallHandler(reportChannel, (call) async {
          if (call.method == 'initial') return link;
          shares++;
          throw PlatformException(code: 'missing');
        });
        addTearDown(
          () => messenger.setMockMethodCallHandler(reportChannel, null),
        );
        await t.pumpWidget(
          ProviderScope(
            overrides: [repositoryProvider.overrideWithValue(fake)],
            child: const ClinicApp(),
          ),
        );
        await t.pumpAndSettle();
        if (role != Role.admin) {
          expect(find.text('Không có quyền truy cập'), findsOneWidget);
          expect(fake.requests, 0);
          return;
        }
        expect(fake.query, contains('from=2024-02-29'));
        Future<void> tap(Finder f) async {
          await t.tap(f);
          await t.pumpAndSettle();
        }

        Future<void> preview() async {
          await tap(find.byTooltip('Chia sẻ'));
          await tap(find.text('Văn bản'));
          expect(find.text(disclosure), findsOneWidget);
        }

        await preview();
        await tap(find.text('Hủy'));
        expect(shares, 0);
        await preview();
        await tap(find.text('Chia sẻ ngay'));
        expect(shares, 1);
        expect(find.textContaining('Không thể chia sẻ'), findsOneWidget);
        fake.revoked = true;
        await tap(find.text('Chia sẻ ngay'));
        expect(shares, 1);
        expect(find.text('Không có quyền truy cập'), findsOneWidget);
      },
    );
  }

  testWidgets(
    'Small dark screen, large text, duplicate confirmation and context change',
    (t) async {
      t.view.physicalSize = const Size(350, 720);
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.resetPhysicalSize);
      addTearDown(t.view.resetDevicePixelRatio);
      final fake = SharingFake(Role.admin);
      final container = ProviderContainer(
        overrides: [repositoryProvider.overrideWithValue(fake)],
      );
      addTearDown(container.dispose);
      await container.read(sessionProvider.future);
      await container.read(accessProvider.future);
      await t.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(
            theme: ThemeData.dark(),
            home: MediaQuery(
              data: const MediaQueryData(textScaler: TextScaler.linear(1.5)),
              child: ReportScreen(target: ReportDestination.parse(link)),
            ),
          ),
        ),
      );
      await t.pumpAndSettle();
      await t.tap(find.byTooltip('Chia sẻ'));
      await t.pumpAndSettle();
      await t.tap(find.text('Văn bản'));
      await t.pumpAndSettle();
      expect(find.text(disclosure), findsOneWidget);
      int calls = 0;
      final messenger = t.binding.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(reportChannel, (call) async {
        calls++;
        return null;
      });
      addTearDown(
        () => messenger.setMockMethodCallHandler(reportChannel, null),
      );
      final confirm = t
          .widget<FilledButton>(
            find.widgetWithText(FilledButton, 'Chia sẻ ngay'),
          )
          .onPressed!;
      confirm();
      confirm();
      await t.pumpAndSettle();
      expect(calls, 1);
      await t.tap(find.byTooltip('Chia sẻ'));
      await t.pumpAndSettle();
      await t.tap(find.text('Văn bản'));
      await t.pumpAndSettle();
      await container.read(sessionProvider.notifier).signOut();
      await t.pumpAndSettle();
      expect(find.text(disclosure), findsNothing);
      expect(find.textContaining('₫'), findsNothing);
    },
  );
  testWidgets(
    'Pending login accepts only newest destination and clears after logout',
    (t) async {
      final fake = SharingFake(Role.admin)..saved = null;
      final messenger = t.binding.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(reportChannel, (call) async => link);
      addTearDown(
        () => messenger.setMockMethodCallHandler(reportChannel, null),
      );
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
      expect(fake.requests, 0);
      await messenger.handlePlatformMessage(
        reportChannel.name,
        const StandardMethodCodec().encodeMethodCall(
          MethodCall('link', link.replaceFirst('02-29', '02-28')),
        ),
        (_) {},
      );
      await t.pumpAndSettle();
      await container.read(sessionProvider.notifier).signIn();
      await t.pumpAndSettle();
      expect(fake.query, contains('from=2024-02-28'));
      await container.read(sessionProvider.notifier).signOut();
      await t.pumpAndSettle();
      await container.read(sessionProvider.notifier).signIn();
      await t.pumpAndSettle();
      expect(find.byTooltip('Chia sẻ'), findsNothing);
      expect(fake.requests, 1);
    },
  );
}
