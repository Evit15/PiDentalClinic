import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pi_dental_clinic/app/clinic_app.dart';
import 'package:pi_dental_clinic/core/environment.dart';
import 'package:pi_dental_clinic/core/providers.dart';
import 'package:pi_dental_clinic/features/home/presentation/home_screen.dart';

Future<void> launch(WidgetTester tester, Environment config) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [environmentProvider.overrideWithValue(config)],
      child: const ClinicApp(),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('home route opens in Vietnamese without configuration', (
    tester,
  ) async {
    await launch(tester, const Environment(url: '', publishableKey: ''));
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
    await launch(
      tester,
      const Environment(url: 'bad-url', publishableKey: 'bad-key'),
    );
    expect(find.textContaining('không hợp lệ'), findsOneWidget);
    expect(find.textContaining('bad-'), findsNothing);
  });

  testWidgets(
    'public settings show configuration status without a network call',
    (tester) async {
      await launch(
        tester,
        const Environment(
          url: 'https://example.invalid',
          publishableKey: 'sb_publishable_fixture',
        ),
      );
      expect(find.textContaining('Đã thiết lập'), findsOneWidget);
      expect(find.textContaining('fixture'), findsNothing);
    },
  );
}
