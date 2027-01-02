// Copied only to the disposable Android integration workspace.
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

final _boundary = GlobalKey();
final _seen = <String>{};
bool _active = false;
int _last = 0;
const _panels = {
  'PatientForm',
  'CatalogForm',
  'PlanEditor',
  '_Item',
  'History',
  'Plans',
  'DailyDashboard',
  'ProcedureEditor',
  'LinkForm',
  'Review',
  '_Preview',
  'ToothChart',
  'FinancePanel',
  'SimpleDialog',
  'DatePickerDialog',
  'TimePickerDialog',
  'DateRangePickerDialog',
};

Widget auditRoot(
  Widget child,
  String Function() route,
  String Function() role,
) {
  if (_boundary.currentContext == null && !_active) {
    _active = true;
    void inspect(Duration now) {
      WidgetsBinding.instance.addPostFrameCallback(inspect);
      if (_boundary.currentContext == null ||
          (now.inMilliseconds - _last < 180 &&
              WidgetsBinding.instance.transientCallbackCount > 0)) {
        return;
      }

      try {
        final path = route().replaceFirst(
          RegExp(r'^/members/[^/]+$'),
          '/members/:id',
        );
        if (!RegExp(r'^/[a-z-]*(/:id)?$').hasMatch(path)) return;
        final surface =
            _boundary.currentContext!.findRenderObject()
                as RenderRepaintBoundary;
        if (surface.debugNeedsPaint) return;
        final viewport = Offset.zero & surface.size;
        final panels = <String>{};
        final states = <String>{};
        final issues = <String>{};
        final boxes = <Rect>[];
        var controls = 0;
        var fields = 0;
        var scroll = false;
        var hidden = false;
        final elements = find
            .byWidgetPredicate(
              (w) =>
                  w is Scaffold ||
                  w is Scrollable ||
                  w is RichText ||
                  w is ListTile ||
                  w is TextField ||
                  w is ButtonStyleButton ||
                  w is IconButton ||
                  w is DropdownButton ||
                  w is Card ||
                  w is AlertDialog ||
                  w is LinearProgressIndicator ||
                  w is CircularProgressIndicator ||
                  w is InputDecorator ||
                  w is SingleChildScrollView ||
                  _panels.contains(w.runtimeType.toString()),
            )
            .evaluate();
        final nodes = elements
            .where((e) => ModalRoute.of(e)?.isCurrent != false)
            .toList();
        if (nodes.where((e) => e.widget is Scaffold).length > 1) return;
        _last = now.inMilliseconds;
        for (final e in nodes) {
          // Modal barriers make the underlying route inert.
          final name = ModalRoute.of(e)?.settings.name;
          if (name != null && name.startsWith('audit-')) panels.add(name);
          final w = e.widget;
          final kind = w.runtimeType.toString();
          if (_panels.contains(kind)) panels.add(kind);
          if (w is AlertDialog || w is SimpleDialog) {
            final key = w.key;
            if (key is ValueKey<String> && key.value.startsWith('audit-')) {
              panels.add(key.value);
            }
          }
          if (w is SingleChildScrollView) {
            final sub = RegExp(r'(?:_Step|_View|Section)\.([a-zA-Z]+)')
                .firstMatch(w.key.toString());
            if (sub != null) panels.add('view-${sub[1]}');
          }
          if (w is TextField && w.obscureText) hidden = true;
          if (w is Scrollable) scroll = true;
          if (w is LinearProgressIndicator || w is CircularProgressIndicator) {
            states.add('loading');
          }
          if (w is InputDecorator && w.decoration.errorText != null) {
            states.add('error');
          }
          final render = e.findRenderObject();
          if (render is! RenderBox || !render.attached || !render.hasSize) {
            continue;
          }
          var box = render.localToGlobal(Offset.zero) & render.size;
          if (!viewport.overlaps(box)) continue;
          if (w is RichText) {
            final text = w.text.toPlainText();
            if (text.startsWith('Không có') || text.startsWith('Chưa có')) {
              states.add('empty');
            }
            if (text.startsWith('Không thể') || text.startsWith('Không tải')) {
              states.add('error');
            }
            if (text.startsWith('Đã ký')) states.add('read-only');
            if (render is RenderParagraph && render.didExceedMaxLines) {
              issues.add('text-truncated');
            }
          }
          if (w is Scaffold &&
              w.backgroundColor != null &&
              w.backgroundColor != Colors.transparent) {
            issues.add('opaque-screen');
          }
          if (w is Card && w.color?.a != null && w.color!.a < 1) {
            issues.add('transparent-card');
          }
          if (w is TextField) {
            fields++;
            if (w.readOnly) states.add('read-only');
            if (w.enabled == false) states.add('disabled');
            if (w.decoration?.filled == false) issues.add('transparent-field');
            if (box.left < 15.5 || box.right > viewport.right - 15.5) {
              issues.add('field-gutter');
            }
          }
          if (w is DropdownButton && w.value == null && w.hint == null) {
            issues.add('missing-hint');
          }
          final dialogOption =
              w is ListTile &&
              w.onTap != null &&
              e.findAncestorWidgetOfExactType<SimpleDialog>() != null;
          if (dialogOption ||
              w is ButtonStyleButton ||
              w is IconButton ||
              w is DropdownButton ||
              w is TextField) {
            // M3 builds a second ButtonStyleButton inside each IconButton.
            if (w is ButtonStyleButton &&
                e.findAncestorWidgetOfExactType<IconButton>() != null) {
              continue;
            }
            // Scroll content may extend behind a fixed action bar. Compare
            // only the painted part, but measure the full target before clipping.
            final targetSize = box.shortestSide;
            RenderObject? parent = render.parent;
            while (parent != null) {
              if (parent is RenderAbstractViewport) {
                box = box.intersect(
                  MatrixUtils.transformRect(
                    parent.getTransformTo(null),
                    parent.paintBounds,
                  ),
                );
              }
              parent = parent.parent;
            }
            if (box.isEmpty || !viewport.overlaps(box)) continue;
            controls++;
            if (w is ButtonStyleButton && w.onPressed == null) {
              states.add('disabled');
            }
            if (targetSize < 47.5) issues.add('small-target');
            // Joined segments share borders by design. Measure each hit target.
            if (w is IconButton ||
                e.findAncestorWidgetOfExactType<SegmentedButton<bool>>() !=
                    null) {
              continue;
            }
            for (final other in boxes) {
              if (other.overlaps(box) &&
                  !other.contains(box.center) &&
                  !box.contains(other.center)) {
                issues.add('overlap');
              }
              if ((other.top - box.top).abs() < 1 &&
                  (other.right - box.left).abs() < 7.5) {
                issues.add('horizontal-gap');
              }
              if ((other.left - box.left).abs() < 1 &&
                  (other.bottom - box.top).abs() < 7.5) {
                issues.add('vertical-gap');
              }
            }
            boxes.add(box);
          }
        }
        // The synthetic link form includes an obscured ID field. Only its
        // geometry can leave the widget tree. Never render it to an image.
        if (hidden && !panels.contains('LinkForm')) return;
        // Ignore outgoing routes while their page transitions overlap.
        if (WidgetsBinding.instance.transientCallbackCount > 0 &&
            (issues.contains('overlap') || issues.contains('field-gutter'))) {
          return;
        }
        final user = role();
        if (panels.any((p) => p.startsWith('view-')) && path == '/') return;
        final id = [
          path,
          user,
          ...panels,
          ...states,
          if (controls == 0) 'no-controls',
        ].join('|');
        if (_seen.length >= 240 || !_seen.add(id)) return;
        final name = 'ui-audit-${_seen.length}';
        final data = {
          'route': path,
          'role': user,
          'panels': panels.toList(),
          'states': states.toList(),
          'viewport': '${viewport.width.round()}x${viewport.height.round()}',
          'controls': controls,
          'fields': fields,
          'scroll': scroll,
          'issues': issues.toList(),
        };
        if (hidden || panels.contains('LinkForm')) {
          File('${Directory.systemTemp.path}/$name.json')
              .writeAsString(jsonEncode(data));
        } else {
          _save(surface, name, data);
        }
      } catch (_) {
        debugPrint('PI_AUDIT_INCOMPLETE');
      }
    }

    WidgetsBinding.instance.addPostFrameCallback(inspect);
  }
  return RepaintBoundary(key: _boundary, child: child);
}

Future<void> _save(
  RenderRepaintBoundary surface,
  String name,
  Map<String, Object> data,
) async {
  try {
    final image = await surface.toImage();
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    final base = '${Directory.systemTemp.path}/$name';
    if (bytes != null) {
      await File('$base.png').writeAsBytes(bytes.buffer.asUint8List());
    }
    await File('$base.json').writeAsString(jsonEncode(data));
  } catch (_) {
    debugPrint('PI_AUDIT_INCOMPLETE');
  }
}
