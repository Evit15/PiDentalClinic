part of 'billing.dart';

const paymentLabels = {
  'PAYMENT': 'Ghi nhận thanh toán',
  'DEPOSIT': 'Nhận tiền đặt cọc',
  'ALLOCATION': 'Sử dụng tiền đặt cọc',
  'PAYMENT_REFUND': 'Hoàn tiền thanh toán',
  'DEPOSIT_REFUND': 'Hoàn tiền đặt cọc',
  'PAYMENT_REVERSAL': 'Đảo thanh toán',
  'DEPOSIT_REVERSAL': 'Đảo khoản đặt cọc',
  'ALLOCATION_REVERSAL': 'Đảo phân bổ',
};
const paymentMethods = {
  'CASH': 'Tiền mặt',
  'BANK_TRANSFER': 'Chuyển khoản',
  'CARD': 'Thẻ',
  'OTHER': 'Khác',
};

class Settlement {
  Settlement(Json json)
    : number = json['number'],
      due = BigInt.parse(json['outstanding']),
      paid = BigInt.parse(json['settled']),
      total = BigInt.parse(json['total']),
      status = const {
        'UNPAID': 'Chưa thanh toán',
        'PARTIALLY_PAID': 'Thanh toán một phần',
        'PAID': 'Đã thanh toán đủ',
      }[json['status']]!;
  final String number, status;
  final BigInt due, paid, total;
}

class FinanceApi {
  FinanceApi(this.repo, this.path, this.actor);
  final AuthRepository repo;
  final String path, actor;
  static const channel = MethodChannel('pidental/payment');
  Future<Json> summary(String? invoice, int page) async => await repo.request(
    'GET',
    Uri(
      path: path,
      queryParameters: {'page': '$page', 'invoiceId': ?invoice},
    ).toString(),
  ) as Json;
  Future<List<Json>> history(String? invoice, int page, String filter) async =>
      (await repo.request(
        'GET',
        Uri(
          path: '$path/${filter == "audit" ? "audit" : "history"}',
          queryParameters: {
            'page': '$page',
            if (invoice != null && filter == 'invoice') 'invoiceId': invoice,
            if (filter == 'deposit') 'kind': 'DEPOSIT',
          },
        ).toString(),
      ) as List).cast<Json>();
  Future<Json> post(String op, Json data) async {
    final target = '$path/${op.toLowerCase().replaceAll("_", "-")}';
    final key = jsonEncode([actor, target, data]);
    final id = await channel.invokeMethod<String>('reserve', key);
    if (id == null) throw AuthFailure.server;
    final result =
        await repo.request('POST', target, {...data, 'requestId': id}) as Json;
    await channel.invokeMethod<String>('clear', key);
    return result;
  }
}

final financeProvider = Provider.autoDispose.family<FinanceApi, String>((
  ref,
  p,
) {
  final clinic = ref.watch(accessProvider).requireValue.clinic!.id;
  return FinanceApi(
    ref.watch(repositoryProvider),
    'clinics/$clinic/finance/$p',
    ref.watch(sessionProvider).requireValue!.email,
  );
});

class FinancePanel extends ConsumerStatefulWidget {
  const FinancePanel(
    this.patient,
    this.name, {
    super.key,
    this.invoiceId,
    this.open,
  });
  final String patient, name;
  final String? invoiceId;
  final void Function(String)? open;
  @override
  ConsumerState<FinancePanel> createState() => _FinanceState();
}

class _FinanceState extends ConsumerState<FinancePanel> {
  final amount = TextEditingController(),
      reason = TextEditingController(),
      reference = TextEditingController();
  Json? summary, source, request;
  List<Json> rows = [];
  String? op, error, message;
  String method = 'CASH';
  late String filter = widget.invoiceId == null ? 'all' : 'invoice';
  int page = 0, bills = 0;
  bool busy = false, review = false, uncertain = false;
  Settlement? get invoice =>
      summary?['invoice'] == null ? null : Settlement(summary!['invoice']);
  FinanceApi get api => ref.read(financeProvider(widget.patient));
  bool get reversal => op!.endsWith('REVERSAL');
  bool get external => !reversal && op != 'ALLOCATION';
  bool get privileged => op!.contains('_');
  bool get needsRef => external && ['BANK_TRANSFER', 'CARD'].contains(method);
  BigInt get limit {
    final due = invoice?.due;
    if (op == 'PAYMENT') return due!;
    if (source == null) return BigInt.parse('999999999999999999');
    final left = BigInt.parse(source!['remaining']);
    return op == 'ALLOCATION' && due! < left ? due : left;
  }

  @override
  void initState() {
    super.initState();
    unawaited(load());
  }

  @override
  void dispose() {
    amount.dispose();
    reason.dispose();
    reference.dispose();
    super.dispose();
  }

  Future<void> load() async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
      summary = null;
      rows = [];
    });
    try {
      final client = api;
      final data = await client.summary(widget.invoiceId, bills);
      final history = await client.history(widget.invoiceId, page, filter);
      if (!mounted) return;
      summary = data;
      rows = history;
    } catch (e) {
      failure(e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  void failure(Object e) {
    if (!mounted) return;
    if (e == AuthFailure.session || e == AuthFailure.forbidden) {
      context.go('/denied');
      unawaited(ref.read(accessProvider.notifier).refresh());
      return;
    }
    error = 'Không tải được dữ liệu tài chính.';
  }

  void start(String action, [Json? original]) {
    setState(() {
      op = action;
      source = original;
      message = error = null;
      method = 'CASH';
      reason.clear();
      reference.clear();
      amount.text = action == 'DEPOSIT' ? '' : '$limit';
    });
  }

  void prepare() {
    final text = amount.text;
    if (!RegExp(r'^[1-9]\d{0,17}$').hasMatch(text) ||
        BigInt.parse(text) > limit ||
        privileged &&
            (reason.text.trim().isEmpty || reason.text.length > 240) ||
        needsRef &&
            !RegExp(r'^[A-Za-z0-9._/-]{1,80}$')
                .hasMatch(reference.text.trim())) {
      setState(
        () => error = 'Kiểm tra số tiền nguyên dương trong hạn mức, lý do và mã tham chiếu bắt buộc.',
      );
      return;
    }
    request = {
      'amount': text,
      if (['PAYMENT', 'ALLOCATION'].contains(op)) 'invoiceId': widget.invoiceId,
      if (source != null) 'originalId': source!['id'],
      if (external) 'method': method,
      if (needsRef) 'reference': reference.text.trim(),
      if (privileged) 'reason': reason.text.trim(),
    };
    setState(() {
      review = true;
      error = null;
    });
  }

  void reset() {
    op = null;
    review = uncertain = false;
    source = request = null;
    error = null;
  }

  Future<void> submit(bool retry) async {
    if (busy || !review || uncertain != retry) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final result = await api.post(op!, request!);
      if (!mounted) return;
      message = 'Đã ghi nhận ${result["number"]}';
      reset();
      page = bills = 0;
      filter = widget.invoiceId == null ? 'all' : 'invoice';
    } catch (e) {
      if (!mounted) return;
      if (e == AuthFailure.invalid) {
        review = uncertain = false;
        error = 'Kiểm tra dữ liệu. Không ghi thông tin bảo mật.';
        return;
      }
      if (e == AuthFailure.conflict || e == AuthFailure.missing) {
        reset();
        message = 'Dữ liệu đã thay đổi. Kiểm tra số dư trước khi tiếp tục.';
      } else if (e == AuthFailure.session || e == AuthFailure.forbidden) {
        failure(e);
        return;
      } else {
        uncertain = true;
        error = 'Chưa rõ kết quả. Thử lại cùng giao dịch.';
        return;
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
    if (mounted) await load();
  }

  Widget button(String title, VoidCallback action) =>
      OutlinedButton(onPressed: busy ? null : action, child: Text(title));
  Widget field(String title, TextEditingController c) => TextField(
    controller: c,
    keyboardType: c == amount ? TextInputType.number : TextInputType.text,
    decoration: InputDecoration(labelText: title),
  );
  List<Widget> form() => [
    Text('${paymentLabels[op]} · ${widget.name}'),
    if (source case final s?)
      Text(
        '${s["number"]} · Gốc ${vnd(s["amount"])} · Còn ${vnd(s["remaining"])}',
      ),
    if (op!.endsWith('REFUND'))
      const Text('Ghi nhận tiền trả lại cho bệnh nhân.'),
    if (reversal)
      Text(
        op == 'ALLOCATION_REVERSAL'
            ? 'Sửa sai, tăng tiền cọc và số còn phải thu.'
            : 'Sửa giao dịch sai, không hoàn tiền thực tế.',
      ),
    if (op!.startsWith('PAYMENT_')) const Text('Tăng số còn phải thu.'),
    if (op!.startsWith('DEPOSIT_')) const Text('Giảm tiền cọc khả dụng.'),
    if (!review) ...[
      if (!reversal)
        field('Số tiền giao dịch (VND)', amount)
      else
        Text('Đảo toàn bộ ${vnd(limit)}'),
      if (external)
        Wrap(
          spacing: PiBrand.gap,
          runSpacing: PiBrand.gap,
          children: [
            for (final e in paymentMethods.entries)
              ChoiceChip(
                label: Text(e.value),
                selected: method == e.key,
                onSelected: (_) => setState(() => method = e.key),
              ),
          ],
        ),
      if (needsRef) field('Mã tham chiếu bắt buộc', reference),
      if (privileged) field('Lý do bắt buộc', reason),
      if (needsRef || privileged)
        const Text('Không nhập số thẻ, mã PIN, CVV hoặc mật khẩu.'),
      button('Kiểm tra giao dịch', prepare),
    ] else ...[
      Text(
        '${vnd(amount.text)} ${external ? paymentMethods[method] : ""} ${needsRef ? reference.text : ""} ${reason.text}',
      ),
      button(
        uncertain ? 'Thử lại giao dịch' : 'Xác nhận giao dịch',
        uncertain ? () => submit(true) : () => submit(false),
      ),
    ],
    if (!uncertain) button('Bỏ qua', () => setState(reset)),
  ];
  void select(String tab) {
    filter = tab;
    page = 0;
    unawaited(load());
  }

  List<Widget> entry(Json e, bool admin) {
    final kind = e['kind'] as String;
    final eligible = e['remaining'] != null && e['remaining'] != '0';
    return [
      const Divider(height: 0),
      Text('${e["number"]} · ${paymentLabels[kind]} · ${vnd(e["amount"])}'),
      Text(
        '${date(e["postedAt"])} · ${paymentMethods[e["method"]] ?? "Nội bộ"} ${e["reference"] ?? ""} ${e["invoice"]?["number"] ?? ""}',
      ),
      if (e['original'] != null)
        Text('Giao dịch gốc ${e["original"]["number"]}'),
      if (kind == 'DEPOSIT') Text('Còn dùng được ${vnd(e["remaining"])}'),
      if (admin && filter == 'audit')
        Text(
          'Người ghi ${e["actorId"]} · ${e["reason"] ?? ""}\nCòn phải thu ${vnd(e["snapshot"]["before"]["outstanding"])} → ${vnd(e["snapshot"]["after"]["outstanding"])}\nTiền cọc ${vnd(e["snapshot"]["before"]["deposit"])} → ${vnd(e["snapshot"]["after"]["deposit"])}',
        ),
      if (eligible &&
          kind == 'DEPOSIT' &&
          (invoice?.due ?? BigInt.zero) > BigInt.zero)
        button('Phân bổ khoản này', () => start('ALLOCATION', e)),
      if (admin && eligible) ...[
        if (kind != 'ALLOCATION')
          button(
            paymentLabels['${kind}_REFUND']!,
            () => start('${kind}_REFUND', e),
          ),
        if (e['amount'] == e['remaining'])
          button(
            paymentLabels['${kind}_REVERSAL']!,
            () => start('${kind}_REVERSAL', e),
          ),
      ],
    ];
  }

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    if (access == null || !access.billing) return const SizedBox.shrink();
    ref.watch(financeProvider(widget.patient));
    final i = invoice;
    return PiColumn(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Divider(height: 0),
        Text(
          'Tài chính · ${widget.name}',
          style: Theme.of(context).textTheme.titleLarge,
        ),
        if (message != null) Text(message!),
        if (busy) const LinearProgressIndicator(),
        if (error != null) Text(error!),
        if (summary == null && !busy) button('Tải lại tài chính', load),
        if (summary case final s?) ...[
          Text(
            'Tổng còn phải thu ${vnd(s["outstanding"])} · ${s["count"]} hóa đơn',
          ),
          Text('Tiền cọc khả dụng ${vnd(s["deposit"])}'),
          if (i != null) ...[
            Text('${i.number} · Tổng hóa đơn ${vnd(i.total)}'),
            Text(i.status),
            Text('Đã thanh toán ${vnd(i.paid)} · Còn phải thu ${vnd(i.due)}'),
          ],
          if (op != null)
            ...form()
          else ...[
            if (widget.invoiceId == null) ...[
              for (final row in s['invoices'])
                button(
                  '${row["number"]} · ${vnd(row["outstanding"])}',
                  () => widget.open!(row['id']),
                ),
              if (bills > 0)
                button('Hóa đơn trước', () {
                  bills--;
                  unawaited(load());
                }),
              if ((bills + 1) * 25 < s['count'])
                button('Hóa đơn sau', () {
                  bills++;
                  unawaited(load());
                }),
            ],
            if (i != null && i.due > BigInt.zero) ...[
              button(paymentLabels['PAYMENT']!, () => start('PAYMENT')),
              if (s['deposit'] != '0')
                button(paymentLabels['ALLOCATION']!, () => select('deposit')),
            ],
            button(paymentLabels['DEPOSIT']!, () => start('DEPOSIT')),
            Wrap(
              spacing: PiBrand.gap,
              runSpacing: PiBrand.gap,
              children: [
                if (i != null)
                  button('Giao dịch hóa đơn', () => select('invoice')),
                button('Lịch sử bệnh nhân', () => select('all')),
                button('Các khoản cọc', () => select('deposit')),
                if (access.admin)
                  button('Nhật ký giao dịch', () => select('audit')),
              ],
            ),
            if (rows.isEmpty) const Text('Chưa có giao dịch.'),
            for (final row in rows) ...entry(row, access.admin),
            if (page > 0)
              button('Giao dịch trước', () {
                page--;
                unawaited(load());
              }),
            if (rows.length == 25)
              button('Giao dịch sau', () {
                page++;
                unawaited(load());
              }),
          ],
        ],
      ],
    );
  }
}
