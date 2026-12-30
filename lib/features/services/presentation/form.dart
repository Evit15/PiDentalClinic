import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../../../core/clinic_format.dart';
import '../../auth/auth_repository.dart';
import '../../patients/presentation/form.dart' show confirm;
import '../domain/catalog.dart';
import '../data/service_repository.dart';

class CatalogForm extends StatefulWidget {
  const CatalogForm({
    super.key,
    required this.groups,
    required this.row,
    required this.choices,
    required this.repo,
    required this.close,
    required this.denied,
    required this.saved,
  });
  final bool groups;
  final CatalogItem? row;
  final List<ServiceCategory> choices;
  final ServiceRepository repo;
  final VoidCallback close, denied;
  final ValueChanged<CatalogItem> saved;
  @override
  State<CatalogForm> createState() => _FormState();
}

class _FormState extends State<CatalogForm> {
  final form = GlobalKey<FormState>();
  final submission = const Uuid().v4();
  late final row = widget.row;
  late final service = row is Service ? row as Service : null;
  late String? category = service?.categoryId;
  late String name = row?.name ?? '',
      price = service?.price.toString() ?? '',
      duration = service?.minutes?.toString() ?? '',
      description = row?.description ?? '',
      order = row is ServiceCategory
          ? (row as ServiceCategory).sortOrder.toString()
          : '0';
  bool busy = false, dirty = false, saving = false;
  String? error;
  Future<void> close() async {
    if (busy) return;
    if (!dirty ||
        await confirm(
          context,
          'Bỏ thay đổi?',
          'Thông tin chưa lưu sẽ bị mất.',
        )) {
      if (mounted) widget.close();
    }
  }

  Future<void> save() async {
    if (busy || !form.currentState!.validate()) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      if (service != null && price != service!.price.toString()) {
        final ok = await confirm(
          context,
          'Xác nhận đổi giá',
          'Giá hiện tại: ${formatVnd(service!.price)}\nGiá mới: ${formatVnd(int.parse(price))}\nLịch sử giá được giữ nguyên.',
        );
        if (!mounted || !ok) return;
      }
      setState(() => saving = true);
      final result = await widget.repo.save(widget.groups, row?.id, {
        'name': name.trim(),
        'description': description.trim().isEmpty ? null : description.trim(),
        if (row != null) 'version': row!.version,
        if (widget.groups)
          'sortOrder': int.parse(order)
        else ...{
          'currentPrice': price,
          'categoryId': category,
          'estimatedDurationMinutes': int.tryParse(duration),
          if (row == null) 'submissionId': submission,
        },
      });
      if (mounted) widget.saved(result);
    } catch (e) {
      if (!mounted) return;
      if (e == AuthFailure.session || e == AuthFailure.forbidden) {
        widget.denied();
        return;
      }
      error = switch (e) {
        AuthFailure.conflict =>
          widget.groups
              ? 'Tên nhóm đã tồn tại hoặc dữ liệu đã thay đổi. Hãy tải lại.'
              : 'Dữ liệu đã thay đổi hoặc đã được lưu. Hãy tải lại trước khi sửa.',
        AuthFailure.invalid => 'Kiểm tra thông tin và nhóm đang hoạt động.',
        _ => 'Không thể lưu. Vui lòng thử lại.',
      };
    } finally {
      if (mounted) {
        setState(() {
          busy = false;
          saving = false;
        });
      }
    }
  }

  Widget field(
    String label,
    String value,
    ValueChanged<String> change, {
    bool numeric = false,
    int max = 150,
    String? Function(String)? validate,
    int lines = 1,
  }) => Padding(
    padding: const EdgeInsets.only(bottom: 16),
    child: TextFormField(
      initialValue: value,
      enabled: !busy,
      maxLines: lines,
      keyboardType: numeric ? TextInputType.number : TextInputType.text,
      decoration: InputDecoration(
        labelText: label,
        border: const OutlineInputBorder(),
      ),
      validator: (v) => (v ?? '').runes.length > max
          ? 'Tối đa $max ký tự'
          : validate?.call(v ?? ''),
      onChanged: (v) {
        change(v);
        dirty = true;
      },
    ),
  );
  @override
  Widget build(BuildContext context) {
    final title = widget.groups
        ? (row == null ? 'Thêm nhóm dịch vụ' : 'Chỉnh sửa nhóm dịch vụ')
        : (row == null ? 'Thêm dịch vụ' : 'Chỉnh sửa dịch vụ');
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) close();
      },
      child: Scaffold(
        appBar: AppBar(
          leading: BackButton(onPressed: close),
          title: Text(title),
        ),
        body: SafeArea(
          child: Form(
            key: form,
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  field(
                    widget.groups ? 'Tên nhóm *' : 'Tên dịch vụ *',
                    name,
                    (v) => name = v,
                    validate: (v) =>
                        v.trim().isEmpty ? 'Vui lòng nhập tên' : null,
                  ),
                  if (widget.groups)
                    field(
                      'Thứ tự',
                      order,
                      (v) => order = v,
                      numeric: true,
                      validate: (v) => RegExp(r'^\d{1,6}$').hasMatch(v)
                          ? null
                          : 'Nhập số từ 0 đến 999999',
                    )
                  else ...[
                    DropdownButtonFormField<String>(
                      initialValue: widget.choices.any((r) => r.id == category)
                          ? category
                          : null,
                      isExpanded: true,
                      decoration: const InputDecoration(
                        labelText: 'Nhóm dịch vụ *',
                        border: OutlineInputBorder(),
                      ),
                      items: [
                        for (final r in widget.choices)
                          DropdownMenuItem(
                            value: r.id,
                            child: Text(
                              r.name,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                      ],
                      onChanged: busy
                          ? null
                          : (v) {
                              dirty = true;
                              category = v;
                            },
                      validator: (v) => v == null ? 'Chọn nhóm dịch vụ' : null,
                    ),
                    const SizedBox(height: 16),
                    field(
                      'Giá niêm yết (VND) *',
                      price,
                      (v) => price = v,
                      numeric: true,
                      validate: (v) => parsePrice(v) == null
                          ? 'Nhập số nguyên từ 0 đến 999999999999'
                          : null,
                    ),
                    field(
                      'Thời gian dự kiến (phút)',
                      duration,
                      (v) => duration = v,
                      numeric: true,
                      validate: (v) =>
                          v.isEmpty ||
                              RegExp(r'^[1-9]\d{0,3}$').hasMatch(v) &&
                                  int.parse(v) <= 1440
                          ? null
                          : 'Nhập từ 1 đến 1440 phút',
                    ),
                  ],
                  field(
                    'Mô tả',
                    description,
                    (v) => description = v,
                    max: 1000,
                    lines: 3,
                  ),
                  if (error != null)
                    Text(
                      error!,
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.error,
                      ),
                    ),
                  if (saving) const LinearProgressIndicator(),
                  FilledButton(
                    onPressed: busy ? null : save,
                    child: const Text('Lưu'),
                  ),
                  TextButton(
                    onPressed: busy ? null : close,
                    child: const Text('Hủy'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
