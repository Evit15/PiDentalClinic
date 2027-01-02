import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pi_dental_clinic/features/notifications/inbox.dart';
import 'package:pi_dental_clinic/features/notifications/push.dart';
import 'package:pi_dental_clinic/features/notifications/settings.dart';

import 'package:pi_dental_clinic/features/auth/session.dart';
import 'package:timezone/data/latest.dart' as tz;

import 'booking_test.dart' show BookingFixture, row;

const _id = '00000000-0000-4000-8000-000000000123';

class _NoticeFixture extends BookingFixture {
  @override
  Future<Object?> request(
    String method,
    String path, [
    Map<String, dynamic>? data,
  ]) async {
    if (path.endsWith('/destination')) {
      return {
        'id': _id,
        'version': 1,
        'resourceId': _id,
        'clinicId': _id,
        'audience': 'personal',
        'kind': 'confirmed',
      };
    }
    if (path.contains('/detail/')) return {...row, 'id': _id};
    if (path.endsWith('/read')) return {};
    throw StateError('Unexpected fixture request');
  }
}

void main() {
  testWidgets('Scope loss redacts an open appointment dialog at 320 dp', (
    tester,
  ) async {
    tz.initializeTimeZones();
    tester.view.physicalSize = const Size(320, 568);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    var active = true;
    final container = ProviderContainer(
      overrides: [
        repositoryProvider.overrideWithValue(_NoticeFixture()),
        noticeScope.overrideWith(
          (ref) => active
              ? (
                  user: (email: 'fixture@example.test', displayName: null),
                  clinic: null,
                  role: null,
                )
              : null,
        ),
        inboxProvider(
          null,
        ).overrideWith((ref) async => {'items': [], 'unread': 0, 'next': null}),
      ],
    );
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: const MaterialApp(home: Inbox(openId: _id)),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Thông tin lịch hẹn'), findsOneWidget);
    active = false;
    container.invalidate(noticeScope);
    await tester.pumpAndSettle();
    expect(find.text('Thông tin lịch hẹn'), findsNothing);
    expect(find.text('Đóng'), findsNothing);
    final warning = find.text('Không thể mở thông báo.');
    expect(warning, findsOneWidget);
    expect(
      const Rect.fromLTWH(
        0,
        0,
        320,
        568,
      ).contains(tester.getRect(warning).bottomRight),
      isTrue,
    );
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.byType(AlertDialog), findsNothing);
  });

  testWidgets('small inbox recovers from a failed initial request', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(320, 480);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final first = Completer<Map<String, dynamic>>();
    var calls = 0;
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          noticeScope.overrideWithValue(null),
          inboxProvider(null).overrideWith((ref) async {
            if (++calls == 1) return first.future;
            return {'items': [], 'unread': 0, 'next': null};
          }),
        ],
        child: const MaterialApp(home: Inbox()),
      ),
    );
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    first.completeError(StateError('offline'));
    await tester.pumpAndSettle();
    await tester.tap(find.textContaining('Thử lại'));
    await tester.pumpAndSettle();
    expect(find.text('Chưa có thông báo'), findsOneWidget);
    expect(calls, 2);
  });
  test('accept only opaque UUID v4 tap references', () {
    const id = '01234567-abcd-4123-8123-0123456789ab';
    expect(validNoticeId(id), isTrue);
    for (final value in [
      null,
      '$id\n',
      '$id?path=/billing',
      '/$id',
      {'id': id},
      id.replaceFirst('4123', '1123'),
    ]) {
      expect(validNoticeId(value), isFalse);
    }
  });
  test('personal offsets can restore defaults', () {
    expect(parseOffsets(''), isEmpty);
    expect(parseOffsets('120, 30'), [120, 30]);
    for (final input in ['1,1', '0', '1,', '10081', '1,2,3,4,5,6,7,8,9']) {
      expect(parseOffsets(input), isNull);
    }
  });
  test('relative times use elapsed time across zones', () {
    final start = DateTime.utc(2035);
    expect(relativeTime(start, start.toLocal()), 'Vừa xong');
    expect(
      relativeTime(start, start.add(const Duration(minutes: 12))),
      '12 phút trước',
    );
    expect(
      relativeTime(start, start.add(const Duration(hours: 3))),
      '3 giờ trước',
    );
    expect(
      relativeTime(start, start.add(const Duration(days: 2))),
      '2 ngày trước',
    );
  });
}
