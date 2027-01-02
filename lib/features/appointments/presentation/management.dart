import 'package:pi_dental_clinic/brand/layout.dart';
import 'package:pi_dental_clinic/brand/select.dart';
import 'package:material_ui/material_ui.dart';

const reasons = {
  'PATIENT_REQUEST': 'Bệnh nhân yêu cầu',
  'DOCTOR_UNAVAILABLE': 'Bác sĩ bận',
  'CLINIC_UNAVAILABLE': 'Phòng khám không tiếp nhận',
  'SERVICE_UNAVAILABLE': 'Dịch vụ không khả dụng',
  'OTHER': 'Lý do khác',
};

Future<String?> confirmChange(
  BuildContext context,
  String title,
  String message,
  bool requiredReason,
) {
  String? reason;
  return showDialog<String>(
    context: context,
    builder: (context) => StatefulBuilder(
      builder: (context, update) => AlertDialog(
        title: Text(title),
        scrollable: true,
        content: PiColumn(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(message),
            if (requiredReason)
              piSelectField<String>(
                isExpanded: true,
                decoration: const InputDecoration(labelText: 'Lý do'),
                items: [
                  for (final r in reasons.entries)
                    DropdownMenuItem(value: r.key, child: Text(r.value)),
                ],
                onChanged: (v) => update(() => reason = v),
              ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Quay lại'),
          ),
          FilledButton(
            onPressed: requiredReason && reason == null
                ? null
                : () => Navigator.pop(context, reason ?? ''),
            child: const Text('Đồng ý'),
          ),
        ],
      ),
    ),
  );
}
