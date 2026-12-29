import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../features/auth/session.dart';
import '../features/home/presentation/home_screen.dart';

final _routerProvider = Provider((ref) {
  final authenticated = ValueNotifier(false);
  ref.listen(
    sessionProvider,
    (_, next) => authenticated.value = next.value != null,
    fireImmediately: true,
  );
  final router = GoRouter(
    refreshListenable: authenticated,
    redirect: (_, state) {
      final target = authenticated.value ? '/' : '/login';
      return state.matchedLocation == target ? null : target;
    },
    routes: [
      GoRoute(path: "/login", builder: (_, _) => const HomeScreen()),
      GoRoute(path: '/', builder: (_, _) => const HomeScreen()),
    ],
  );
  ref.onDispose(() {
    router.dispose();
    authenticated.dispose();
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
      theme: ThemeData(
        useMaterial3: true,
        colorSchemeSeed: const Color(0xFF006A65),
        scaffoldBackgroundColor: const Color(0xFFF5F9F8),
      ),
    );
  }
}
