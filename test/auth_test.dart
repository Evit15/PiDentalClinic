import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart';
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pi_dental_clinic/app/clinic_app.dart';
import 'package:pi_dental_clinic/features/auth/session.dart';
import 'package:pi_dental_clinic/features/auth/auth_repository.dart';
import 'package:pi_dental_clinic/features/auth/data/profile_api.dart';

import 'fake_auth.dart';

void main() {
  final origin = Uri.https('example.invalid');
  test(
    'refresh once on unauthorized response without following redirects',
    () async {
      final attempts = <bool>[];
      final api = ProfileApi(
        MockClient((request) async {
          if (request.url.path == '/api/v1/environment') {
            return Response('{"environment":"development"}', 200);
          }
          expect(request.url.path, '/api/v1/auth/me');
          expect(request.followRedirects, isFalse);
          expect(request.headers['Authorization'], 'Bearer ${attempts.last}');
          return attempts.last
              ? Response(
                  '{"displayName":null,"email":"test@example.invalid"}',
                  200,
                )
              : Response('', 401);
        }),
        origin,
      );
      expect(
        (await api.me((force) async {
          attempts.add(force);
          return '$force';
        })).email,
        profile.email,
      );
      expect(attempts, [false, true]);
    },
  );
  for (final item in {
    401: AuthFailure.session,
    403: AuthFailure.forbidden,
    503: AuthFailure.server,
    302: AuthFailure.server,
  }.entries) {
    test('safe failure ${item.key}', () async {
      var calls = 0;
      final api = ProfileApi(
        MockClient((request) async {
          if (request.url.path == '/api/v1/environment') {
            return Response('{"environment":"development"}', 200);
          }
          calls++;
          return Response('private', item.key);
        }),
        origin,
      );
      await expectLater(api.me((_) async => 'fake'), throwsA(item.value));
      expect(calls, item.key == 401 ? 2 : 1);
    });
  }
  test('reject wrong environment before requesting credentials', () async {
    final api = ProfileApi(
      MockClient((request) async {
        expect(request.headers.containsKey('Authorization'), isFalse);
        return Response('{"environment":"production"}', 200);
      }),
      origin,
    );
    await expectLater(
      api.me((_) async => fail('unexpected token')),
      throwsA(AuthFailure.server),
    );
  });
  final button = find.text('Đăng nhập bằng Google');
  Future<void> launch(WidgetTester tester, FakeAuth repo) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [repositoryProvider.overrideWithValue(repo)],
        child: const ClinicApp(),
      ),
    );
    await tester.pumpAndSettle();
  }

  String route(WidgetTester tester) =>
      GoRouter.of(tester.element(find.byType(Scaffold))).state.uri.path;
  testWidgets('login, duplicate prevention, navigation and logout', (
    tester,
  ) async {
    final pending = Completer<Profile?>();
    final repo = FakeAuth()..login = (() => pending.future);
    await launch(tester, repo);
    expect(route(tester), '/login');
    await tester.tap(button);
    await tester.tap(button);
    await tester.pump();
    expect(repo.calls, 1);
    expect(find.byType(LinearProgressIndicator), findsOneWidget);
    pending.complete(profile);
    await tester.pumpAndSettle();
    expect(route(tester), '/');
    expect(find.text(profile.email), findsOneWidget);
    await tester.tap(find.text('Đăng xuất'));
    await tester.pumpAndSettle();
    expect(repo.saved, isNull);
    expect(route(tester), '/login');
    expect(find.text(profile.email), findsNothing);
  });
  testWidgets('restore persisted profile', (tester) async {
    await launch(tester, FakeAuth()..saved = profile);
    expect(find.text(profile.email), findsOneWidget);
  });
  testWidgets('cancel silently, allow retry after network failure', (
    tester,
  ) async {
    final repo = FakeAuth()..login = (() async => null);
    await launch(tester, repo);
    await tester.tap(button);
    await tester.pumpAndSettle();
    expect(button, findsOneWidget);
    repo.login = () async => throw AuthFailure.network;
    await tester.tap(button);
    await tester.pumpAndSettle();
    expect(find.textContaining('kiểm tra mạng'), findsOneWidget);
  });
}
