import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:timezone/data/latest.dart' as tz;

import 'app/clinic_app.dart';

void main() {
  tz.initializeTimeZones();
  runApp(const ProviderScope(child: ClinicApp()));
}
