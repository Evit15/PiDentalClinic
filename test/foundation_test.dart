import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pi_dental_clinic/core/clinic_format.dart';
import 'package:pi_dental_clinic/core/environment.dart';
import 'package:pi_dental_clinic/core/providers.dart';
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

  test('invalid or private settings cannot create a client', () {
    for (final config in const [
      Environment(url: '', publishableKey: ''),
      Environment(
        url: 'http://example.invalid',
        publishableKey: 'sb_publishable_fixture',
      ),
      Environment(
        url: 'https://example.invalid',
        publishableKey: 'sb_secret_fixture',
      ),
      Environment(url: 'https://example.invalid', publishableKey: ''),
    ]) {
      final container = ProviderContainer.test(
        overrides: [environmentProvider.overrideWithValue(config)],
      );
      expect(container.read(supabaseClientProvider), isNull);
    }
  });

  test('public settings create a reusable client on demand', () {
    const settings = Environment(
      url: 'https://example.invalid',
      publishableKey: 'sb_publishable_fixture',
    );
    final container = ProviderContainer.test(
      overrides: [environmentProvider.overrideWithValue(settings)],
    );
    final client = container.read(supabaseClientProvider);
    expect(client, isNotNull);
    expect(container.read(supabaseClientProvider), same(client));
  });
}
