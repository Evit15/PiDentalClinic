import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import '../auth_repository.dart';

class ProfileApi {
  ProfileApi(this.client, this.origin);
  final http.Client client;
  final Uri? origin;

  Future<Profile> me(Future<String?> Function(bool refresh) token) async {
    final url = origin?.resolve('/api/v1/auth/me');
    if (url == null) throw AuthFailure.server;
    for (final refresh in [false, true]) {
      final value = await token(refresh);
      if (value == null || value.isEmpty) throw AuthFailure.session;
      final request = http.Request('GET', url)
        ..followRedirects = false
        ..headers['Authorization'] = 'Bearer $value';
      try {
        final response = await client
            .send(request)
            .then(http.Response.fromStream)
            .timeout(const Duration(seconds: 12));
        if (response.statusCode == 401) continue;
        if (response.statusCode == 403) throw AuthFailure.forbidden;
        if (response.statusCode != 200) throw AuthFailure.server;
        final body = jsonDecode(utf8.decode(response.bodyBytes));
        if (body case {'email': String email, 'displayName': String? name}) {
          return (email: email, displayName: name);
        }
        throw AuthFailure.server;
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
