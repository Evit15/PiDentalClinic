import 'package:material_ui/material_ui.dart';

import 'theme.dart';
export 'theme.dart' show PiBrand;

/// A section boundary replaces the ordinary gap, including around optional UI.
class PiBreak extends SizedBox {
  const PiBreak({super.key}) : super(height: PiBrand.inset);
}

bool _record(Widget child) =>
    child is Card ||
    child is ListTile ||
    child is ExpansionTile ||
    child is SwitchListTile ||
    child is CheckboxListTile;

List<Widget> _spaced(List<Widget> children) {
  final result = <Widget>[];
  Widget? previous;
  var section = false;
  for (final child in children) {
    if (child is PiBreak) {
      section = true;
      continue;
    }
    if (previous != null) {
      final records = _record(previous) && _record(child);
      final boundary =
          section || !records && (previous is Card || child is Card);
      result.add(
        SizedBox(
          height: boundary
              ? PiBrand.inset
              : records
              ? PiBrand.listGap
              : PiBrand.gap,
        ),
      );
    }
    result.add(child);
    previous = child;
    section = false;
  }
  return result;
}

class PiColumn extends Column {
  PiColumn({
    super.key,
    super.crossAxisAlignment,
    super.mainAxisSize,
    super.mainAxisAlignment,
    required List<Widget> children,
  }) : super(children: _spaced(children));
}

class PiList extends ListView {
  PiList({
    super.key,
    super.physics,
    super.padding = const EdgeInsets.all(PiBrand.inset),
    required List<Widget> children,
  }) : super(children: _spaced(children));
}

Card piCard({Key? key, Color? color, required Widget child}) => Card(
  key: key,
  color: color,
  child: Padding(
    padding: const EdgeInsets.all(PiBrand.inset),
    child: ListTileTheme.merge(contentPadding: EdgeInsets.zero, child: child),
  ),
);

Widget piDropdown<T>({
  required T? value,
  required List<DropdownMenuItem<T>> items,
  required ValueChanged<T?>? onChanged,
}) => Material(
  color: Colors.white,
  borderRadius: PiBrand.radius,
  child: DropdownButton<T>(
    isExpanded: true,
    value: items.any((item) => item.value == value) ? value : null,
    items: items,
    hint: const Text('Chưa chọn', style: TextStyle(color: PiBrand.muted)),
    style: const TextStyle(color: PiBrand.navy, fontSize: 16),
    dropdownColor: Colors.white,
    focusColor: PiBrand.sky,
    onChanged: onChanged,
  ),
);

ExpansionTile piExpansion({
  required Widget title,
  Widget? subtitle,
  required List<Widget> children,
}) => ExpansionTile(
  tilePadding: EdgeInsets.zero,
  title: title,
  subtitle: subtitle,
  childrenPadding: const EdgeInsets.only(top: PiBrand.gap),
  children: _spaced(children),
);

/// Keep all form gutters inside the scroll viewport and clear of fixed actions.
class PiScrollView extends SingleChildScrollView {
  const PiScrollView({super.key, super.physics, required super.child})
    : super(padding: const EdgeInsets.all(PiBrand.inset));
}

class PiActionBar extends StatelessWidget {
  const PiActionBar({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) => Material(
    color: Colors.white,
    child: SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: PiBrand.inset,
          vertical: PiBrand.gap,
        ),
        child: child,
      ),
    ),
  );
}
