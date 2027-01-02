import 'package:pi_dental_clinic/brand/layout.dart';

import 'dart:async';
import 'dart:convert';

import 'package:flutter/services.dart' show MethodChannel;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../auth/auth_repository.dart';
import '../auth/session.dart';
import '../patients/data/patient_api.dart';
import '../patients/domain/patient.dart';
import '../roles/roles.dart';
import '../services/domain/catalog.dart';
import '../services/data/service_repository.dart';

part "payments.dart";

extension BillingAccess on Access {
  bool get billing => clinic != null && (admin || role == Role.receptionist);
}

String vnd(Object value) =>
    '${value.toString().replaceAllMapped(RegExp(r'(\d)(?=(\d{3})+$)'), (m) => "${m[1]}.")} ₫';
BigInt percentReduction(BigInt base, int points) {
  if (base.isNegative || points < 0 || points > 10000) {
    throw const FormatException();
  }
  return (base * BigInt.from(points) + BigInt.from(5000)) ~/ BigInt.from(10000);
}

String date(String value) =>
    DateTime.parse(value)
        .toUtc()
        .add(const Duration(hours: 7))
        .toString()
        .substring(0, 16);
const states = {
  'DRAFT': 'Bản nháp',
  'ISSUED': 'Đã phát hành',
  'CANCELLED': 'Đã hủy',
};
final billingProvider = Provider.autoDispose.family<BillingApi, String>(
  (ref, id) => BillingApi(ref.watch(repositoryProvider), id),
);

class BillingApi {
  BillingApi(this.auth, String id) : base = 'clinics/$id/invoices';
  final String base;
  final AuthRepository auth;
  Future<List<Json>> list(String suffix, Map<String, String> query) async =>
      (await auth.request(
        'GET',
        Uri(path: '$base$suffix', queryParameters: query).toString(),
      ) as List).cast<Json>();
  Future<Json> detail(String id) async =>
      await auth.request('GET', '$base/$id') as Json;
  Future<Json> send(Json command) async =>
      await auth.request('POST', base, command) as Json;
}

class BillingScreen extends ConsumerWidget {
  const BillingScreen({super.key, this.patient});
  final Patient? patient;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    final user = ref.watch(sessionProvider).value;
    if (access == null || !access.billing || user == null) {
      return const SizedBox.shrink();
    }
    final id = access.clinic!.id;
    return _Workspace(
      key: ValueKey((id, access.role, user.email, patient?.id)),
      access: access,
      patient: patient,
      api: ref.watch(billingProvider(id)),
    );
  }
}

class _Workspace extends ConsumerStatefulWidget {
  const _Workspace({
    super.key,
    required this.access,
    required this.patient,
    required this.api,
  });
  final Access access;
  final Patient? patient;
  final BillingApi api;
  @override
  ConsumerState<_Workspace> createState() => _WorkspaceState();
}

enum Section { history, patients, detail, catalog, procedures, audit, confirm }

class _WorkspaceState extends ConsumerState<_Workspace> {
  late final AppLifecycleListener lifecycle;
  final search = TextEditingController(),
      value = TextEditingController(),
      reason = TextEditingController(),
      day = TextEditingController();
  Section section = Section.history;
  Json? invoice, pending;
  List<Json> rows = [];
  bool loading = false, more = false;
  int page = 0;
  String? error, status;
  String action = '', title = '', mode = 'FIXED';
  Json fields = {};
  VoidCallback? retry;
  String get clinic => widget.access.clinic!.id;
  bool get admin => widget.access.admin;
  @override
  void initState() {
    super.initState();
    lifecycle = AppLifecycleListener(
      onResume: () => unawaited(ref.read(accessProvider.notifier).refresh()),
    );
    load(Section.history);
  }

  @override
  void dispose() {
    lifecycle.dispose();
    for (final c in [search, value, reason, day]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> run(Future<void> Function() task, VoidCallback again) async {
    if (loading) return;
    setState(() {
      loading = true;
      error = null;
      retry = null;
    });
    try {
      await task();
    } catch (e) {
      if (!mounted) return;
      if (e == AuthFailure.session || e == AuthFailure.forbidden) {
        context.go('/denied');
        unawaited(ref.read(accessProvider.notifier).refresh());
        return;
      }
      if (e == AuthFailure.conflict) {
        error = 'Dữ liệu đã thay đổi hoặc thủ thuật đã được giữ. Tải lại để kiểm tra.';
        retry = () =>
            invoice == null ? load(Section.history) : open(invoice!['id']);
      } else if (e == AuthFailure.invalid) {
        error = 'Kiểm tra số lượng, giá, mức giảm và dịch vụ hợp lệ.';
      } else {
        error = 'Không thể tải dữ liệu hóa đơn.';
        retry = again;
      }
    } finally {
      if (mounted) {
        setState(() {
          loading = false;
        });
      }
    }
  }

  void load(Section next, [int index = 0]) {
    if (loading) return;
    if (next != section) search.clear();
    section = next;
    rows = [];
    page = index;
    more = false;
    if (next == Section.history) invoice = null;
    unawaited(
      run(() async {
        final term = search.text.trim();
        if (next == Section.patients) {
          final result = await ref
              .read(patientRepositoryProvider(clinic))
              .list(term, index + 1, false);
          rows = [
            for (final p in result.items)
              {'id': p.id, 'title': p.name, 'subtitle': p.code},
          ];
          more = result.hasMore;
        } else if (next == Section.catalog) {
          final result = await ref
              .read(serviceRepositoryProvider(clinic))
              .list(false, index + 1, search: term);
          rows = [
            for (final s in result.items.cast<Service>())
              if (!s.archived)
                {
                  'id': s.id,
                  'title': s.name,
                  'subtitle': '${s.code} · ${vnd(s.price)}',
                },
          ];
          more = result.more;
        } else {
          final path = switch (next) {
            Section.procedures => '/procedures/${invoice!["patientId"]}',
            Section.audit => '/${invoice!["id"]}/audit',
            _ => '',
          };
          rows = await widget.api.list(path, {
            'page': '$index',
            if (next == Section.history) ...{
              if (widget.patient != null) 'patientId': widget.patient!.id,
              if (term.isNotEmpty) 'search': term,
              'status': ?status,
              if (day.text.isNotEmpty) 'date': day.text.trim(),
            },
          });
          more = rows.length == 25;
        }
      }, () => load(next, index)),
    );
  }

  void showDetail(Json row) {
    invoice = row;
    section = Section.detail;
    rows = [];
    error = null;
    pending = null;
  }

  void open(String id) => unawaited(
    run(() async => showDetail(await widget.api.detail(id)), () => open(id)),
  );
  void execute(Json command) => unawaited(
    run(
      () async => showDetail(await widget.api.send(command)),
      () => execute(command),
    ),
  );
  void confirm(String kind, String label, [Json data = const {}]) {
    if (loading) return;
    setState(() {
      section = Section.confirm;
      error = null;
      pending = null;
      action = kind;
      title = label;
      fields = data;
      mode = 'FIXED';
      reason.clear();
      value.text = ['QUANTITY', 'MANUAL_SERVICE'].contains(kind) ? '1' : '';
    });
  }

  bool get needsReason =>
      ['DISCOUNT', 'REFRESH', 'OVERRIDE', 'CANCEL'].contains(action);
  bool get quantity => ['QUANTITY', 'MANUAL_SERVICE'].contains(action);
  bool get discount => action == 'DISCOUNT';
  bool get numeric =>
      quantity || action == 'OVERRIDE' || (discount && mode != 'NONE');
  int? get parsed {
    final s = value.text.trim();
    if (!RegExp(r'^(0|[1-9]\d{0,17})$').hasMatch(s)) return null;
    final n = int.parse(s);
    if (quantity && (n < 1 || n > 999999) ||
        action == 'OVERRIDE' && n > 999999999999 ||
        discount && mode == 'BPS' && n > 10000) {
      return null;
    }
    return n;
  }

  void submit() {
    if (loading) return;
    if (numeric && parsed == null ||
        needsReason && reason.text.trim().isEmpty) {
      setState(() => error = 'Nhập giá trị hợp lệ và lý do khi được yêu cầu.');
      return;
    }
    final body = <String, dynamic>{
      'kind': action,
      ...fields,
      if (invoice != null) ...{
        'invoiceId': invoice!['id'],
        'version': invoice!['version'],
      },
      if (needsReason) 'reason': reason.text.trim(),
      if (['ISSUE', 'CANCEL', 'MANUAL_SERVICE'].contains(action))
        'confirmed': true,
      if (quantity) 'quantity': parsed,
      if (discount) 'discountKind': mode,
      if (discount || action == 'OVERRIDE')
        'value': discount && mode == 'NONE' ? '0' : '$parsed',
    };
    if (pending?['payload'] != body.toString()) {
      pending = {'payload': body.toString(), 'requestId': const Uuid().v4()};
    }
    execute({...body, 'requestId': pending!['requestId']});
  }

  void back() {
    if (loading) return;
    if (section == Section.history) {
      context.go(widget.patient == null ? '/' : '/patients');
    } else if (invoice == null || section == Section.detail) {
      load(Section.history);
    } else {
      setState(() => showDetail(invoice!));
    }
  }

  Widget button(String text, VoidCallback press) =>
      OutlinedButton(onPressed: loading ? null : press, child: Text(text));
  Widget input(String label, TextEditingController c, {bool number = false}) =>
      TextField(
        controller: c,
        enabled: !loading,
        decoration: InputDecoration(labelText: label),
        keyboardType: number ? TextInputType.number : TextInputType.text,
        onChanged: (_) => setState(() {}),
      );
  List<Widget> listing() => [
    if (section == Section.history) ...[
      if (widget.patient case final patient?) ...[
        Text(patient.name),
        FinancePanel(patient.id, patient.name, open: open),
      ],
      if (widget.patient?.archived != true)
        FilledButton(
          onPressed: () => widget.patient == null
              ? load(Section.patients)
              : confirm('CREATE', widget.patient!.name, {
                  'patientId': widget.patient!.id,
                }),
          child: const Text('Tạo hóa đơn'),
        ),
      input('Ngày tạo (YYYY-MM-DD)', day),
      Wrap(
        spacing: PiBrand.gap,
        runSpacing: PiBrand.gap,
        children: [
          for (final entry in states.entries)
            ChoiceChip(
              label: Text(entry.value),
              selected: status == entry.key,
              onSelected: (v) {
                status = v ? entry.key : null;
                load(section);
              },
            ),
        ],
      ),
    ],
    if ([
      Section.history,
      Section.catalog,
      Section.patients,
    ].contains(section)) ...[
      input(switch (section) {
        Section.catalog => 'Tìm dịch vụ',
        Section.patients => 'Tìm bệnh nhân',
        _ => 'Số hóa đơn hoặc bệnh nhân',
      }, search),
      button('Tìm kiếm', () => load(section)),
    ],
    if (section == Section.procedures)
      const Text('Thủ thuật đã hoàn thành · mỗi thủ thuật tính một lần'),
    if (section == Section.audit) const Text('Nhật ký tài chính'),
    if (rows.isEmpty && !loading && error == null)
      const Text('Không có dữ liệu.'),
    for (final row in rows) tile(row),
    Row(
      spacing: PiBrand.gap,
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        if (page > 0) button('Trước', () => load(section, page - 1)),
        Text('Trang ${page + 1}'),
        if (more) button('Sau', () => load(section, page + 1)),
      ],
    ),
  ];
  Widget tile(Json r) {
    if (section == Section.history) {
      return ListTile(
        title: Text(r['number'] ?? states[r['status']]!),
        subtitle: Text(
          "${r['patientCode']} · ${r['patientName']}\n${states[r['status']]} · ${vnd(r['total'])}\nTạo ${date(r['createdAt'])}${r['issuedAt'] == null ? '' : ' · Phát hành ${date(r["issuedAt"])}'}${r['replacementFor'] == null ? '' : ' · Thay thế'}",
        ),
        onTap: () => open(r['id']),
      );
    }
    if (section == Section.audit) {
      final change = r['changes'];
      return piExpansion(
        title: Text("${r['version']} · ${r['kind']}"),
        subtitle: Text(
          "${date(r['at'])} · ${r['actorId']}\n${r['reason'] ?? ''}",
        ),
        children: [
          for (final side in ['before', 'after'])
            if (change[side] != null) ...[
              Text(
                "${side == 'before' ? 'Trước' : 'Sau'} · ${vnd(change[side]['total'])} · Giảm ${vnd(change[side]['totalDiscount'])}",
              ),
              for (final i in change[side]['items'])
                Text(
                  "${i['serviceCode']} · ${i['quantity']} × ${vnd(i['unitPrice'])} · Giảm ${vnd(i['reduction'])}",
                ),
            ],
        ],
      );
    }
    if (section == Section.procedures) {
      return ListTile(
        title: Text(r['serviceName']),
        subtitle: Text(
          "${r['serviceCode']} · ${date(r['completedAt'])} · ${vnd(r['unitPrice'])}${r['allocated'] ? ' · Đã giữ' : ''}",
        ),
        enabled: r['eligible'],
        onTap: () =>
            confirm('PROCEDURE', r['serviceName'], {'procedureId': r['id']}),
      );
    }
    final patient = section == Section.patients;
    return ListTile(
      title: Text(r['title']),
      subtitle: Text(r['subtitle']),
      onTap: () => confirm(patient ? 'CREATE' : 'MANUAL_SERVICE', r['title'], {
        if (patient) 'patientId': r['id'] else 'serviceId': r['id'],
      }),
    );
  }

  List<Widget> detail(Json r, {bool review = false}) {
    final draft = r['status'] == 'DRAFT', issued = r['status'] == 'ISSUED';
    final items = (r['items'] as List).cast<Json>();
    final edit =
        !review &&
        draft &&
        (admin ||
            r['discountKind'] == 'NONE' &&
                items.every(
                  (i) =>
                      i['priceSource'] == 'CATALOG' &&
                      i['discountKind'] == 'NONE',
                ));
    return [
      Text(
        r['number'] ?? states[r['status']]!,
        style: Theme.of(context).textTheme.headlineSmall,
      ),
      Text("${r['patientName']} · ${r['patientCode']}"),
      Text("${states[r['status']]} · Tạo ${date(r['createdAt'])}"),
      if (r['issuedAt'] != null)
        Text(
          "Phát hành ${date(r['issuedAt'])} · ${r['issuedBy']}\nNội dung đã khóa.",
        ),
      if (r['cancelledAt'] != null)
        Text(
          "Hủy ${date(r['cancelledAt'])} · ${r['cancelledBy']}\n${r['reason']}",
        ),
      if (r['replacementFor'] != null)
        button('Xem hóa đơn gốc', () => open(r['replacementFor'])),
      for (final i in items)
        piCard(
          child: PiColumn(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text("${i['serviceCode']} · ${i['serviceName']}"),
              Text(
                i['procedureId'] == null
                    ? 'Dịch vụ đã cung cấp'
                    : 'Thủ thuật đã hoàn thành',
              ),
              Text(
                "${i['quantity']} × ${vnd(i['unitPrice'])} = ${vnd(i['gross'])}",
              ),
              Text("Giảm ${vnd(i['reduction'])} · Còn ${vnd(i['net'])}"),
              if (edit)
                Wrap(
                  spacing: PiBrand.gap,
                  runSpacing: PiBrand.gap,
                  children: [
                    if (i['procedureId'] == null)
                      button(
                        'Số lượng',
                        () => confirm('QUANTITY', i['serviceName'], {
                          'itemId': i['id'],
                        }),
                      ),
                    button(
                      'Bỏ dòng',
                      () => confirm('REMOVE', i['serviceName'], {
                        'itemId': i['id'],
                      }),
                    ),
                    if (admin)
                      for (final e in const {
                        'DISCOUNT': 'Giảm theo dòng',
                        'REFRESH': 'Lấy giá mới',
                        'OVERRIDE': 'Đổi đơn giá',
                      }.entries)
                        button(
                          e.value,
                          () => confirm(e.key, e.value, {'itemId': i['id']}),
                        ),
                  ],
                ),
            ],
          ),
        ),
      Text("Tạm tính · ${vnd(r['subtotal'])}"),
      Text("Giảm theo dòng · ${vnd(r['lineDiscount'])}"),
      Text("Giảm hóa đơn · ${vnd(r['invoiceDiscount'])}"),
      Text("Tổng giảm · ${vnd(r['totalDiscount'])}"),
      piCard(
        color: Theme.of(context).colorScheme.primaryContainer,
        child: Text(
          "Tổng cộng · ${vnd(r['total'])}",
          style: Theme.of(context).textTheme.titleLarge,
        ),
      ),
      if (!review) ...[
        if (edit) ...[
          button('Thêm thủ thuật', () => load(Section.procedures)),
          button('Thêm dịch vụ', () => load(Section.catalog)),
          if (admin)
            button(
              'Giảm toàn hóa đơn',
              () => confirm('DISCOUNT', 'Giảm toàn hóa đơn'),
            ),
        ],
        if (draft && !edit)
          const Text(
            'Cần quản trị viên kiểm tra khi thay đổi giá hoặc giảm giá đã duyệt.',
          ),
        if (draft && items.isNotEmpty)
          FilledButton(
            onPressed: () => confirm('ISSUE', 'Kiểm tra trước khi phát hành'),
            child: const Text('Phát hành'),
          ),
        if (draft || admin && issued)
          button('Hủy hóa đơn', () => confirm('CANCEL', 'Hủy hóa đơn')),
        if (admin && !draft && !issued)
          button(
            'Tạo bản thay thế',
            () => confirm(
              'REPLACE',
              'Tạo bản nháp mới và chọn lại dịch vụ, giá và giảm giá.',
            ),
          ),
        if (issued)
          FinancePanel(
            r['patientId'],
            r['patientName'],
            invoiceId: r['id'],
            key: ValueKey(r['id']),
          ),
        if (admin) button('Nhật ký tài chính', () => load(Section.audit)),
      ],
    ];
  }

  List<Widget> form() {
    final r = invoice;
    final base = discount
        ? (fields['itemId'] == null
              ? BigInt.parse(r!['subtotal']) - BigInt.parse(r['lineDiscount'])
              : BigInt.parse(
                  (r!['items'] as List).firstWhere(
                    (i) => i['id'] == fields['itemId'],
                  )['gross'],
                ))
        : BigInt.zero;
    return [
      Text(title, style: Theme.of(context).textTheme.titleLarge),
      if (action == 'ISSUE') ...[
        ...detail(r!, review: true),
        const Text(
          'Không thể chỉnh sửa nội dung sau khi phát hành. Hóa đơn không ghi nhận thanh toán.',
        ),
      ],
      if (action == 'MANUAL_SERVICE')
        const Text(
          'Tôi xác nhận dịch vụ đã cung cấp riêng, không trùng với thủ thuật.',
        ),
      if (action == 'CANCEL')
        const Text('Hủy hóa đơn không phải là hoàn tiền.'),
      if (discount)
        Wrap(
          spacing: PiBrand.gap,
          runSpacing: PiBrand.gap,
          children: [
            for (final e in const {
              'FIXED': 'Số tiền',
              'BPS': 'Phần trăm',
              'NONE': 'Xóa giảm giá',
            }.entries)
              ChoiceChip(
                label: Text(e.value),
                selected: mode == e.key,
                onSelected: (_) => setState(() {
                  mode = e.key;
                  value.clear();
                }),
              ),
          ],
        ),
      if (numeric)
        input(
          quantity
              ? 'Số lượng'
              : discount && mode == 'BPS'
              ? 'Điểm cơ bản (100 = 1%)'
              : 'Số tiền (VND)',
          value,
          number: true,
        ),
      if (discount && mode == 'BPS' && parsed != null)
        Text('Dự kiến giảm ${vnd(percentReduction(base, parsed!))}'),
      if (needsReason) input('Lý do', reason),
      FilledButton(
        onPressed: loading ? null : submit,
        child: const Text('Xác nhận'),
      ),
    ];
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      leading: BackButton(onPressed: back),
      title: const Text('Hóa đơn nội bộ'),
    ),
    body: SafeArea(
      child: PiScrollView(
        key: ValueKey(section),
        child: PiColumn(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (loading) const LinearProgressIndicator(),
            if (error != null) ...[
              Text(error!),
              if (retry != null) button('Thử lại', retry!),
            ],
            ...switch (section) {
              Section.detail => detail(invoice!),
              Section.confirm => form(),
              _ => listing(),
            },
          ],
        ),
      ),
    ),
  );
}
