import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../../../core/clinic_format.dart';
import '../../auth/auth_repository.dart';
import '../../auth/session.dart';
import '../../doctor_schedule/domain/schedule.dart' show keyDate;
import '../../patients/data/patient_api.dart';
import '../../patients/domain/patient.dart';
import '../../roles/roles.dart';
import '../data/repository.dart';
import '../domain/booking.dart';

enum _Step {
  patients,
  services,
  doctors,
  times,
  review,
  success,
  history,
  detail,
  filter,
}

class AppointmentScreen extends ConsumerWidget {
  const AppointmentScreen(this.path, {super.key});
  final String path;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value ?? Access.empty;
    final staff = path == '/appointments';
    if (staff && !access.staffAppointments) return const SizedBox.shrink();
    return _Flow(
      key: ValueKey((
        path,
        access.clinic?.id,
        access.role,
        ref.watch(sessionProvider).value?.email,
      )),
      clinic: staff ? access.clinic : null,
      canBook: !staff || access.writePatients,
      booking: path == '/book',
    );
  }
}

class _Flow extends ConsumerStatefulWidget {
  const _Flow({
    super.key,
    required this.clinic,
    required this.canBook,
    required this.booking,
  });
  final Membership? clinic;
  final bool canBook, booking;
  @override
  ConsumerState<_Flow> createState() => _FlowState();
}

class _FlowState extends ConsumerState<_Flow> with WidgetsBindingObserver {
  late _Step step;
  bool busy = false, more = false, past = false, denied = false;
  String? error, notice, submission, detailId;
  int generation = 0, page = 1;
  String search = '';
  Json? patient, filter;
  BookingService? service;
  BookingDoctor? doctor;
  Slot? slot;
  Appointment? record;
  late DateTime today, date;
  List<Json> rows = [];
  bool get staff => widget.clinic != null;
  AppointmentRepository get api =>
      ref.read(appointmentsProvider(widget.clinic?.id));
  String get title => switch (step) {
    _Step.patients || _Step.filter => 'Chọn hồ sơ bệnh nhân',
    _Step.services => 'Chọn dịch vụ',
    _Step.doctors => 'Chọn bác sĩ',
    _Step.times => 'Chọn ngày và giờ khám',
    _Step.review => 'Xác nhận thông tin đặt lịch',
    _Step.success => 'Đặt lịch thành công',
    _Step.history => staff ? 'Lịch hẹn' : 'Lịch hẹn của tôi',
    _Step.detail => 'Thông tin lịch hẹn',
  };
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    step = widget.booking ? _Step.patients : _Step.history;
    load();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed || busy || denied) return;
    if (step == _Step.success) {
      showDetail(record!.id);
    } else if (step == _Step.review) {
      // Keep the submission key if the previous response was lost.
      recheckReview();
    } else {
      load();
    }
  }

  Future<void> recheckReview() async {
    final ticket = ++generation;
    setState(() => busy = true);
    try {
      await api.get("/services?patientId=${patient!['id']}&pageSize=1");
    } catch (_) {
      if (mounted && ticket == generation) clearAccess();
      return;
    }
    if (mounted && ticket == generation) setState(() => busy = false);
  }

  void go(_Step next, {String? message}) {
    generation++;
    setState(() {
      step = next;
      search = '';
      page = 1;
      rows = [];
      error = null;
      notice = message;
      more = false;
      busy = false;
      denied = false;
      if (next != _Step.success) {
        record = null;
      } else {
        patient = null;
        service = null;
        doctor = null;
        filter = null;
      }
      if (next != _Step.review) {
        submission = null;
        slot = null;
      }
      if ([
        _Step.patients,
        _Step.services,
        _Step.doctors,
        _Step.history,
        _Step.filter,
      ].contains(next)) {
        doctor = null;
      }
      if ([
        _Step.patients,
        _Step.services,
        _Step.history,
        _Step.filter,
      ].contains(next)) {
        service = null;
      }
      if ([_Step.patients, _Step.history, _Step.filter].contains(next)) {
        patient = null;
      }
    });
    if (next != _Step.review && next != _Step.success) load();
  }

  void back() {
    if (busy && step == _Step.review) return;
    switch (step) {
      case _Step.review:
        go(_Step.times);
      case _Step.times:
        go(_Step.doctors);
      case _Step.doctors:
        go(_Step.services);
      case _Step.services:
        if (staff || !single) {
          go(_Step.patients);
        } else {
          context.go('/');
        }
      case _Step.detail || _Step.filter:
        go(_Step.history);
      case _Step.patients when staff:
        go(_Step.history);
      default:
        context.go('/');
    }
  }

  bool single = false;
  void clearAccess() {
    generation++;
    setState(() {
      busy = false;
      denied = true;
      rows = [];
      record = null;
      patient = null;
      service = null;
      doctor = null;
      slot = null;
      filter = null;
      detailId = null;
      submission = null;
      search = '';
      notice = null;
      step = staff ? _Step.history : _Step.patients;
      error = 'Bạn cần hồ sơ bệnh nhân được cấp quyền đặt lịch.';
    });
  }

  Future<void> load() async {
    final ticket = ++generation;
    setState(() {
      busy = true;
      error = null;
      rows = [];
      more = false;
    });
    try {
      final pid = patient?['id'];
      final paging = 'page=$page&pageSize=20';
      final query = Uri.encodeQueryComponent(search);
      Json result;
      switch (step) {
        case _Step.patients || _Step.filter:
          if (staff) {
            final data = await ref
                .read(patientRepositoryProvider(widget.clinic!.id))
                .list(search, page, false);
            result = {
              'items': [
                for (final p in data.items)
                  <String, dynamic>{
                    'id': p.id,
                    'fullName': p.name,
                    'patientCode': p.code,
                    'clinic': widget.clinic!.name,
                  },
              ],
              'hasMore': data.hasMore,
            };
          } else {
            result = await api.get('/patients?$paging');
          }
        case _Step.services:
          result = await api.get(
            '/services?patientId=$pid&search=$query&$paging',
          );
        case _Step.doctors:
          result = await api.get('/doctors?patientId=$pid&$paging');
        case _Step.times:
          result = await api.get(
            '/availability?patientId=$pid&doctorId=${doctor!.id}&serviceId=${service!.id}&date=${keyDate(date)}',
          );
        case _Step.history:
          result = await api.get(
            '?$paging&period=${past ? 'past' : 'upcoming'}${filter == null ? '' : '&patientId=${filter!['id']}'}',
          );
        case _Step.detail:
          result = await api.get('/detail/$detailId');
        default:
          return;
      }
      if (!mounted || ticket != generation) return;
      if (step == _Step.times && result['serviceVersion'] != service!.version) {
        changed();
        return;
      }
      if (step == _Step.detail) {
        record = Appointment(result);
      } else {
        rows = ((result['items'] ?? result['slots']) as List).cast<Json>();
        more = result['hasMore'] == true;
      }
      if (step == _Step.doctors) {
        today = date = DateTime.parse("${result['today']}T00:00:00Z");
      }
      if (step == _Step.patients && !staff && page == 1) {
        single = rows.length == 1 && !more;
        if (single) {
          patient = rows.single;
          go(_Step.services);
          return;
        }
      }
    } catch (e) {
      if (!mounted || ticket != generation) return;
      if (e == AuthFailure.forbidden ||
          e == AuthFailure.session ||
          e == AuthFailure.missing) {
        clearAccess();
        return;
      }
      if (step == _Step.times &&
          (e == AuthFailure.invalid || e == AuthFailure.conflict)) {
        changed();
        return;
      }
      error = 'Không thể tải dữ liệu. Vui lòng thử lại.';
    }
    if (mounted && generation == ticket) setState(() => busy = false);
  }

  void changed() => go(
    _Step.services,
    message: 'Thông tin đặt lịch đã thay đổi. Hãy chọn lại dịch vụ và kiểm tra thông tin.',
  );
  Future<void> submit() async {
    if (busy) return;
    final ticket = ++generation;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final result = await api.reserve({
        'patientId': patient!['id'],
        'serviceId': service!.id,
        'doctorId': doctor!.id,
        'start': slot!.start.toUtc().toIso8601String(),
        'serviceVersion': service!.version,
        'submissionId': submission ??= const Uuid().v4(),
      });
      if (!mounted || ticket != generation) return;
      record = result;
      go(_Step.success);
    } catch (e) {
      if (!mounted || ticket != generation) return;
      if (e == AuthFailure.forbidden || e == AuthFailure.session) {
        clearAccess();
        return;
      }
      if (e == AuthFailure.invalid) {
        changed();
        return;
      }
      if (e == AuthFailure.conflict) {
        go(
          _Step.times,
          message:
              'Khung giờ này không còn khả dụng. Vui lòng chọn khung giờ khác.',
        );
        return;
      }
      setState(() {
        busy = false;
        error =
            'Chưa nhận được kết quả. Nhấn đặt lịch để thử lại cùng yêu cầu.';
      });
    }
  }

  void showDetail(String id) {
    detailId = id;
    go(_Step.detail);
  }

  Widget button(String text, VoidCallback action) =>
      FilledButton(onPressed: busy ? null : action, child: Text(text));
  Widget tile(String name, String subtitle, VoidCallback tap) => Card(
    child: ListTile(
      title: Text(name),
      subtitle: Text(subtitle),
      trailing: const Icon(Icons.chevron_right),
      onTap: tap,
    ),
  );
  Widget get link => TextButton(
    onPressed: () => context.go('/personal'),
    child: const Text('Liên kết hồ sơ bệnh nhân'),
  );
  Widget get home => TextButton(
    onPressed: () => context.go('/'),
    child: const Text('Về trang chủ'),
  );
  List<Widget> content() {
    if (denied) {
      return [
        Text(staff ? 'Bạn không còn quyền truy cập.' : error!),
        if (!staff) link,
        home,
      ];
    }
    final result = <Widget>[
      if (patient != null)
        Text(
          "${patient!['fullName']} · ${patient!['patientCode']}\n${patient!['clinic']}",
          style: Theme.of(context).textTheme.titleMedium,
        ),
      if (service != null) Text('${service!.name} · ${service!.estimate}'),
      if (doctor != null) Text('Bác sĩ: ${doctor!.name}'),
      if (notice != null)
        Text(
          notice!,
          style: TextStyle(color: Theme.of(context).colorScheme.error),
        ),
      if (step == _Step.history) ...[
        if (staff && widget.canBook)
          button('Tạo lịch hẹn', () => go(_Step.patients)),
        SegmentedButton<bool>(
          segments: const [
            ButtonSegment(value: false, label: Text('Sắp tới')),
            ButtonSegment(value: true, label: Text('Đã qua')),
          ],
          selected: {past},
          onSelectionChanged: (v) {
            past = v.first;
            page = 1;
            load();
          },
        ),
        if (!staff)
          TextButton(
            onPressed: () => go(_Step.filter),
            child: Text(filter?['fullName'] ?? 'Tất cả bệnh nhân'),
          ),
      ],
      if (step == _Step.services || (staff && step == _Step.patients))
        TextField(
          key: ValueKey(step),
          decoration: InputDecoration(
            labelText: step == _Step.services
                ? 'Tìm dịch vụ'
                : 'Tên hoặc mã bệnh nhân',
            prefixIcon: const Icon(Icons.search),
          ),
          onChanged: (s) {
            search = s;
            page = 1;
            load();
          },
        ),
      if (step == _Step.filter)
        TextButton(
          onPressed: () {
            filter = null;
            go(_Step.history);
          },
          child: const Text('Tất cả bệnh nhân'),
        ),
      if (step == _Step.times) ...[
        const Text('Giờ Việt Nam · Chỉ hiển thị giờ còn trống'),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            IconButton(
              tooltip: 'Ngày trước',
              onPressed: date == today
                  ? null
                  : () {
                      date = date.subtract(const Duration(days: 1));
                      load();
                    },
              icon: const Icon(Icons.chevron_left),
            ),
            TextButton(
              onPressed: () async {
                final selected = await showDatePicker(
                  context: context,
                  initialDate: date,
                  firstDate: today,
                  lastDate: today.add(const Duration(days: 30)),
                  currentDate: today,
                );
                if (mounted && selected != null) {
                  date = DateTime.utc(
                    selected.year,
                    selected.month,
                    selected.day,
                  );
                  load();
                }
              },
              child: Text(displayDate(keyDate(date))),
            ),
            IconButton(
              tooltip: 'Ngày sau',
              onPressed: date.difference(today).inDays >= 30
                  ? null
                  : () {
                      date = date.add(const Duration(days: 1));
                      load();
                    },
              icon: const Icon(Icons.chevron_right),
            ),
          ],
        ),
      ],
      if (busy) const LinearProgressIndicator(),
      if (error != null) ...[
        Text(error!),
        if (step != _Step.review) button('Thử lại', load),
      ],
    ];
    if (step == _Step.review) {
      return [
        ...result,
        Text(slot!.label),
        const Text(
          'Lịch hẹn sẽ chờ phòng khám xác nhận. Giá ước tính không phải số tiền phải trả.',
        ),
        button('Đặt lịch khám', submit),
      ];
    }
    if (busy || error != null) return result;
    if (record != null) {
      final a = record!;
      return [
        ...result,
        Text(a.code, style: Theme.of(context).textTheme.headlineSmall),
        Text(a.status.label),
        Text(a.clinic),
        Text(a.patient),
        Text(a.service),
        Text('Bác sĩ: ${a.doctor}'),
        Text(a.slot.label),
        Text('${a.duration} phút · Ước tính ${formatVnd(a.price)}'),
        const Text('Giá ước tính không phải số tiền phải trả.'),
        Text(
          'Ngày đặt: ${formatClinicDate(a.created)} · ${clinicTime(a.created)}',
        ),
        if (step == _Step.success)
          button('Xem lịch hẹn', () => showDetail(a.id)),
        home,
      ];
    }
    if (rows.isEmpty) {
      if (!staff && step == _Step.patients) {
        return [
          ...result,
          const Text('Bạn cần hồ sơ bệnh nhân được cấp quyền đặt lịch.'),
          link,
        ];
      }
      result.add(
        Text(switch (step) {
          _Step.times => 'Không có khung giờ khả dụng',
          _Step.history => 'Không có lịch hẹn',
          _Step.services => 'Không có dịch vụ phù hợp',
          _Step.doctors => 'Không có bác sĩ phù hợp',
          _ => 'Không tìm thấy bệnh nhân',
        }),
      );
    }
    if (step == _Step.times) {
      result.add(
        Wrap(
          spacing: 8,
          children: [
            for (final s in rows.map(Slot.new))
              ActionChip(
                label: Text(clinicTime(s.start)),
                onPressed: () {
                  slot = s;
                  go(_Step.review);
                },
              ),
          ],
        ),
      );
    } else {
      for (final row in rows) {
        switch (step) {
          case _Step.patients || _Step.filter:
            result.add(
              tile(
                row['fullName'],
                "${row['patientCode']} · ${row['clinic']}",
                () {
                  if (step == _Step.filter) {
                    filter = row;
                    go(_Step.history);
                  } else {
                    patient = row;
                    go(_Step.services);
                  }
                },
              ),
            );
          case _Step.services:
            final s = BookingService(row);
            result.add(
              tile(s.name, '${s.code} · ${s.estimate}', () {
                service = s;
                go(_Step.doctors);
              }),
            );
          case _Step.doctors:
            final d = BookingDoctor(row);
            result.add(
              tile(d.name, 'Bác sĩ', () {
                doctor = d;
                go(_Step.times);
              }),
            );
          case _Step.history:
            final a = Appointment(row);
            result.add(
              tile(
                '${a.code} · ${a.patient}',
                '${a.slot.label}\n${a.service} · ${a.doctor}\n${a.status.label}',
                () => showDetail(a.id),
              ),
            );
          default:
            break;
        }
      }
    }
    if (more || page > 1) {
      result.add(
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            if (page > 1)
              button('Trang trước', () {
                page--;
                load();
              }),
            Text('Trang $page'),
            if (more)
              button('Trang sau', () {
                page++;
                load();
              }),
          ],
        ),
      );
    }
    return result;
  }

  @override
  Widget build(BuildContext context) {
    ref.watch(appointmentsProvider(widget.clinic?.id));
    final refreshable =
        step != _Step.review && step != _Step.success && !denied;
    final body = SingleChildScrollView(
      key: ValueKey((step, page)),
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 12,
        children: content(),
      ),
    );
    return Scaffold(
      appBar: AppBar(
        leading: BackButton(onPressed: back),
        title: Text(
          title,
          maxLines: 2,
          style: Theme.of(context).textTheme.titleMedium,
        ),
        actions: [
          if (refreshable)
            IconButton(
              tooltip: 'Làm mới',
              onPressed: load,
              icon: const Icon(Icons.refresh),
            ),
        ],
      ),
      body: SafeArea(
        child: refreshable
            ? RefreshIndicator(onRefresh: load, child: body)
            : body,
      ),
    );
  }
}
