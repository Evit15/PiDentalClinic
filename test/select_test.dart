import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pi_dental_clinic/brand/select.dart';
import 'package:pi_dental_clinic/brand/theme.dart';

void main() {
  testWidgets('Lựa chọn đến muộn, chỉnh sửa, mất tiêu điểm và khóa trường', (
    t,
  ) async {
    String? changed;
    Future<void> show({
      bool loaded = true,
      bool enabled = true,
      String? value = 'a',
      bool error = false,
    }) async {
      await t.pumpWidget(
        MaterialApp(
          theme: PiBrand.theme(),
          home: Scaffold(
            body: Column(
              children: [
                piSelectField<String>(
                  initialValue: value,
                  decoration: InputDecoration(
                    labelText: 'Bác sĩ',
                    errorText: error ? 'Kiểm tra lại' : null,
                  ),
                  items: [
                    if (loaded)
                      const DropdownMenuItem(
                        value: 'a',
                        child: Text('Bác sĩ A'),
                      ),
                    const DropdownMenuItem(value: 'b', child: Text('Bác sĩ B')),
                  ],
                  onChanged: enabled ? (v) => changed = v : null,
                ),
                const TextField(),
              ],
            ),
          ),
        ),
      );
      await t.pumpAndSettle();
    }

    await show(loaded: false);
    expect(find.text('Chưa chọn'), findsOneWidget);
    await show();
    expect(find.text('Bác sĩ A'), findsOneWidget);
    expect(changed, isNull);
    await t.tap(find.text('Bác sĩ A'));
    await t.pumpAndSettle();
    await t.tap(find.text('Bác sĩ B').last);
    await t.pumpAndSettle();
    expect(changed, 'b');
    await t.tap(find.byType(TextField));
    await show(enabled: false, error: true);
    expect(find.text('Kiểm tra lại'), findsOneWidget);
    expect(find.text('Bác sĩ B'), findsOneWidget);
    expect(
      t
          .widget<DropdownButton<String>>(find.byType(DropdownButton<String>))
          .value,
      'b',
    );
  });
}
