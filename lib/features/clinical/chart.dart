import 'package:pi_dental_clinic/brand/layout.dart';
import 'package:material_ui/material_ui.dart';

import '../roles/roles.dart';
import 'record.dart';

class ToothChart extends StatelessWidget {
  const ToothChart(this.mode, this.rows, this.select, {super.key});
  final String mode;
  final List<Json> rows;
  final ValueChanged<int>? select;
  @override
  Widget build(BuildContext context) => piCard(
    child: PiColumn(
      children: [
        const Text('Phải bệnh nhân   │   Trái bệnh nhân'),
        const Text('• Có ghi nhận   – Chưa đánh giá'),
        for (final arch in arches(mode)) ...[
          Text(
            '${arch.length == 16 ? "Răng vĩnh viễn" : "Răng sữa"} · ${arch.first % 100 ~/ 10 % 4 == 1 ? "Hàm trên" : "Hàm dưới"}',
          ),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              spacing: PiBrand.gap,
              children: [
                for (final tooth in arch) ...[
                  if (tooth == arch[arch.length ~/ 2]) const Text('│'),
                  Semantics(
                    label: 'Răng $tooth',
                    child: SizedBox(
                      width: 52,
                      height: 58,
                      child: TextButton(
                        style: TextButton.styleFrom(
                          padding: EdgeInsets.zero,
                          backgroundColor: Theme.of(context)
                              .colorScheme
                              .surface,
                          side: BorderSide(
                            color: Theme.of(context).colorScheme.outline,
                          ),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                        ),
                        onPressed: select == null ? null : () => select!(tooth),
                        child: Text(
                          '$tooth\n${rows.any((r) => r['tooth'] == tooth && r['kind'] != 'NOT_ASSESSED') ? "•" : "–"}',
                          textAlign: TextAlign.center,
                        ),
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ],
    ),
  );
}
