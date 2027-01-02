import 'package:pi_dental_clinic/brand/layout.dart';
import 'package:material_ui/material_ui.dart';

import '../domain/schedule.dart';

class Intervals extends StatelessWidget {
  const Intervals({
    super.key,
    required this.rows,
    required this.onChange,
    this.copy,
    this.limit = 16,
  });
  final List<Shift> rows;
  final ValueChanged<List<Shift>> onChange;
  final VoidCallback? copy;
  final int limit;
  Future<void> pick(BuildContext context, int index, bool start) async {
    final row = rows[index];
    final value = (start ? row.start : row.end) % 1440;
    final time = await showTimePicker(
      context: context,
      initialTime: TimeOfDay(hour: value ~/ 60, minute: value % 60),
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(alwaysUse24HourFormat: true),
        child: child!,
      ),
    );
    if (time == null || !context.mounted) return;
    final minutes = time.hour * 60 + time.minute;
    final updated = [...rows];
    updated[index] = start
        ? Shift(minutes, row.end)
        : Shift(row.start, minutes == 0 ? 1440 : minutes);
    onChange(updated);
  }

  @override
  Widget build(BuildContext context) => PiColumn(
    children: [
      for (var i = 0; i < rows.length; i++)
        Wrap(
          spacing: PiBrand.gap,
          runSpacing: PiBrand.gap,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            TextButton(
              onPressed: () => pick(context, i, true),
              child: Text(clock(rows[i].start)),
            ),
            const Text('–'),
            TextButton(
              onPressed: () => pick(context, i, false),
              child: Text(clock(rows[i].end)),
            ),
            IconButton(
              tooltip: 'Xóa khoảng giờ',
              onPressed: () => onChange([...rows]..removeAt(i)),
              icon: const Icon(Icons.remove_circle_outline),
            ),
          ],
        ),
      if (!valid(rows))
        Text(
          'Giờ không hợp lệ hoặc bị trùng.',
          style: TextStyle(color: Theme.of(context).colorScheme.error),
        ),
      Wrap(
        spacing: PiBrand.gap,
        runSpacing: PiBrand.gap,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          if (rows.isEmpty) const Text('Không làm việc'),
          IconButton(
            tooltip: 'Thêm khoảng giờ',
            onPressed: rows.length >= limit
                ? null
                : () {
                    final last = rows.isEmpty ? 0 : rows.last.end;
                    final start = last == 0
                        ? 480
                        : last == 720
                        ? 780
                        : last < 1440
                        ? last
                        : 480;
                    onChange([
                      ...rows,
                      Shift(
                        start,
                        last == 0
                            ? 720
                            : last == 720
                            ? 1080
                            : (start + 60).clamp(1, 1440),
                      ),
                    ]);
                  },
            icon: const Icon(Icons.add_circle_outline),
          ),
          if (copy != null)
            IconButton(
              tooltip: 'Sao chép',
              onPressed: copy,
              icon: const Icon(Icons.copy),
            ),
          if (copy != null && rows.isNotEmpty)
            TextButton(
              onPressed: () => onChange([]),
              child: const Text('Đặt ngày nghỉ'),
            ),
        ],
      ),
    ],
  );
}

Future<Set<int>?> copyDays(BuildContext context, int source) {
  final days = <int>{};
  return showDialog<Set<int>>(
    context: context,
    builder: (context) => StatefulBuilder(
      builder: (context, update) => AlertDialog(
        title: const Text('Sao chép sang'),
        content: SingleChildScrollView(
          child: PiColumn(
            mainAxisSize: MainAxisSize.min,
            children: [
              for (var i = 0; i < 7; i++)
                if (i != source)
                  CheckboxListTile(
                    value: days.contains(i),
                    title: Text(weekdays[i]),
                    onChanged: (value) => update(() {
                      if (value == true) {
                        days.add(i);
                      } else {
                        days.remove(i);
                      }
                    }),
                  ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Hủy'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, days),
            child: const Text('Áp dụng'),
          ),
        ],
      ),
    ),
  );
}
