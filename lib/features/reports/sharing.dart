part of 'reports.dart';

const reportScheme = appFlavor == 'prod' ? 'pidental' : 'pidental-dev';
const reportVersion = appFlavor == 'prod' ? '2' : '1';
const disclosure =
    'Nội dung chia sẻ có thể được người nhận lưu hoặc chuyển tiếp ra ngoài PiDental.';
const reportChannel = MethodChannel('pidental/reports');

class ReportDestination {
  const ReportDestination._(
    this.clinic,
    this.view,
    this.from,
    this.to,
    this.weekly,
    this.filter,
    this.page,
  );
  final String clinic, view, from, to;
  final bool weekly;
  final String? filter;
  final int page;
  String get link => encode(clinic, view, from, to, weekly, filter, page);
  static String encode(
    String clinic,
    String view,
    String from,
    String to,
    bool weekly,
    String? filter,
    int page,
  ) => Uri(
    scheme: reportScheme,
    host: 'reports',
    path: '/open',
    queryParameters: {
      'version': reportVersion,
      'clinic': clinic,
      'type': view,
      'from': from,
      'to': to,
      if (weekly) 'grouping': 'week',
      'filter': ?filter,
      if (page > 1) 'page': '$page',
    },
  ).toString();

  static ReportDestination? parse(String raw) {
    if (raw.length > 512 ||
        !raw.startsWith('$reportScheme://reports/open?') ||
        !RegExp(r'^[a-z0-9:/?=&-]+$').hasMatch(raw)) {
      return null;
    }
    final uri = Uri.tryParse(raw);
    if (uri == null ||
        uri.query
            .split('&')
            .any((s) => !RegExp(r'^[a-z]+=[a-z0-9-]+$').hasMatch(s))) {
      return null;
    }
    final q = uri.queryParameters;
    if (q.length != uri.query.split('&').length ||
        q.keys.any(
          (k) => !const {
            'version',
            'clinic',
            'type',
            'from',
            'to',
            'grouping',
            'filter',
            'page',
          }.contains(k),
        )) {
      return null;
    }
    final view = q['type'], clinic = q['clinic'], filter = q['filter'];
    final uuid = RegExp(r'^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$');
    if (q['version'] != reportVersion ||
        clinic == null ||
        !uuid.hasMatch(clinic) ||
        view == null ||
        !titles.containsKey(view) ||
        (q.containsKey('grouping') &&
            !['day', 'week'].contains(q['grouping'])) ||
        (filter != null &&
            (!['doctors', 'services'].contains(view) ||
                !uuid.hasMatch(filter))) ||
        (q.containsKey('page') &&
            (!['doctors', 'services', 'outstanding'].contains(view) ||
                !RegExp(r'^[1-9][0-9]{0,5}$').hasMatch(q['page']!)))) {
      return null;
    }
    DateTime? day(String? value) {
      if (value == null || !RegExp(r'^20\d\d-\d\d-\d\d$').hasMatch(value)) {
        return null;
      }
      final d = DateTime.tryParse('${value}T00:00:00Z');
      return d?.toIso8601String().substring(0, 10) == value ? d : null;
    }

    final a = day(q['from']), b = day(q['to']);
    if (a == null ||
        b == null ||
        b.isBefore(a) ||
        b.difference(a).inDays >= 366) {
      return null;
    }
    return ReportDestination._(
      clinic,
      view,
      q['from']!,
      q['to']!,
      q['grouping'] == 'week',
      filter,
      int.parse(q['page'] ?? '1'),
    );
  }
}

typedef ShareMetric = ({String label, String value});

class ReportSummary {
  ReportSummary._(
    this.target,
    this.name,
    this.metrics,
    this.generated,
    this.created,
    this.balance,
  );
  final ReportDestination target;
  final String name;
  final List<ShareMetric> metrics;
  final DateTime generated, created;
  final DateTime? balance;
  static String stamp(DateTime d) =>
      DateFormat('HH:mm dd/MM/yyyy')
          .format(d.toUtc().add(const Duration(hours: 7)));
  String get title => titles[target.view]!;
  String get period => [
    target.from,
    target.to,
  ].map((s) => s.split('-').reversed.join('/')).join(' – ');
  String get caption =>
      'Mở PiDental để xem chi tiết theo quyền hiện tại\n${target.link}';
  String get times =>
      'Dữ liệu lúc ${stamp(generated)} ICT\nTạo lúc ${stamp(created)} ICT';
  String get text => [
    'PIDENTAL — ${title.toUpperCase()}',
    name,
    'Kỳ báo cáo $period · Giờ Việt Nam',
    '',
    for (final m in metrics) '${m.label}: ${m.value}',
    '',
    times,
    '',
    caption,
  ].join('\n');

  static ReportSummary? build(
    Access access,
    Json d,
    String? filter,
    int page, {
    DateTime? now,
  }) {
    try {
      final clinic = access.clinic!;
      final view = d['view'] as String;
      if (!access.views.contains(view) ||
          clinic.name.trim().isEmpty ||
          clinic.name.length > 300 ||
          d['timeZone'] != 'Asia/Ho_Chi_Minh' ||
          !['day', 'week'].contains(d['grouping'])) {
        return null;
      }
      final target = ReportDestination.parse(
        ReportDestination.encode(
          clinic.id,
          view,
          d['from'],
          d['to'],
          d['grouping'] == 'week',
          filter,
          page,
        ),
      )!;
      final rows = <ShareMetric>[];
      void add(String label, String value) =>
          rows.add((label: label, value: value));
      void count(Json source, String key, String label) {
        final n = source[key] as int;
        if (n < 0) throw const FormatException();
        add(label, '$n');
      }

      if (['operations', 'management', 'personal'].contains(view)) {
        final Json a = view == 'management' ? d['operations'] : d;
        count(a['appointments'], 'scheduled', 'Lịch hẹn');
        count(a, 'completedAppointments', 'Khám xong · đặt lịch');
        count(a, 'completedWalkIns', 'Khám xong · trực tiếp');
        if (view == 'personal') {
          count(a, 'procedures', 'Thủ thuật hoàn tất');
        } else {
          count(a, 'newPatients', 'Bệnh nhân mới');
          count(a, 'returningPatients', 'Bệnh nhân quay lại');
        }
      }
      DateTime? balance;
      if (['finance', 'management', 'outstanding'].contains(view)) {
        final Json f = view == 'management' ? d['finance'] : d;
        void money(String key, String label) {
          final value = f[key] as String;
          if (!RegExp(r'^-?\d{1,32}$').hasMatch(value)) {
            throw const FormatException();
          }
          add(label, vnd(value));
        }

        if (view != 'outstanding') {
          money('issued', 'Hóa đơn phát hành');
          money('cancelled', 'Hóa đơn hủy');
          money('netInvoiced', 'Phát hành ròng');
          money('receipts', 'Tiền nhận gồm đặt cọc');
          money('refunds', 'Tiền hoàn thực tế');
          money('correctionEffect', 'Điều chỉnh do đảo giao dịch');
          money('netReceipts', 'Thu ròng sau điều chỉnh');
        }
        balance = DateTime.parse(f['calculatedAt']);
        add('Số dư hiện tại', '${stamp(balance)} ICT');
        money('outstanding', 'Còn phải thu');
        money('available', 'Cọc khả dụng');
      }
      if (view == 'doctors' || view == 'services') {
        final items = d['items'] as List;
        if (items.isEmpty) {
          add('Trang $page', 'Không có dữ liệu');
        } else {
          final Json group = items.first;
          add(
            'Phạm vi',
            'Nhóm đầu trang $page${filter == null ? '' : ' sau lọc'}',
          );
          if (view == 'doctors') {
            count(group, 'assigned', 'Lịch được phân công');
            count(group, 'visits', 'Lượt khám xong');
            count(group, 'served', 'Bệnh nhân đã phục vụ');
          } else {
            count(group, 'unbilled', 'Chưa xuất hóa đơn');
          }
          count(group, 'procedures', 'Thủ thuật hoàn tất');
        }
      }
      return ReportSummary._(
        target,
        clinic.name,
        List.unmodifiable(rows),
        DateTime.parse(d['generatedAt']),
        now ?? DateTime.now(),
        balance,
      );
    } catch (_) {
      return null;
    }
  }
}

// A private canvas never paints the dashboard or its detail rows.
Future<Uint8List> reportPng(ReportSummary summary) async {
  final recorder = ui.PictureRecorder();
  final canvas = Canvas(recorder);
  const teal = Color(0xff006a65), ink = Color(0xff143339);
  canvas.drawColor(const Color(0xfff4f8f7), BlendMode.src);
  double y = 54;
  void line(String value, double size, Color color, {bool bold = false}) {
    final painter = TextPainter(
      text: TextSpan(
        text: value,
        style: TextStyle(
          color: color,
          fontSize: size,
          height: 1.25,
          fontWeight: bold ? FontWeight.w700 : FontWeight.w400,
        ),
      ),
      textDirection: ui.TextDirection.ltr,
    );
    try {
      painter.layout(maxWidth: 956);
      painter.paint(canvas, Offset(62, y));
      y += painter.height + 10;
    } finally {
      painter.dispose();
    }
  }

  line('PiDental    /    BÁO CÁO NỘI BỘ', 34, teal, bold: true);
  y += 24;
  line(summary.name, 42, ink);
  line(summary.title, 64, ink, bold: true);
  line('${summary.period}  ·  Giờ Việt Nam', 36, teal);
  for (final metric in summary.metrics) {
    y += 21;
    canvas.drawLine(
      Offset(62, y),
      Offset(1018, y),
      Paint()
        ..color = const Color(0xffbfdbd6)
        ..strokeWidth = 2,
    );
    y += 20;
    line(metric.label, 36, ink);
    line(metric.value, 48, teal, bold: true);
  }
  y += 42;
  line(summary.times, 32, ink);
  line('Mở PiDental để xem báo cáo chi tiết', 36, teal, bold: true);
  final picture = recorder.endRecording();
  try {
    final height = y.ceil() + 48;
    if (height <= 0 || height > 4096) throw const FormatException();
    final image = await picture.toImage(1080, height);
    try {
      final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
      if (bytes == null || bytes.lengthInBytes > 6000000) {
        throw const FormatException();
      }
      return bytes.buffer.asUint8List(bytes.offsetInBytes, bytes.lengthInBytes);
    } finally {
      image.dispose();
    }
  } finally {
    picture.dispose();
  }
}

class _Preview extends StatefulWidget {
  const _Preview(this.summary, this.verify, this.close);
  final ReportSummary summary;
  final Future<bool> Function() verify;
  final VoidCallback close;
  @override
  State<_Preview> createState() => _PreviewState();
}

class _PreviewState extends State<_Preview> {
  Uint8List? bytes;
  bool selected = false, busy = false;
  String? error;
  Future<void> perform({bool? image, bool copy = false}) async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      if (image != null) {
        if (image) bytes = await reportPng(widget.summary);
        selected = true;
      } else {
        if (!await widget.verify() || !mounted) return;
        if (copy) {
          await Clipboard.setData(ClipboardData(text: widget.summary.text));
        } else {
          await reportChannel.invokeMethod<void>('share', {
            'text': bytes == null
                ? widget.summary.text
                : widget.summary.caption,
            'png': bytes,
          });
        }
        if (mounted) widget.close();
      }
    } catch (_) {
      error = image == true
          ? 'Không thể tạo hình ảnh. Vui lòng thử lại.'
          : 'Không thể chia sẻ. Hãy kiểm tra ứng dụng nhận và thử lại.';
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: false,
    onPopInvokedWithResult: (didPop, _) {
      if (!didPop) widget.close();
    },
    child: Scaffold(
      appBar: AppBar(
        leading: CloseButton(onPressed: widget.close),
        title: Text(selected ? 'Xem trước' : 'Chia sẻ báo cáo'),
      ),
      body: SafeArea(
        child: PiScrollView(
          child: PiColumn(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (!selected) ...[
                ListTile(
                  title: const Text('Văn bản'),
                  subtitle: const Text('Tóm tắt kèm liên kết chi tiết'),
                  onTap: busy ? null : () => perform(image: false),
                ),
                ListTile(
                  title: const Text('Hình ảnh'),
                  subtitle: const Text('Thẻ báo cáo PNG và liên kết đi kèm'),
                  onTap: busy ? null : () => perform(image: true),
                ),
              ] else ...[
                const Text(
                  disclosure,
                  style: TextStyle(fontWeight: FontWeight.bold),
                ),
                const Text(
                  'Chi tiết cần đăng nhập và có quyền xem. Dữ liệu có thể thay đổi.',
                ),
                Wrap(
                  spacing: PiBrand.gap,
                  runSpacing: PiBrand.gap,
                  children: [
                    FilledButton(
                      onPressed: busy ? null : () => perform(),
                      child: const Text('Chia sẻ ngay'),
                    ),
                    if (bytes == null)
                      TextButton(
                        onPressed: busy ? null : () => perform(copy: true),
                        child: const Text('Sao chép'),
                      ),
                    TextButton(
                      onPressed: widget.close,
                      child: const Text('Hủy'),
                    ),
                  ],
                ),
              ],
              if (busy) const LinearProgressIndicator(),
              if (error != null) Text(error!),
              if (selected) ...[
                if (bytes != null)
                  InteractiveViewer(
                    child: Image.memory(
                      bytes!,
                      semanticLabel: 'Bản xem trước PNG',
                    ),
                  ),
                Text(
                  bytes == null ? widget.summary.text : widget.summary.caption,
                ),
              ],
            ],
          ),
        ),
      ),
    ),
  );
}

class ReportProblem extends StatelessWidget {
  const ReportProblem({super.key, this.invalid = false});
  final bool invalid;
  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      child: PiList(
        padding: const EdgeInsets.all(PiBrand.inset),
        children: [
          if (invalid)
            const Text(
              'Liên kết báo cáo không hợp lệ hoặc không còn được hỗ trợ.',
            )
          else ...[
            Text(
              'Không có quyền truy cập',
              style: Theme.of(context).textTheme.headlineSmall,
            ),
            const Text(
              'Tài khoản của bạn không có quyền xem báo cáo này. Vui lòng liên hệ quản trị viên phòng khám nếu cần hỗ trợ.',
            ),
          ],
          TextButton(
            onPressed: () => context.go('/'),
            child: const Text('Về trang chủ'),
          ),
        ],
      ),
    ),
  );
}

class ReportLinks {
  ReportLinks(this.router, this.ref);
  final GoRouter router;
  final Ref ref;
  ReportDestination? pending;
  int serial = 0;
  void reset() {
    serial++;
    pending = null;
  }

  Future<void> listen() async {
    reportChannel.setMethodCallHandler((call) async {
      if (call.method == 'link') receive(call.arguments as String);
    });
    final initial = serial;
    try {
      final link = await reportChannel.invokeMethod<String>('initial');
      if (ref.mounted && initial == serial && link != null) receive(link);
    } on PlatformException {
      if (ref.mounted) receive('');
    } on MissingPluginException {
      return;
    }
  }

  void receive(String raw) {
    reset();
    pending = ReportDestination.parse(raw);
    if (pending == null) {
      router.go('/report-invalid');
      return;
    }
    if (ref.read(sessionProvider).value != null) {
      unawaited(open());
    } else {
      router.go('/login');
    }
  }

  Future<void> open() async {
    final target = pending;
    if (target == null) return;
    final key = ++serial;
    router.go('/report-loading');
    await ref.read(accessProvider.notifier).refresh();
    if (!ref.mounted ||
        key != serial ||
        ref.read(sessionProvider).value == null) {
      return;
    }
    final result = ref.read(accessProvider);
    if (result.hasError) {
      router.go('/report-retry');
      return;
    }
    pending = null;
    final access = result.value;
    final clinic = access?.clinics
        .where((c) => c.id == target.clinic)
        .firstOrNull;
    if (clinic != null) {
      for (final role in {access?.role, ...clinic.roles}) {
        if (role != null &&
            clinic.roles.contains(role) &&
            Access([clinic], clinic, role).views.contains(target.view)) {
          ref.read(accessProvider.notifier).select(clinic.id, role);
          // Preserve the validated destination across GoRouter state serialization.
          router.go('/reports', extra: target.link);
          return;
        }
      }
    }
    router.go('/report-denied');
  }
}
