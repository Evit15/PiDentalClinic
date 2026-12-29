import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;

import '../../../core/providers.dart';

enum Connectivity { unconfigured, offline, unavailable, ready }

final connectivityProvider = FutureProvider.autoDispose<Connectivity>((
  ref,
) async {
  final origin = ref.watch(environmentProvider).origin;
  if (origin == null) return Connectivity.unconfigured;
  final client = http.Client();
  ref.onDispose(client.close);
  try {
    return await checkBackend(client, origin);
  } finally {
    client.close();
  }
});

Future<Connectivity> checkBackend(http.Client client, Uri origin) async {
  Future<bool> matches(String path, String status) async {
    final request = http.Request('GET', origin.resolve(path))
      ..followRedirects = false;
    final response = await http.Response.fromStream(await client.send(request));
    if (response.statusCode != 200) return false;
    final body = jsonDecode(response.body);
    return body is Map && body['status'] == status;
  }

  var failure = Connectivity.offline;
  try {
    if (!await matches(
      '/api/v1/health',
      'ok',
    ).timeout(const Duration(seconds: 4))) {
      return failure;
    }
    failure = Connectivity.unavailable;
    if (await matches(
      '/api/v1/health/ready',
      'ready',
    ).timeout(const Duration(seconds: 12))) {
      return Connectivity.ready;
    }
  } on Exception {
    // Network errors and malformed responses must not expose endpoint details.
  }
  return failure;
}
