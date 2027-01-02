import 'package:pi_dental_clinic/brand/layout.dart';
import 'package:pi_dental_clinic/brand/select.dart';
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

import 'management.dart';
import 'daily.dart';
import '../domain/daily.dart';

enum _Step {
  timeline,
  arrivals,
  doctorFilter,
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
  bool dashboard = false, returnDaily = false;
  DailySelection selection = DailySelection();
  void openDaily() {
    generation++;
    setState(() {
      dashboard = true;
      returnDaily = false;
      busy = false;
      rows = [];
      record = null;
    });
  }

  void leaveDaily(VoidCallback next) {
    setState(() {
      dashboard = false;
      returnDaily = true;
    });
    next();
  }

  Appointment? original;
  String? statusFilter, doctorFilter, doctorLabel, from, to;
  String code = '';
  bool registering = false;
  final Map<String, String> retryKeys = {};
  Future<void> perform(
    String path,
    Json data,
    String title,
    String message, {
    bool reason = false,
    bool arrival = false,
  }) async {
    if (busy) return;
    final before = generation;
    final chosen = await confirmChange(context, title, message, reason);
    if (chosen == null || !mounted || generation != before || busy) return;
    if (chosen.isNotEmpty) data['reason'] = chosen;
    final key = '$path$data';
    data['submissionId'] = retryKeys.putIfAbsent(key, () => const Uuid().v4());
    final ticket = ++generation;
    setState(() => busy = true);
    try {
      final result = await api.post(path, data);
      if (!mounted || ticket != generation) return;
      retryKeys.remove(key);
      if (result['appointmentId'] != null) {
        registering = false;
        detailId = result['appointmentId'];
        go(
          _Step.detail,
          message: 'Đã có lịch hẹn hôm nay. Vui lòng kiểm tra thông tin trước khi tiếp nhận.',
        );
      } else if (arrival) {
        go(
          _Step.arrivals,
          message: result['arrivalCode'] == null
              ? 'Đã hủy tiếp nhận.'
              : "Đã tiếp nhận ${result['arrivalCode']}",
        );
      } else {
        go(_Step.detail, message: 'Đã cập nhật lịch hẹn.');
      }
    } catch (e) {
      if (!mounted || ticket != generation) return;
      if ([
        AuthFailure.forbidden,
        AuthFailure.session,
        AuthFailure.missing,
      ].contains(e)) {
        clearAccess();
        return;
      }
      if (original != null && e == AuthFailure.conflict) {
        final previous = original!;
        try {
          final current = Appointment(await api.get('/detail/${previous.id}'));
          if (!mounted || ticket != generation) return;
          if (current.version == previous.version &&
              current.actions.contains(AppointmentAction.move)) {
            go(
              _Step.times,
              message: 'Khung giờ này không còn khả dụng. Lịch cũ được giữ nguyên. Vui lòng chọn giờ khác.',
            );
            return;
          }
        } catch (_) {
          if (!mounted || ticket != generation) return;
        }
      }
      go(
        arrival ? _Step.arrivals : _Step.detail,
        message: e == AuthFailure.conflict
            ? (arrival
                  ? 'Bệnh nhân đã được tiếp nhận hoặc thông tin đã thay đổi. Kiểm tra danh sách chờ.'
                  : 'Lịch hẹn đã thay đổi hoặc thao tác không còn hợp lệ. Kiểm tra danh sách chờ và lượt đang khám.')
            : 'Chưa xác nhận được kết quả. Vui lòng kiểm tra dữ liệu mới nhất.',
      );
    }
  }

  void act(Appointment a, AppointmentAction k) {
    if (k == AppointmentAction.move && original == null) {
      original = a;
      go(_Step.doctors);
      return;
    }
    final move = k == AppointmentAction.move;
    perform(
      '${a.id}/${k.path}',
      {
        'version': a.version,
        if (move) ...{
          'doctorId': doctor!.id,
          'start': slot!.start.toUtc().toIso8601String(),
        },
      },
      k.label,
      move
          ? 'Từ ${a.doctor} · ${a.slot.label}\nSang ${doctor!.name} · ${slot!.label}\nLịch hẹn sẽ chờ phòng khám xác nhận lại.'
          : k == AppointmentAction.cancel
          ? 'Lịch hẹn sẽ bị hủy, khung giờ sẽ được giải phóng. Lịch sử vẫn được giữ lại.'
          : '${a.code} · ${a.patient}\n${a.slot.label}',
      reason: staff && k.needsReason,
    );
  }

  List<Widget> management(Appointment a) => [
    for (final event in a.actual) Text('${event.label} · ${stamp(event.time)}'),
    if (!staff &&
        a.cutoff != null &&
        [
          AppointmentStatus.pending,
          AppointmentStatus.confirmed,
        ].contains(a.status)) ...[
      Text('Hủy hoặc đổi lịch trước giờ hẹn ít nhất ${a.cutoff} phút.'),
      if (!a.actions.contains(AppointmentAction.cancel) ||
          !a.actions.contains(AppointmentAction.move))
        const Text(
          'Nếu không thể tự hủy hoặc đổi lịch, vui lòng liên hệ phòng khám.',
        ),
    ],
    for (final k in a.actions)
      if (staff
          ? (widget.canBook ? !k.doctor : k.doctor)
          : (k == AppointmentAction.move || k == AppointmentAction.cancel))
        button(k.label, () => act(a, k)),
    button('Lịch sử lịch hẹn', () => go(_Step.timeline)),
  ];
  List<Widget> filters() => [
    piExpansion(
      title: const Text('Tìm và lọc lịch hẹn'),
      children: [
        TextFormField(
          initialValue: code,
          decoration: const InputDecoration(labelText: 'Mã lịch hẹn'),
          onChanged: (v) {
            code = v.trim();
            page = 1;
            load();
          },
        ),
        piSelectField<String>(
          initialValue: statusFilter ?? '',
          decoration: const InputDecoration(labelText: 'Trạng thái'),
          items: [
            const DropdownMenuItem(value: '', child: Text('Tất cả trạng thái')),
            for (final s in AppointmentStatus.values)
              DropdownMenuItem(value: s.code, child: Text(s.label)),
          ],
          onChanged: (v) {
            statusFilter = v;
            page = 1;
            load();
          },
        ),
        if (staff && widget.canBook)
          TextButton(
            onPressed: () => go(_Step.doctorFilter),
            child: Text(doctorLabel ?? 'Tất cả bác sĩ'),
          ),
        TextButton(
          onPressed: () async {
            final selected = await showDateRangePicker(
              context: context,
              firstDate: DateTime(2000),
              lastDate: DateTime(2100),
            );
            if (!mounted || selected == null) return;
            from = keyDate(selected.start);
            to = keyDate(selected.end);
            page = 1;
            load();
          },
          child: Text(from == null ? 'Khoảng ngày' : '$from – $to'),
        ),
        if (from != null)
          TextButton(
            onPressed: () {
              from = to = null;
              page = 1;
              load();
            },
            child: const Text('Xóa khoảng ngày'),
          ),
      ],
    ),
  ];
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
  String get title => original != null
      ? 'Đổi lịch hẹn'
      : switch (step) {
          _Step.timeline => 'Lịch sử lịch hẹn',
          _Step.arrivals => 'Tiếp nhận bệnh nhân',
          _Step.doctorFilter => 'Lọc theo bác sĩ',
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
    if (dashboard || state != AppLifecycleState.resumed || busy || denied) {
      return;
    }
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
      if (original != null) {
        await api.get('/${original!.id}/reschedule-doctors?pageSize=1');
      } else {
        await api.get("/services?patientId=${patient!['id']}&pageSize=1");
      }
    } catch (_) {
      if (mounted && ticket == generation) clearAccess();
      return;
    }
    if (mounted && ticket == generation) setState(() => busy = false);
  }

  void go(_Step next, {String? message}) {
    generation++;
    setState(() {
      if (![_Step.times, _Step.review, _Step.doctors].contains(next)) {
        original = null;
        if (next == _Step.detail) doctor = null;
      }
      if (next != _Step.patients) registering = false;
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
    if (returnDaily && next == _Step.history) {
      openDaily();
      return;
    }
    if (next != _Step.review && next != _Step.success) load();
  }

  void back() {
    if (returnDaily &&
        [_Step.detail, _Step.arrivals, _Step.success].contains(step)) {
      openDaily();
      return;
    }
    if (busy && step == _Step.review) return;
    switch (step) {
      case _Step.timeline:
        go(_Step.detail);
      case _Step.arrivals || _Step.doctorFilter:
        go(_Step.history);
      case _Step.review:
        go(_Step.times);
      case _Step.times:
        go(_Step.doctors);
      case _Step.doctors:
        go(original != null ? _Step.detail : _Step.services);
      case _Step.services:
        if (staff || !single) {
          go(_Step.patients);
        } else {
          context.go('/');
        }
      case _Step.detail || _Step.filter:
        go(_Step.history);
      case _Step.patients when staff:
        go(registering ? _Step.arrivals : _Step.history);
      default:
        context.go('/');
    }
  }

  bool single = false;
  void clearAccess() {
    dashboard = returnDaily = false;
    selection = DailySelection();
    generation++;
    setState(() {
      busy = false;
      denied = true;
      original = null;
      retryKeys.clear();
      registering = false;
      code = '';
      doctorFilter = doctorLabel = null;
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
        case _Step.timeline:
          result = await api.get('/$detailId/history?$paging');
        case _Step.arrivals:
          result = await api.get('/walk-ins?$paging');
        case _Step.doctorFilter:
          result = await api.get('/filter-doctors?$paging');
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
          result = original != null
              ? await api.get('/$detailId/reschedule-doctors?$paging')
              : await api.get('/doctors?patientId=$pid&$paging');
        case _Step.times:
          result = original != null
              ? await api.get(
                  '/$detailId/reschedule-availability?doctorId=${doctor!.id}&date=${keyDate(date)}',
                )
              : await api.get(
                  '/availability?patientId=$pid&doctorId=${doctor!.id}&serviceId=${service!.id}&date=${keyDate(date)}',
                );
        case _Step.history:
          result = await api.get(
            '?$paging${code.isEmpty ? '' : '&code=${Uri.encodeQueryComponent(code)}'}${(statusFilter ?? '').isEmpty ? '' : '&status=$statusFilter'}${doctorFilter == null ? '' : '&doctorId=$doctorFilter'}${from == null ? '' : '&from=$from&to=$to'}&period=${past ? 'past' : 'upcoming'}${filter == null ? '' : '&patientId=${filter!['id']}'}',
          );
        case _Step.detail:
          result = await api.get('/detail/$detailId');
        default:
          return;
      }
      if (!mounted || ticket != generation) return;
      if (step == _Step.times &&
          original == null &&
          result['serviceVersion'] != service!.version) {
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
        if (original != null) {
          go(
            _Step.detail,
            message: 'Không thể đổi lịch. Vui lòng kiểm tra lại.',
          );
        } else {
          changed();
        }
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
  Widget tile(String name, String subtitle, VoidCallback tap) => piCard(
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
      if (original case final a?) ...[
        Text('${a.code} · ${a.patient}'),
        Text('${a.service} · ${a.duration} phút · ${formatVnd(a.price)}'),
        Text('Lịch cũ: ${a.doctor} · ${a.slot.label}'),
      ],
      if (step == _Step.arrivals)
        button('Chọn bệnh nhân', () {
          registering = true;
          go(_Step.patients);
        }),
      if (step == _Step.doctorFilter)
        button('Tất cả bác sĩ', () {
          doctorFilter = doctorLabel = null;
          go(_Step.history);
        }),
      if (patient != null)
        Text(
          "${patient!['fullName']} · ${patient!['patientCode']}\n${patient!['clinic']}",
          style: Theme.of(context).textTheme.titleMedium,
        ),
      if (service != null) Text('${service!.name} · ${service!.estimate}'),
      if (doctor != null) Text('Bác sĩ: ${doctor!.name}'),
      if (notice != null)
        Text(notice!, style: Theme.of(context).textTheme.titleSmall),
      if (step == _Step.history) ...[
        if (staff)
          button(
            widget.canBook ? 'Lịch khám hôm nay' : 'Lịch khám của tôi',
            openDaily,
          ),
        if (staff && widget.canBook)
          button('Tạo lịch hẹn', () => go(_Step.patients)),
        if (staff && widget.canBook)
          button('Tiếp nhận bệnh nhân', () => go(_Step.arrivals)),
        ...filters(),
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
        if (!staff || widget.canBook)
          TextButton(
            onPressed: () => go(_Step.filter),
            child: Text(filter?['fullName'] ?? 'Tất cả bệnh nhân'),
          ),
      ],
      if (step == _Step.services ||
          (staff && (step == _Step.patients || step == _Step.filter)))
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
          spacing: PiBrand.gap,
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
        if (original == null)
          button('Đặt lịch khám', submit)
        else
          button(
            'Xác nhận đổi lịch',
            () => act(original!, AppointmentAction.move),
          ),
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
        if (step == _Step.detail) ...management(a),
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
          _Step.arrivals => 'Chưa có lượt tiếp nhận',
          _Step.timeline => 'Chưa có lịch sử',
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
          spacing: PiBrand.gap,
          runSpacing: PiBrand.gap,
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
          case _Step.timeline:
            final event = AppointmentEvent(row);
            result.add(
              ListTile(
                title: Text(event.label),
                subtitle: Text(
                  [
                    stamp(event.time),
                    ?event.change,
                    ?reasons[row['reason']],
                  ].join('\n'),
                ),
              ),
            );
          case _Step.arrivals:
            final waiting = ['WAITING', 'ASSIGNED'].contains(row['status']);
            result.add(
              piCard(
                child: PiColumn(
                  children: [
                    ListTile(
                      title: Text(
                        "${row['arrivalCode']} · ${row['patient']['fullName']}",
                      ),
                      subtitle: Text(
                        "${stamp(DateTime.parse(row['arrivedAt']))} · ${operationalLabel(row['status'])}",
                      ),
                    ),
                    if (waiting)
                      button(
                        'Hủy tiếp nhận',
                        () => perform(
                          "walk-ins/${row['id']}/void",
                          {
                            if (row['version'] != null)
                              'version': row['version'],
                          },
                          'Hủy tiếp nhận',
                          row['arrivalCode'],
                          reason: true,
                          arrival: true,
                        ),
                      ),
                  ],
                ),
              ),
            );
          case _Step.doctorFilter:
            result.add(
              tile(row['name'], 'Bác sĩ', () {
                doctorFilter = row['id'];
                doctorLabel = row['name'];
                go(_Step.history);
              }),
            );
          case _Step.patients || _Step.filter:
            result.add(
              tile(
                row['fullName'],
                "${row['patientCode']} · ${row['clinic']}",
                () {
                  if (registering) {
                    perform(
                      'walk-ins',
                      {'patientId': row['id']},
                      'Tiếp nhận bệnh nhân',
                      "${row['fullName']} · ${row['patientCode']}",
                      arrival: true,
                    );
                  } else if (step == _Step.filter) {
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
          spacing: PiBrand.gap,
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
    if (dashboard) {
      return DailyDashboard(
        api: api,
        selection: selection,
        desk: widget.canBook,
        onExit: () {
          setState(() => dashboard = false);
          go(_Step.history);
        },
        onBook: () => leaveDaily(() => go(_Step.patients)),
        onRegister: () => leaveDaily(() => go(_Step.arrivals)),
        onDetail: (id) => leaveDaily(() => showDetail(id)),
        onDenied: clearAccess,
      );
    }
    final refreshable =
        step != _Step.review && step != _Step.success && !denied;
    final body = PiScrollView(
      key: ValueKey((step, page)),
      physics: const AlwaysScrollableScrollPhysics(),
      child: PiColumn(
        crossAxisAlignment: CrossAxisAlignment.stretch,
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
