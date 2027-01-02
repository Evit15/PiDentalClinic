import '../brand/theme.dart';
import '../features/notifications/inbox.dart';
import '../features/notifications/push.dart';
import '../features/notifications/settings.dart';
import '../features/reports/reports.dart';
import '../features/billing/billing.dart';
import '../features/clinical/history.dart';
import '../features/services/data/service_repository.dart';
import '../features/clinical/screen.dart';
import '../features/appointments/data/repository.dart';
import '../features/appointments/domain/daily.dart';
import '../features/appointments/domain/booking.dart';
import '../features/appointments/presentation/screen.dart';
import '../features/doctor_schedule/presentation/screen.dart';
import '../features/doctor_schedule/domain/schedule.dart';
import '../features/services/domain/catalog.dart';
import '../features/services/presentation/catalog_screen.dart';
import '../features/patient_access/screens.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../features/auth/session.dart';
import '../features/patients/domain/patient.dart';
import '../features/patients/presentation/directory.dart';
import '../features/roles/roles.dart';
import '../features/roles/screens.dart';
import '../features/home/presentation/home_screen.dart';

final _routerProvider = Provider((ref) {
  final refresh = ValueNotifier(0);
  ref.listen(sessionProvider, (_, _) => refresh.value++);
  ref.listen(accessProvider, (_, _) => refresh.value++);
  Widget admin(GoRouterState state) {
    final access = ref.read(accessProvider).value;
    if (access == null || !access.admin) return const Denied();
    final id = access.clinic!.id;
    return MembersPage(
      id,
      key: ValueKey((id, state.uri.path)),
      member: state.pathParameters['id'],
      audit: state.uri.path == '/audit',
    );
  }

  late final ReportLinks links;
  final router = GoRouter(
    refreshListenable: refresh,
    redirect: (_, state) {
      final path = state.uri.path;
      if (path == '/report-invalid') return null;
      if (ref.read(sessionProvider).value == null) {
        return path == '/login' ? null : '/login';
      }
      if ((path == '/notifications' || path == '/notification-settings') &&
          (state.uri.hasQuery ||
              state.uri.hasFragment ||
              state.extra != null &&
                  (path != '/notifications' || !validNoticeId(state.extra)))) {
        return '/denied';
      }
      if (path == '/history' &&
          (ref.read(accessProvider).value?.role != Role.doctor ||
              state.extra is! (AppointmentRepository, String))) {
        return '/denied';
      }
      if (path == '/clinical' &&
          (ref.read(accessProvider).value?.role != Role.doctor ||
              state.extra is! DailyVisit)) {
        return '/denied';
      }
      if (path == '/appointments' &&
          ref.read(accessProvider).value?.staffAppointments != true) {
        return '/denied';
      }
      if (path == '/schedule' &&
          ref.read(accessProvider).value?.schedule != true) {
        return '/denied';
      }
      if (path == '/reports' &&
          ref.read(accessProvider).value?.views.isNotEmpty != true) {
        return '/denied';
      }
      if (path == '/billing' &&
          ref.read(accessProvider).value?.billing != true) {
        return '/denied';
      }
      if (path == '/services' &&
          ref.read(accessProvider).value?.catalog != true) {
        return '/denied';
      }
      if (path == '/reviews' &&
          ref.read(accessProvider).value?.writePatients != true) {
        return '/denied';
      }
      if (path == '/patients' &&
          ref.read(accessProvider).value?.directory != true) {
        return '/denied';
      }
      if (path == '/login') return '/';
      if ((path.startsWith('/members') || path == '/audit') &&
          ref.read(accessProvider).value?.admin != true) {
        return '/denied';
      }
      return null;
    },
    routes: [
      GoRoute(
        path: '/notifications',
        builder: (_, state) => Inbox(
          key: ValueKey(state.extra),
          openId: validNoticeId(state.extra) ? state.extra as String : null,
        ),
      ),
      GoRoute(
        path: '/notification-settings',
        builder: (_, _) => const NoticeSettings(),
      ),
      GoRoute(
        path: '/history',
        builder: (_, state) => Consumer(
          builder: (_, ref, _) {
            final scope = ref.watch(historyScopeProvider);
            if (scope == null ||
                state.extra is! (AppointmentRepository, String)) {
              return const Denied();
            }
            final (api, id) = state.extra as (AppointmentRepository, String);
            if (!identical(api, scope.api)) {
              return const Denied();
            }
            return History(
              api,
              id,
              key: ValueKey((scope, id)),
              onDenied: () {
                ref.read(accessProvider.notifier).refresh();
                if (ref.context.mounted) {
                  ref.context.go('/denied');
                }
              },
            );
          },
        ),
      ),
      GoRoute(
        path: '/clinical',
        builder: (_, state) {
          final access = ref.read(accessProvider).value;
          if (access?.role != Role.doctor ||
              access?.clinic == null ||
              state.extra is! DailyVisit) {
            return const Denied();
          }
          return Consumer(
            builder: (_, ref, _) => ClinicalScreen(
              ref.watch(appointmentsProvider(access!.clinic!.id)),
              state.extra as DailyVisit,
              catalog: ref.watch(serviceRepositoryProvider(access.clinic!.id)),
              key: ValueKey(access.clinic!.id),
            ),
          );
        },
      ),
      for (final path in ['/book', '/my-appointments', '/appointments'])
        GoRoute(path: path, builder: (_, _) => AppointmentScreen(path)),
      GoRoute(
        path: '/report-invalid',
        builder: (_, _) => const ReportProblem(invalid: true),
      ),
      GoRoute(path: '/report-denied', builder: (_, _) => const ReportProblem()),
      GoRoute(
        path: '/report-loading',
        builder: (_, _) =>
            const Scaffold(body: Center(child: CircularProgressIndicator())),
      ),
      GoRoute(
        path: '/report-retry',
        builder: (_, _) => Scaffold(
          body: Center(
            child: Column(
              spacing: PiBrand.gap,
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text('Không thể tải báo cáo.'),
                TextButton(onPressed: links.open, child: const Text('Thử lại')),
                TextButton(
                  onPressed: () {
                    links.reset();
                    links.router.go('/');
                  },
                  child: const Text('Về trang chủ'),
                ),
              ],
            ),
          ),
        ),
      ),
      GoRoute(
        path: '/reports',
        builder: (_, state) {
          final link = state.extra;
          if (link == null) return const ReportScreen();
          final target = link is String ? ReportDestination.parse(link) : null;
          if (target == null) return const ReportProblem();
          return ReportScreen(target: target);
        },
      ),
      GoRoute(path: '/schedule', builder: (_, _) => const ScheduleScreen()),
      GoRoute(
        path: '/billing',
        builder: (_, state) => BillingScreen(patient: state.extra as Patient?),
      ),
      GoRoute(path: '/services', builder: (_, _) => const CatalogScreen()),
      GoRoute(path: '/personal', builder: (_, _) => const AccessScreen()),
      GoRoute(
        path: '/reviews',
        builder: (_, _) => const AccessScreen(review: true),
      ),
      GoRoute(path: '/patients', builder: (_, _) => const PatientDirectory()),
      GoRoute(path: '/denied', builder: (_, _) => const Denied()),
      for (final path in ['/members', '/members/:id', '/audit'])
        GoRoute(path: path, builder: (_, state) => admin(state)),
      GoRoute(path: "/login", builder: (_, _) => const HomeScreen()),
      GoRoute(path: '/', builder: (_, _) => const HomeScreen()),
    ],
  );
  links = ReportLinks(router, ref);
  String? pending;
  void openNotice() {
    Future.microtask(() {
      if (!ref.mounted || pending == null || ref.read(noticeScope) == null) {
        return;
      }
      final id = pending;
      pending = null;
      router.push('/notifications', extra: id);
    });
  }

  ref.listen(noticeScope, (_, _) => openNotice());
  pushChannel.setMethodCallHandler((call) async {
    if (!ref.mounted) return;
    if (call.method == 'tap' && validNoticeId(call.arguments)) {
      pending = call.arguments as String;
      openNotice();
    }
    if (call.method == 'refresh' && ref.read(sessionProvider).value != null) {
      await syncPush(ref.read(repositoryProvider));
    }
    if (call.method == 'received') ref.invalidate(inboxProvider);
  });
  ref.listen(sessionProvider, (before, next) {
    if (before?.value != null && next.value == null) {
      links.reset();
      pending = null;
    }
    if (next.value != null) syncPush(ref.read(repositoryProvider));
    if (next.value != null && links.pending != null) {
      Future.microtask(() {
        if (ref.mounted) links.open();
      });
    }
  });
  WidgetsBinding.instance.addPostFrameCallback((_) {
    if (ref.mounted) links.listen();
    pushChannel
        .invokeMethod<String>('initial')
        .then((id) {
          if (ref.mounted && validNoticeId(id)) {
            pending = id;
            openNotice();
          }
        })
        .catchError((Object _) {});
  });
  ref.onDispose(() {
    links.reset();
    pushChannel.setMethodCallHandler(null);
    reportChannel.setMethodCallHandler(null);
    router.dispose();
    refresh.dispose();
  });
  return router;
});

class ClinicApp extends ConsumerWidget {
  const ClinicApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return MaterialApp.router(
      title: 'Nha khoa Pi',
      debugShowCheckedModeBanner: false,
      routerConfig: ref.watch(_routerProvider),
      locale: const Locale('vi', 'VN'),
      supportedLocales: const [Locale('vi', 'VN')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      theme: PiBrand.theme(),
      builder: (context, child) => DecoratedBox(
        decoration: const BoxDecoration(
          color: Colors.white,
          image: DecorationImage(
            image: ExactAssetImage('lib/brand/pattern.png', scale: 3),
            fit: BoxFit.none,
            alignment: Alignment.topLeft,
            repeat: ImageRepeat.repeat,
          ),
        ),
        child: child,
      ),
    );
  }
}
