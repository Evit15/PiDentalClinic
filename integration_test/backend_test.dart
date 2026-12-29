import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:pi_dental_clinic/main.dart' as app;

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('Android reaches both NestJS probes', (tester) async {
    app.main();
    final ready = find.text('Đã kết nối máy chủ và cơ sở dữ liệu.');
    for (var i = 0; i < 100 && ready.evaluate().isEmpty; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }
    expect(ready, findsOneWidget);
    expect(find.text('Đăng nhập bằng Google'), findsOneWidget);
  });
}
