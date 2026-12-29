import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'environment.dart';

final environmentProvider = Provider((ref) => const Environment());

// Keep startup offline. Only a future data consumer needs a client.
final supabaseClientProvider = Provider<SupabaseClient?>((ref) {
  final config = ref.watch(environmentProvider);
  if (!config.isConfigured) return null;
  final client = SupabaseClient(config.url, config.publishableKey);
  ref.onDispose(client.dispose);
  return client;
});
