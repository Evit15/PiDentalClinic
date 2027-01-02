import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pi_dental_clinic/brand/theme.dart';
import 'package:pi_dental_clinic/features/clinical/chart.dart';

void main() {
  testWidgets('Compact queue title remains navy on a white app bar', (
    tester,
  ) async {
    const label = 'Lịch khám hôm nay';
    await tester.pumpWidget(
      MaterialApp(
        theme: PiBrand.theme(),
        home: Builder(
          builder: (context) => Scaffold(
            appBar: AppBar(
              title: Text(
                label,
                style: Theme.of(context).textTheme.titleMedium,
                maxLines: 2,
              ),
            ),
          ),
        ),
      ),
    );
    final text = tester.widget<RichText>(
      find.descendant(of: find.text(label), matching: find.byType(RichText)),
    );
    expect(text.text.style?.color, PiBrand.navy);
    expect(tester.getSize(find.text(label)).height, greaterThan(0));
  });
  test('Brand text and field contrast', () {
    final theme = PiBrand.theme();
    final scheme = theme.colorScheme;
    final type = theme.textTheme;
    for (final style in [
      type.headlineLarge,
      type.headlineMedium,
      type.titleLarge,
      type.titleMedium,
      type.bodyLarge,
      type.labelLarge,
    ]) {
      expect(style?.color, PiBrand.navy);
    }
    void contrast(Color a, Color b, double minimum) {
      final values = [a.computeLuminance(), b.computeLuminance()]..sort();
      expect(
        (values.last + .05) / (values.first + .05),
        greaterThanOrEqualTo(minimum),
      );
    }

    contrast(scheme.primary, scheme.onPrimary, 4.5);
    contrast(scheme.tertiary, scheme.onTertiary, 4.5);
    contrast(scheme.surface, scheme.onSurfaceVariant, 4.5);
    contrast(scheme.surface, scheme.outline, 3);
    contrast(scheme.secondaryContainer, scheme.onSecondaryContainer, 4.5);
    contrast(scheme.error, scheme.surface, 4.5);
  });
  testWidgets('Vietnamese field and clinical semantics at double scale', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(320, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      MaterialApp(
        theme: PiBrand.theme(),
        home: MediaQuery(
          data: const MediaQueryData(textScaler: TextScaler.linear(2)),
          child: Scaffold(
            body: ListView(
              children: [
                const TextField(
                  decoration: InputDecoration(
                    labelText: 'Tên bệnh nhân hoặc mã',
                    errorText: 'Vui lòng kiểm tra thông tin',
                  ),
                ),
                ToothChart('PERMANENT', const [], (_) {}),
              ],
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.bySemanticsLabel(RegExp('Răng 18')), findsWidgets);
    expect(
      tester.getSize(find.byType(TextButton).first).shortestSide,
      greaterThanOrEqualTo(48),
    );
    expect(tester.takeException(), isNull);
  });
}
