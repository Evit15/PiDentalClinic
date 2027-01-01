import 'package:flutter/foundation.dart';

import 'package:flutter/services.dart' show appFlavor;

const productEnvironment = appFlavor == 'prod' ? 'production' : 'development';

class Environment {
  const Environment({
    this.baseUrl = const String.fromEnvironment('API_BASE_URL'),
  });

  final String baseUrl;

  Uri? get origin =>
      parseOrigin(baseUrl, allowEmulator: kDebugMode && appFlavor != 'prod');

  static Uri? parseOrigin(String value, {required bool allowEmulator}) {
    final uri = Uri.tryParse(value);
    if (uri == null ||
        uri.host.isEmpty ||
        uri.userInfo.isNotEmpty ||
        uri.hasQuery ||
        uri.hasFragment ||
        uri.port < 1 ||
        uri.port > 65535 ||
        (uri.path.isNotEmpty && uri.path != '/')) {
      return null;
    }
    if (uri.scheme == 'https') return uri;
    if (allowEmulator && uri.scheme == 'http' && uri.host == '10.0.2.2') {
      return uri;
    }
    return null;
  }
}
