import 'package:pi_dental_clinic/brand/layout.dart';
import 'package:pi_dental_clinic/brand/select.dart';
import 'package:material_ui/material_ui.dart';

import '../roles/roles.dart';
import 'access.dart';

class LinkForm extends StatefulWidget {
  const LinkForm(this.submit, {super.key});
  final Future<bool> Function(Json) submit;
  @override
  State<LinkForm> createState() => _LinkFormState();
}

class _LinkFormState extends State<LinkForm> {
  final form = GlobalKey<FormState>();
  final fields = <String, String>{};
  bool consent = false, sending = false;
  Relationship relationship = Relationship.self;
  String? note;
  String? validate(String key, String value) {
    if (key == 'cccd') {
      return value.isEmpty || RegExp(r'^\d{12}$').hasMatch(value)
          ? null
          : 'Nhập 12 chữ số';
    }
    if (value.isEmpty) return 'Vui lòng nhập thông tin';
    if (key == 'phone' &&
        !RegExp(r'^(0|\+84)[1-9]\d{8,9}$')
            .hasMatch(value.replaceAll(' ', ''))) {
      return 'Số điện thoại không hợp lệ';
    }
    if (key == 'birthDate') {
      final date = DateTime.tryParse(value);
      if (date == null ||
          date.isAfter(DateTime.now()) ||
          date.toIso8601String().split('T').first != value) {
        return 'Ngày sinh không hợp lệ';
      }
    }
    return null;
  }

  Future<void> send() async {
    if (sending || !consent || !form.currentState!.validate()) return;
    form.currentState!.save();
    setState(() => sending = true);
    final data = <String, dynamic>{
      ...fields,
      'relationship': relationship.code,
      'acknowledged': true,
      if (note != null) 'note': note,
    };
    if (data['cccd'] == '') data.remove('cccd');
    fields.clear();
    await widget.submit(data);
    if (mounted) setState(() => sending = false);
  }

  @override
  Widget build(BuildContext context) => Form(
    key: form,
    child: PiColumn(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(linkTitle, style: Theme.of(context).textTheme.titleLarge),
        const Text(
          'Dùng mã do phòng khám cung cấp. Trẻ em có thể dùng số điện thoại của người đại diện. Mang giấy tờ gốc đến phòng khám để xác minh.',
        ),
        for (final e in const {
          'clinicCode': 'Mã phòng khám',
          'fullName': 'Họ và tên bệnh nhân',
          'birthDate': 'Ngày sinh (YYYY-MM-DD)',
          'phone': 'Điện thoại liên hệ',
          'cccd': 'CCCD bệnh nhân (nếu có)',
        }.entries)
          TextFormField(
            key: ValueKey(e.key),
            decoration: InputDecoration(labelText: e.value),
            obscureText: e.key == 'cccd',
            enableSuggestions: false,
            autocorrect: false,
            validator: (v) => validate(e.key, v!.trim()),
            onSaved: (v) => fields[e.key] = v!.trim(),
          ),
        piSelectField<Relationship>(
          initialValue: relationship,
          decoration: const InputDecoration(labelText: 'Quan hệ với bệnh nhân'),
          items: [
            for (final r in Relationship.values)
              DropdownMenuItem(value: r, child: Text(r.label)),
          ],
          onChanged: (r) => relationship = r!,
        ),
        piSelectField<String>(
          decoration: const InputDecoration(labelText: 'Ghi chú (nếu có)'),
          items: const [
            DropdownMenuItem(
              value: 'SHARED_PHONE',
              child: Text('Dùng chung điện thoại'),
            ),
            DropdownMenuItem(
              value: 'NO_CHILD_ID',
              child: Text('Trẻ chưa có CCCD'),
            ),
          ],
          onChanged: (v) => note = v,
        ),
        CheckboxListTile(
          value: consent,
          onChanged: (v) => setState(() => consent = v!),
          title: const Text(
            'Tôi có quyền gửi yêu cầu và đồng ý cho phòng khám dùng thông tin này để xác minh quyền truy cập.',
          ),
        ),
        FilledButton(
          onPressed: consent && !sending ? send : null,
          child: const Text('Gửi yêu cầu'),
        ),
      ],
    ),
  );
}
