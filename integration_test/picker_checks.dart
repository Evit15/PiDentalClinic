import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

/// Exercise the real modal route without changing the workflow's fixture dates.
Future<void> cancelPicker(WidgetTester tester, Type type) async {
  final dialog = find.byType(type);
  expect(dialog, findsOneWidget);
  final context = tester.element(dialog);
  expect(ModalRoute.of(context)?.isCurrent, isTrue);
  expect(tester.getSize(dialog).isEmpty, isFalse);
  Navigator.of(context).pop();
  await tester.pumpAndSettle();
  expect(dialog, findsNothing);
}
