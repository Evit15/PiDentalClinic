import 'dart:io' show Platform;

import 'package:flutter/services.dart';

import '../auth/auth_repository.dart';

const pushChannel = MethodChannel('pidental/notifications');
final _id = RegExp(
  r'^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$',
);
bool validNoticeId(Object? id) =>
    id is String && id.length == 36 && _id.hasMatch(id);

Future<bool> syncPush(
  AuthRepository api, {
  bool ask = false,
  bool logout = false,
}) async {
  if (!Platform.isAndroid) return false;
  try {
    final data = await pushChannel.invokeMapMethod<String, String>(
      logout
          ? 'logout'
          : ask
          ? 'enable'
          : 'sync',
    );
    if (data == null) return false;
    final register = data.containsKey('token') && !logout;
    await api.request(
      register ? 'PUT' : 'POST',
      register ? 'notifications/devices' : 'notifications/devices/remove',
      data,
    );
    if (register) {
      await pushChannel.invokeMethod<void>('registered', data['installation']);
    }
    return register;
  } catch (_) {
    return false;
  }
}
