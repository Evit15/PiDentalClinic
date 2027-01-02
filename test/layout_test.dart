import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pi_dental_clinic/brand/layout.dart';

void main() {
  testWidgets('Compact form, filters, sections and list geometry at 320 dp', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(320, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      MaterialApp(
        theme: PiBrand.theme(),
        home: Scaffold(
          body: PiList(
            children: [
              const TextField(),
              const TextField(),
              FilledButton(onPressed: () {}, child: const Text('Lưu')),
              const PiBreak(),
              for (final value in ['A', 'B'])
                piDropdown<String>(
                  value: value,
                  items: [DropdownMenuItem(value: value, child: Text(value))],
                  onChanged: null,
                ),
              piCard(child: const Text('Một')),
              piCard(child: const Text('Hai')),
            ],
          ),
        ),
      ),
    );
    final rect = tester.getRect;
    final fields = find.byType(TextField);
    final button = rect(find.byType(FilledButton));
    final menus = find.byType(DropdownButton<String>);
    final cards = find.byType(Card);
    expect(rect(fields.first).left, 16);
    expect(rect(fields.first).right, 304);
    expect(rect(fields.last).top - rect(fields.first).bottom, 8);
    expect(button.top - rect(fields.last).bottom, 8);
    expect(button.height, greaterThanOrEqualTo(48));
    expect(rect(menus.first).top - button.bottom, 16);
    expect(rect(menus.last).top - rect(menus.first).bottom, 8);
    expect(rect(cards.last).top - rect(cards.first).bottom, 12);
    expect(rect(find.text('Một')), rect(cards.first).deflate(16));
    expect(find.text('A').hitTestable(), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
