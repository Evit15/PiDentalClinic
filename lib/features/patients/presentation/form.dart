import 'package:material_ui/material_ui.dart';

import '../../roles/roles.dart';
import '../../auth/auth_repository.dart';
import '../domain/patient.dart';

String patientError(Object? e) => switch (e) {
  AuthFailure.conflict => 'Dữ liệu đã thay đổi. Vui lòng tải lại hồ sơ.',
  AuthFailure.forbidden => 'Bạn không còn quyền truy cập.',
  AuthFailure.invalid => 'Dữ liệu không hợp lệ. Vui lòng kiểm tra các trường.',
  AuthFailure.missing => 'Không tìm thấy hồ sơ đang hoạt động.',
  _ => 'Không thể xử lý yêu cầu. Vui lòng thử lại.',
};
Future<bool> confirm(
  BuildContext context,
  String title,
  String message, {
  String yes = 'Xác nhận',
}) async =>
    await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text(title),
        content: SingleChildScrollView(child: Text(message)),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialog, false),
            child: const Text('Hủy'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialog, true),
            child: Text(yes),
          ),
        ],
      ),
    ) ??
    false;

class PatientForm extends StatefulWidget {
  const PatientForm({
    super.key,
    required this.repository,
    required this.current,
    required this.cancel,
    required this.saved,
    required this.denied,
  });
  final PatientRepository repository;
  final Patient? current;
  final VoidCallback cancel, denied;
  final ValueChanged<Patient> saved;
  @override
  State<PatientForm> createState() => _PatientFormState();
}

class _PatientFormState extends State<PatientForm> {
  final form = GlobalKey<FormState>();
  late final fields = {
    for (final key in labels.keys)
      key: TextEditingController(text: widget.current?.fields[key]),
  };
  late String? gender = widget.current?.fields['gender'];
  bool busy = false, reviewing = false, dirty = false;
  String? error;
  @override
  void dispose() {
    for (final c in fields.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> close() async {
    if (busy) return;
    if (!dirty ||
        await confirm(
          context,
          'Bỏ thay đổi?',
          'Các thay đổi chưa lưu sẽ bị mất.',
          yes: 'Bỏ thay đổi',
        )) {
      if (mounted) widget.cancel();
    }
  }

  Future<void> date() async {
    final controller = fields['dateOfBirth']!;
    final picked = await showDatePicker(
      context: context,
      initialDate: DateTime.tryParse(controller.text) ?? todayInClinic(),
      firstDate: DateTime(1),
      lastDate: todayInClinic(),
    );
    if (mounted && picked != null) {
      setState(() {
        controller.text = isoDay(picked);
        dirty = true;
      });
    }
  }

  Future<void> save() async {
    if (busy || !form.currentState!.validate()) return;
    setState(() {
      busy = true;
      error = null;
    });
    final Json payload = {
      for (final entry in fields.entries)
        entry.key: entry.key == 'gender'
            ? gender
            : entry.value.text.trim().isEmpty
            ? null
            : entry.value.text,
    };
    try {
      bool confirmed = false;
      if (widget.current == null) {
        final matches = await widget.repository.duplicates(payload);
        if (!mounted) return;
        if (matches.isNotEmpty) {
          final text = matches
              .map(
                (m) =>
                    "${m['patientCode']} · ${m['fullName']}${m['dateOfBirth'] == null ? '' : ' · ${displayDate(m['dateOfBirth'])}'}",
              )
              .join('\n');
          setState(() => reviewing = true);
          confirmed = await confirm(
            context,
            'Có thể trùng hồ sơ',
            'Hãy kiểm tra các hồ sơ sau trước khi tạo mới.\n\n$text',
            yes: 'Vẫn tạo mới',
          );
          if (mounted) {
            setState(() => reviewing = false);
          }
          if (!confirmed || !mounted) return;
        }
      }
      final p = await widget.repository.save(
        payload,
        current: widget.current,
        confirmed: confirmed,
      );
      if (mounted) widget.saved(p);
    } catch (e) {
      if (!mounted) return;
      if (e == AuthFailure.forbidden || e == AuthFailure.session) {
        widget.denied();
        return;
      }
      error = e == AuthFailure.conflict && widget.current == null
          ? 'Có hồ sơ tương tự vừa được tạo. Nhấn Lưu để kiểm tra lại.'
          : patientError(e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Widget input(String key) {
    final name = labels[key]!;
    if (key == 'gender') {
      return DropdownButtonFormField<String>(
        initialValue: gender ?? '',
        decoration: InputDecoration(labelText: name),
        items: [
          for (final g in {'': 'Chưa chọn', ...genders}.entries)
            DropdownMenuItem(value: g.key, child: Text(g.value)),
        ],
        onChanged: (v) {
          gender = v == '' ? null : v;
          dirty = true;
        },
      );
    }
    final birth = key == 'dateOfBirth';
    final phone = key == 'phoneNumber' || key == 'emergencyContactPhone';
    return TextFormField(
      key: ValueKey(key),
      controller: fields[key],
      readOnly: birth,
      onTap: birth ? date : null,
      enableSuggestions: false,
      autocorrect: false,
      keyboardType: phone
          ? TextInputType.phone
          : key == 'email'
          ? TextInputType.emailAddress
          : TextInputType.text,
      maxLines: key == 'administrativeNotes' ? 3 : 1,
      decoration: InputDecoration(
        labelText: key == 'fullName' ? '$name *' : name,
        hintText: birth ? 'YYYY-MM-DD' : null,
        suffixIcon: birth
            ? IconButton(
                icon: const Icon(Icons.clear),
                onPressed: () {
                  fields[key]!.clear();
                  dirty = true;
                },
              )
            : null,
      ),
      onChanged: (_) => dirty = true,
      validator: (raw) {
        final v = raw ?? '';
        if (key == 'fullName' && v.trim().isEmpty) {
          return 'Vui lòng nhập họ và tên.';
        }
        if (birth) return validateBirth(v);
        if (v.isEmpty) return null;
        if (phone &&
            (!RegExp(r'^\+?[0-9][0-9 .()-]*$').hasMatch(v) ||
                !RegExp(r'^\d{7,15}$')
                    .hasMatch(v.replaceAll(RegExp(r'\D'), '')))) {
          return 'Số điện thoại không hợp lệ.';
        }
        if (key == 'email' &&
            !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(v)) {
          return 'Email không hợp lệ.';
        }
        final limit = phone
            ? 30
            : switch (key) {
                'email' => 254,
                'address' => 300,
                'administrativeNotes' => 1000,
                _ => 150,
              };
        return v.length > limit ? 'Tối đa $limit ký tự.' : null;
      },
    );
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: false,
    onPopInvokedWithResult: (popped, _) {
      if (!popped) close();
    },
    child: Scaffold(
      appBar: AppBar(
        leading: BackButton(onPressed: close),
        title: Text(
          widget.current == null ? 'Thêm bệnh nhân' : 'Chỉnh sửa bệnh nhân',
        ),
      ),
      body: SafeArea(
        child: AbsorbPointer(
          absorbing: busy,
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: Form(
              key: form,
              child: Column(
                children: [
                  for (final key in labels.keys)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: input(key),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (error != null)
                Text(
                  error!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
              if (busy && !reviewing) const LinearProgressIndicator(),
              Row(
                children: [
                  TextButton(
                    onPressed: busy ? null : close,
                    child: const Text('Hủy'),
                  ),
                  const Spacer(),
                  FilledButton(
                    onPressed: busy ? null : save,
                    child: const Text('Lưu'),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    ),
  );
}
