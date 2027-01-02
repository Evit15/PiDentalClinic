import 'package:material_ui/material_ui.dart';

import 'theme.dart';

/// Retain Material form state, validation, keyboard handling and menu semantics.
/// A missing option during loading must not silently select the first choice.
DropdownButtonFormField<T> piSelectField<T>({
  Key? key,
  T? initialValue,
  required List<DropdownMenuItem<T>> items,
  required ValueChanged<T?>? onChanged,
  InputDecoration decoration = const InputDecoration(),
  bool isExpanded = true,
  FormFieldValidator<T>? validator,
}) {
  final ready = items.any((item) => item.value == initialValue);
  return DropdownButtonFormField<T>(
    key: key,
    initialValue: ready ? initialValue : null,
    items: items,
    onChanged: onChanged,
    validator: validator,
    decoration: decoration.copyWith(
      floatingLabelBehavior: FloatingLabelBehavior.always,
    ),
    isExpanded: isExpanded,
    hint: Text(
      items.isEmpty ? 'Chưa có lựa chọn' : 'Chưa chọn',
      style: const TextStyle(color: PiBrand.muted),
      overflow: TextOverflow.ellipsis,
    ),
    dropdownColor: Colors.white,
    focusColor: PiBrand.sky,
    iconEnabledColor: PiBrand.blue,
    iconDisabledColor: PiBrand.muted,
    style: const TextStyle(color: PiBrand.navy, fontSize: 16, height: 1.25),
  );
}
