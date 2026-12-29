import 'fake_auth.dart';

import 'package:pi_dental_clinic/features/auth/session.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pi_dental_clinic/app/clinic_app.dart';
import 'package:pi_dental_clinic/core/environment.dart';
import 'package:pi_dental_clinic/core/providers.dart';
import 'package:pi_dental_clinic/features/home/presentation/home_screen.dart';
import 'package:pi_dental_clinic/features/home/presentation/connectivity.dart';

Future<void> launch(WidgetTester tester, Environment config) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        repositoryProvider.overrideWithValue(FakeAuth()),
        environmentProvider.overrideWithValue(config),
      ],
      child: const ClinicApp(),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('home route opens in Vietnamese without configuration', (
    tester,
  ) async {
    await launch(tester, const Environment(baseUrl: ''));
    expect(find.text('Nha khoa Pi'), findsOneWidget);
    final context = tester.element(find.byType(HomeScreen));
    expect(Localizations.localeOf(context).languageCode, 'vi');
    expect(MaterialLocalizations.of(context).cancelButtonLabel, 'Huỷ');
    expect(Theme.of(context).useMaterial3, isTrue);
    expect(find.textContaining('ngoại tuyến'), findsOneWidget);
  });

  testWidgets('invalid configuration values are never displayed', (
    tester,
  ) async {
    await launch(tester, const Environment(baseUrl: 'bad-url'));
    expect(find.textContaining('không hợp lệ'), findsOneWidget);
    expect(find.textContaining('bad-'), findsNothing);
  });

  testWidgets('retry refreshes the actual backend status', (tester) async {
    var calls = 0;
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          repositoryProvider.overrideWithValue(FakeAuth()),
          connectivityProvider.overrideWith(
            (ref) async =>
                ++calls == 1 ? Connectivity.offline : Connectivity.ready,
          ),
        ],
        child: const ClinicApp(),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.textContaining('ngoại tuyến'), findsOneWidget);
    await tester.tap(find.text('Kiểm tra lại'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Đã kết nối'), findsOneWidget);
  });
}
