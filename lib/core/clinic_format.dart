import 'package:intl/intl.dart';
import 'package:timezone/timezone.dart' as tz;

final _dong = NumberFormat.currency(
  locale: 'vi_VN',
  symbol: '₫',
  decimalDigits: 0,
);

String formatVnd(int amount) => _dong.format(amount);

String formatClinicDate(DateTime instant) {
  final date = tz.TZDateTime.from(instant, tz.getLocation('Asia/Ho_Chi_Minh'));
  String twoDigits(int value) => value.toString().padLeft(2, '0');
  return '${twoDigits(date.day)}/${twoDigits(date.month)}/${date.year}';
}
