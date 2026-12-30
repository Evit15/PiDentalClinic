import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import '../auth_repository.dart';

class ProfileApi {
  ProfileApi(this.client, this.origin);
  final http.Client client;
  final Uri? origin;

  Future<Profile> me(Future<String?> Function(bool refresh) token) async {
    final body = await request(token, 'GET', 'auth/me');
    if (body case {'email': String email, 'displayName': String? name}) {
      return (email: email, displayName: name);
    }
    throw AuthFailure.server;
  }

  Future<Object?> request(
    Future<String?> Function(bool) token,
    String method,
    String path, [
    Map<String, Object?>? data,
  ]) async {
    final url = origin?.resolve('/api/v1/$path');
    if (url == null) throw AuthFailure.server;
    for (final refresh in [false, true]) {
      final value = await token(refresh);
      if (value == null || value.isEmpty) throw AuthFailure.session;
      final request = http.Request(method, url)
        ..followRedirects = false
        ..headers['Authorization'] = 'Bearer $value';
      if (data != null) {
        request.headers['Content-Type'] = 'application/json';
        request.body = jsonEncode(data);
      }
      try {
        final response = await client
            .send(request)
            .then(http.Response.fromStream)
            .timeout(const Duration(seconds: 12));
        if (response.statusCode == 429) throw AuthFailure.rateLimited;
        if (response.statusCode == 400) throw AuthFailure.invalid;
        if (response.statusCode == 401) continue;
        if (response.statusCode == 403) throw AuthFailure.forbidden;
        if (response.statusCode == 409) throw AuthFailure.conflict;
        if (response.statusCode == 404) throw AuthFailure.missing;
        if (response.statusCode != 200 && response.statusCode != 201) {
          throw AuthFailure.server;
        }
        return jsonDecode(utf8.decode(response.bodyBytes));
      } on http.ClientException {
        throw AuthFailure.network;
      } on TimeoutException {
        throw AuthFailure.network;
      } on FormatException {
        throw AuthFailure.server;
      }
    }
    throw AuthFailure.session;
  }
}
