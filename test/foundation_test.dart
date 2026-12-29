import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pi_dental_clinic/core/clinic_format.dart';
import 'package:pi_dental_clinic/core/environment.dart';
import 'package:pi_dental_clinic/features/home/presentation/connectivity.dart';
import 'package:timezone/data/latest.dart' as tz;

void main() {
  setUpAll(tz.initializeTimeZones);

  test('Vietnamese currency uses whole dong', () {
    expect(formatVnd(100000), matches(RegExp(r'^100\.000\s*₫$')));
  });

  test('clinic midnight crosses the UTC year boundary', () {
    expect(formatClinicDate(DateTime.utc(2025, 12, 31, 16, 59)), '31/12/2025');
    expect(formatClinicDate(DateTime.utc(2025, 12, 31, 17)), '01/01/2026');
  });

  test('permit emulator HTTP in debug only and HTTPS in both modes', () {
    const emulator = 'http://10.0.2.2:8080';
    expect(Environment.parseOrigin(emulator, allowEmulator: true), isNotNull);
    expect(Environment.parseOrigin(emulator, allowEmulator: false), isNull);
    for (final debug in [false, true]) {
      expect(
        Environment.parseOrigin(
          'https://example.invalid',
          allowEmulator: debug,
        ),
        isNotNull,
      );
      for (final value in [
        '',
        'http://example.invalid',
        'http://10.0.2.2.example.invalid',
        'https://example.invalid/?key=value',
        'https://user@example.invalid',
        'https://example.invalid/path',
      ]) {
        expect(Environment.parseOrigin(value, allowEmulator: debug), isNull);
      }
    }
  });

  final origin = Uri.parse('http://10.0.2.2:8080');
  test('only exact health and readiness responses mean ready', () async {
    for (final code in [200, 503]) {
      final paths = <String>[];
      final client = MockClient((request) async {
        paths.add(request.url.path);
        expect(request.followRedirects, isFalse);
        return paths.length == 1
            ? http.Response('{"status":"ok"}', 200)
            : http.Response('{"status":"ready"}', code);
      });
      expect(
        await checkBackend(client, origin),
        code == 200 ? Connectivity.ready : Connectivity.unavailable,
      );
      expect(paths, ['/api/v1/health', '/api/v1/health/ready']);
    }
  });

  test('invalid responses and transport failures stay offline', () async {
    for (final client in [
      MockClient((_) async => http.Response('invalid', 200)),
      MockClient((_) async => throw http.ClientException('unavailable')),
    ]) {
      expect(await checkBackend(client, origin), Connectivity.offline);
    }
  });
}
