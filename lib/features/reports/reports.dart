import 'package:pi_dental_clinic/brand/layout.dart';

import 'dart:async';
import 'dart:ui' as ui;

import 'package:flutter/services.dart';
import 'package:intl/intl.dart' show DateFormat;

import 'report_api.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../auth/auth_repository.dart';
import '../auth/session.dart';
import '../billing/billing.dart' show date, vnd;
import '../roles/roles.dart';

part 'sharing.dart';

extension ReportAccess on Access {
  List<String> get views => clinic == null
      ? []
      : switch (role) {
          Role.admin => [
            'operations',
            'management',
            'finance',
            'outstanding',
            'doctors',
            'services',
          ],
          Role.receptionist => ['operations'],
          Role.doctor => ['personal'],
          _ => [],
        };
}

const titles = {
  'management': 'Tổng quan phòng khám',
  'outstanding': 'Công nợ',
  'operations': 'Vận hành',
  'finance': 'Tài chính',
  'doctors': 'Bác sĩ',
  'services': 'Dịch vụ',
  'personal': 'Hoạt động của tôi',
};
const periods = {
  'today': 'Hôm nay',
  'yesterday': 'Hôm qua',
  'seven': '7 ngày qua',
  'month': 'Tháng này',
  'previous': 'Tháng trước',
  'custom': 'Tùy chọn',
};
const statuses = {
  'PENDING': 'Chờ duyệt',
  'CONFIRMED': 'Đã xác nhận',
  'CHECKED_IN': 'Đã đến',
  'IN_PROGRESS': 'Đang khám',
  'COMPLETED': 'Hoàn tất',
  'NO_SHOW': 'Vắng mặt',
  'CANCELLED': 'Đã hủy',
  'REJECTED': 'Từ chối',
  'WAITING': 'Đang chờ',
  'ASSIGNED': 'Đã phân công',
  'VOIDED': 'Đã hủy lượt',
};
const activityLabels = {
  'completedAppointments': 'Lượt khám xong · đặt lịch',
  'completedWalkIns': 'Lượt khám xong · trực tiếp',
  'signedAppointments': 'Hồ sơ đã ký · đặt lịch',
  'signedWalkIns': 'Hồ sơ đã ký · trực tiếp',
  'procedures': 'Thủ thuật hoàn tất',
  'newPatients': 'Bệnh nhân mới',
  'uniquePatients': 'Bệnh nhân đã khám',
  'returningPatients': 'Bệnh nhân quay lại',
};
const invoiceLabels = {
  'issued': 'Giá trị phát hành',
  'cancelled': 'Giá trị hủy',
  'netInvoiced': 'Giá trị hóa đơn ròng',
};
const cashLabels = {
  'PAYMENT': 'Thu thanh toán',
  'DEPOSIT': 'Thu đặt cọc',
  'receipts': 'Tổng tiền nhận',
  'PAYMENT_REFUND': 'Hoàn thanh toán',
  'DEPOSIT_REFUND': 'Hoàn đặt cọc',
  'refunds': 'Tổng hoàn thực tế',
  'PAYMENT_REVERSAL': 'Đảo thanh toán',
  'DEPOSIT_REVERSAL': 'Đảo đặt cọc',
  'correctionEffect': 'Điều chỉnh giao dịch',
  'netReceipts': 'Thu ròng sau điều chỉnh',
};
const allocationLabels = {
  'ALLOCATION': 'Phân bổ cọc',
  'ALLOCATION_REVERSAL': 'Đảo phân bổ',
};

class ReportScreen extends ConsumerWidget {
  const ReportScreen({super.key, this.target});
  final ReportDestination? target;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    final user = ref.watch(sessionProvider).value;
    if (target != null &&
        (access?.clinic?.id != target!.clinic ||
            access?.views.contains(target!.view) != true)) {
      return const ReportProblem();
    }
    if (access == null || access.views.isEmpty || user == null) {
      return const SizedBox.shrink();
    }
    return _Dashboard(
      key: ValueKey((access.clinic!.id, access.role, user.email, target)),
      target: target,
      access: access,
    );
  }
}

class _Dashboard extends ConsumerStatefulWidget {
  const _Dashboard({required super.key, required this.access, this.target});
  final ReportDestination? target;
  final Access access;
  @override
  ConsumerState<_Dashboard> createState() => _DashboardState();
}

class _DashboardState extends ConsumerState<_Dashboard> {
  late String view = widget.access.views.first;
  String period = 'today';
  int page = 1, request = 0;
  DateTimeRange? custom;
  Json? data;
  String? filter;
  bool weekly = false;
  bool failed = false;
  ReportSummary? preview;

  Future<bool> verify() async {
    final key = request;
    final target = preview!.target;
    try {
      await ref
          .read(reportRepositoryProvider)!
          .fetch(
            view,
            ReportPeriod(
              'custom',
              from: DateTime.parse(target.from),
              to: DateTime.parse(target.to),
              weekly: weekly,
            ),
            page,
            filter,
          );
      return mounted && key == request && preview?.target == target;
    } catch (e) {
      if (mounted && key == request) {
        if (e == AuthFailure.session || e == AuthFailure.forbidden) {
          context.go('/report-denied');
          unawaited(ref.read(accessProvider.notifier).refresh());
        } else {
          setState(() {
            data = null;
            preview = null;
            failed = true;
          });
        }
      }
      return false;
    }
  }

  late final AppLifecycleListener lifecycle;
  @override
  void initState() {
    super.initState();
    final target = widget.target;
    if (target != null) {
      view = target.view;
      period = 'custom';
      filter = target.filter;
      page = target.page;
      weekly = target.weekly;
      custom = DateTimeRange(
        start: DateTime.parse(target.from),
        end: DateTime.parse(target.to),
      );
    }
    lifecycle = AppLifecycleListener(
      onResume: load,
      onHide: () {
        request++;
        setState(() {
          preview = null;
          data = null;
        });
      },
    );
    unawaited(load());
  }

  @override
  void dispose() {
    lifecycle.dispose();
    super.dispose();
  }

  Future<void> load() async {
    final key = ++request;
    setState(() {
      failed = false;
      preview = null;
      data = null;
    });
    try {
      final response = await ref
          .read(reportRepositoryProvider)!
          .fetch(
            view,
            ReportPeriod(
              period,
              from: custom?.start,
              to: custom?.end,
              weekly: weekly,
            ),
            page,
            filter,
          );
      if (mounted && key == request) setState(() => data = response.fields);
    } catch (e) {
      if (!mounted || key != request) return;
      if (e == AuthFailure.forbidden || e == AuthFailure.session) {
        context.go('/report-denied');
        unawaited(ref.read(accessProvider.notifier).refresh());
        return;
      }
      setState(() => failed = true);
    }
  }

  Future<void> choose(String value) async {
    if (value == 'custom') {
      final dates = await showDateRangePicker(
        context: context,
        firstDate: DateTime(2000),
        lastDate: DateTime(2099, 12, 31),
        helpText: 'Chọn tối đa 366 ngày',
        initialDateRange: custom,
      );
      if (!mounted || dates == null) return;
      if (DateTime.utc(dates.end.year, dates.end.month, dates.end.day)
              .difference(
                DateTime.utc(
                  dates.start.year,
                  dates.start.month,
                  dates.start.day,
                ),
              )
              .inDays >=
          366) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('Chọn tối đa 366 ngày.')));
        return;
      }
      custom = dates;
    }
    period = value;
    page = 1;
    await load();
  }

  Widget section(String label, List<Widget> children) => piCard(
    child: PiColumn(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(label, style: Theme.of(context).textTheme.titleMedium),
        const Divider(height: 0),
        ...children,
      ],
    ),
  );
  Widget metric(String label, Object value) => Padding(
    padding: const EdgeInsets.symmetric(
      vertical: (PiBrand.listGap - PiBrand.gap) / 2,
    ),
    child: Row(
      spacing: PiBrand.gap,
      children: [
        Expanded(child: Text(label)),
        Flexible(
          child: Text(
            '$value',
            textAlign: TextAlign.right,
            style: const TextStyle(fontWeight: FontWeight.w600),
          ),
        ),
      ],
    ),
  );
  List<Widget> rows(Json d, Map<String, String> labels, {bool money = false}) =>
      [
        for (final e in labels.entries)
          if (d.containsKey(e.key))
            metric(e.value, money ? vnd(d[e.key]) : d[e.key]),
      ];
  Widget snapshot(Json d) => section('Số dư hiện tại', [
    Text("Tính lúc ${date(d['calculatedAt'])} (ICT)"),
    ...rows(d, {
      'outstanding': 'Còn phải thu',
      'available': 'Cọc khả dụng',
    }, money: true),
    ...rows(d, {
      'debtPatients': 'Bệnh nhân còn nợ',
      'debtInvoices': 'Hóa đơn còn nợ',
    }),
  ]);
  Widget trend(List values) {
    final groups = <String, List<Json>>{};
    for (final Json row in values) {
      (groups[row['metric']] ??= []).add(row);
    }
    const names = {
      'scheduled': 'Lịch hẹn',
      'registrations': 'Đăng ký mới',
      'visits': 'Lượt khám xong',
      'procedures': 'Thủ thuật',
    };
    return section(weekly ? 'Xu hướng theo tuần' : 'Xu hướng theo ngày', [
      const Text('Chỉ hiển thị mốc có phát sinh. Tuần bắt đầu thứ Hai.'),
      for (final e in groups.entries) ...[
        Text(names[e.key]!, style: Theme.of(context).textTheme.titleSmall),
        SizedBox(
          height: 108,
          child: ListView.builder(
            scrollDirection: Axis.horizontal,
            itemCount: e.value.length,
            itemBuilder: (_, i) {
              final point = e.value[i];
              final peak = e.value
                  .map((p) => p['count'] as int)
                  .reduce((a, b) => a > b ? a : b);
              return SizedBox(
                width: 98,
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    Text("${point['count']}"),
                    Container(
                      height: 52 * point['count'] / peak,
                      width: 26,
                      color: Theme.of(context).colorScheme.primary,
                    ),
                    Text(
                      point['bucket'],
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ],
                ),
              );
            },
          ),
        ),
      ],
    ]);
  }

  Widget groupCard(Json item, {bool filterable = false}) =>
      section([item['code'], item['name']].whereType<String>().join(' · '), [
        ...rows(item, {
          'assigned': 'Lịch được phân công',
          'visits': 'Lượt khám xong',
          'served': 'Bệnh nhân đã phục vụ',
          'procedures': 'Thủ thuật hoàn tất',
          'unbilled': 'Chưa xuất hóa đơn',
          'quantity': 'Số lượng đã lập hóa đơn',
          'manual': 'Số lượng nhập thủ công',
          'invoiceCount': 'Hóa đơn còn nợ',
        }),
        ...rows(item, {
          'amount': 'Còn phải thu',
          'gross': 'Công việc gộp theo ngày hoàn tất',
          'lineGross': 'Dòng gộp theo ngày phát hành',
          'lineNet': 'Sau giảm giá dòng',
          'manualGross': 'Giá trị gộp thủ công',
        }, money: true),
        if (filterable && filter == null)
          TextButton(
            onPressed: () {
              filter = item['id'];
              page = 1;
              load();
            },
            child: const Text('Xem riêng'),
          ),
      ]);
  List<Widget> operational(Json d) => [
    for (final key in ['appointments', 'tomorrow'])
      section(
        key == 'appointments' ? 'Lịch hẹn trong kỳ' : 'Lịch hẹn ngày kế tiếp',
        [
          ...rows(d[key], {
            'scheduled': 'Tổng lịch hẹn',
            'operational': 'Lịch vận hành',
          }),
          ...rows(d[key]['statuses'], statuses),
        ],
      ),
    section('Đến trực tiếp', [
      ...rows(d, {'arrivalCount': 'Tổng lượt đến'}),
      ...rows(d['arrivals'], statuses),
    ]),
    section(
      'Sự kiện trong kỳ',
      rows(d, {
        'completedEvents': 'Lịch hoàn tất',
        'cancelledEvents': 'Lịch đã hủy',
      }),
    ),
    section('Hoạt động khám', rows(d, activityLabels)),
  ];
  List<Widget> results(Json d) {
    final items = d['items'] as List?;
    return [
      if (view != 'outstanding')
        Text("${d['from']} – ${d['to']} · Giờ Việt Nam"),
      if (view == 'outstanding') snapshot(d),
      if (filter != null)
        TextButton(
          onPressed: () {
            filter = null;
            page = 1;
            load();
          },
          child: const Text('Bỏ bộ lọc'),
        ),
      if (view == 'services')
        const Text(
          'Theo ảnh chụp dịch vụ khi ghi nhận. Chưa phân bổ giảm giá toàn hóa đơn.',
        ),
      if (view == 'doctors' || view == 'personal')
        const Text(
          'Thủ thuật theo tác giả ghi nhận. Lượt khám theo bác sĩ phụ trách.',
        ),
      if (d['activity'] != null) ...operational(d['activity']),
      if (d['empty'] == true || items?.isEmpty == true)
        const Text('Không có phát sinh trong kỳ.'),
      if (view == 'management') ...[
        section('Tổng quan vận hành', [
          ...rows(d['operations']['appointments'], {
            'operational': 'Lịch vận hành',
          }),
          ...rows(d['operations'], activityLabels),
        ]),
        section(
          'Tài chính trong kỳ',
          rows(d['finance'], {
            ...invoiceLabels,
            'netReceipts': 'Thu ròng sau điều chỉnh',
          }, money: true),
        ),
        snapshot(d['finance']),
        const Text('Bác sĩ · tối đa 3 theo tên'),
        for (final Json row in d['doctors']) groupCard(row),
        const Text('Dịch vụ · tối đa 3 theo mã'),
        for (final Json row in d['services']) groupCard(row),
      ] else if (view == 'finance') ...[
        snapshot(d),
        section('Công việc hoàn tất', [
          ...rows(d, {
            'procedures': 'Thủ thuật hoàn tất',
            'unbilled': 'Chưa xuất hóa đơn',
          }),
          metric('Giá trị gộp đã lập hóa đơn', vnd(d['gross'])),
          const Text(
            'Trước giảm giá dòng và hóa đơn. Không phân bổ giảm giá hay ước tính phần chưa lập hóa đơn. Không phải tiền thu hoặc doanh thu kế toán.',
          ),
        ]),
        section('Hóa đơn nội bộ', [
          ...rows(d, {
            'invoiceCount': 'Số phát hành',
            'cancellationCount': 'Số hủy',
          }),
          ...rows(d, invoiceLabels, money: true),
        ]),
        section('Dòng tiền', rows(d, cashLabels, money: true)),
        section('Theo phương thức', [
          const Text('Giao dịch ghi nhận nội bộ, chưa đối soát ngân hàng.'),
          for (final Json m in d['methods'] ?? [])
            metric(
              "${cashLabels[m['kind']]} · ${const {'CASH': 'Tiền mặt', 'BANK_TRANSFER': 'Chuyển khoản', 'CARD': 'Thẻ', 'OTHER': 'Khác'}[m['method']]}",
              vnd(m['amount']),
            ),
        ]),
        section(
          'Nội bộ · không thu thêm',
          rows(d, allocationLabels, money: true),
        ),
      ] else if (items != null) ...[
        for (final Json item in items)
          groupCard(item, filterable: view != 'outstanding'),
        Row(
          spacing: PiBrand.gap,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            TextButton(
              onPressed: page > 1
                  ? () {
                      page--;
                      load();
                    }
                  : null,
              child: const Text('Trang trước'),
            ),
            Text('$page'),
            TextButton(
              onPressed: d['more'] == true
                  ? () {
                      page++;
                      load();
                    }
                  : null,
              child: const Text('Trang sau'),
            ),
          ],
        ),
      ] else
        ...operational(d),
      if ((d['trends'] as List?)?.isNotEmpty == true) trend(d['trends']),
    ];
  }

  @override
  Widget build(BuildContext context) {
    if (preview != null) {
      return _Preview(preview!, verify, () => setState(() => preview = null));
    }
    final summary = data == null
        ? null
        : ReportSummary.build(widget.access, data!, filter, page);
    return Scaffold(
      appBar: AppBar(
        leading: BackButton(onPressed: () => context.go('/')),
        title: const Text('Báo cáo nội bộ'),
        actions: [
          if (summary != null)
            IconButton(
              tooltip: 'Chia sẻ',
              onPressed: () => setState(
                () => preview = ReportSummary.build(
                  widget.access,
                  data!,
                  filter,
                  page,
                ),
              ),
              icon: const Icon(Icons.share),
            ),
          IconButton(
            onPressed: load,
            tooltip: 'Làm mới',
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      body: SafeArea(
        child: PiScrollView(
          child: PiColumn(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                widget.access.clinic!.name,
                style: Theme.of(context).textTheme.titleLarge,
              ),
              const Text('Quản lý nội bộ · Không dùng cho kế toán hoặc thuế.'),
              Wrap(
                spacing: PiBrand.gap,
                runSpacing: PiBrand.gap,
                children: [
                  for (final key in widget.access.views)
                    ChoiceChip(
                      label: Text(titles[key]!),
                      selected: view == key,
                      onSelected: (_) {
                        view = key;
                        filter = null;
                        choose(key == 'finance' ? 'month' : 'today');
                      },
                    ),
                ],
              ),
              if (view != 'outstanding')
                Wrap(
                  spacing: PiBrand.gap,
                  runSpacing: PiBrand.gap,
                  children: [
                    for (final e in periods.entries)
                      ChoiceChip(
                        label: Text(e.value),
                        selected: period == e.key,
                        onSelected: (_) => choose(e.key),
                      ),
                  ],
                ),

              if (!['finance', 'outstanding'].contains(view))
                SwitchListTile(
                  title: const Text('Gộp theo tuần'),
                  value: weekly,
                  onChanged: (value) {
                    weekly = value;
                    load();
                  },
                ),
              if (failed) ...[
                const Text('Không thể tải báo cáo.'),
                TextButton(onPressed: load, child: const Text('Thử lại')),
              ] else if (data == null)
                const LinearProgressIndicator()
              else
                ...results(data!),
            ],
          ),
        ),
      ),
    );
  }
}
