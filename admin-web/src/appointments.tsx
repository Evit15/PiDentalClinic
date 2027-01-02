import { Select } from "./select";
import { Feedback } from "./brand";
import { Clinical, type RecordView } from "./clinical";
import type { Service } from "./dental-controls";
import { useEffect, useRef, useState } from "react";
import { request } from "./api";
import type { WorkspaceProps } from "./workspace";
import type { Data } from "./domain";

const statuses: Record<string, string> = {
  PENDING: "Chờ xác nhận",
  CONFIRMED: "Đã xác nhận",
  CHECKED_IN: "Đã đến",
  IN_PROGRESS: "Đang khám",
  COMPLETED: "Hoàn tất",
  CANCELLED: "Đã hủy",
  REJECTED: "Đã từ chối",
  NO_SHOW: "Vắng mặt",
  WAITING: "Đang chờ",
  ASSIGNED: "Đã phân công",
  VOIDED: "Đã hủy lượt",
};
const verbs: Record<string, string> = {
  CONFIRM: "Xác nhận hẹn",
  CANCEL: "Hủy hẹn",
  REJECT: "Từ chối",
  RESCHEDULE: "Đổi lịch",
  CHECK_IN: "Tiếp nhận",
  START: "Bắt đầu khám",
  COMPLETE: "Hoàn tất khám",
  MARK_NO_SHOW: "Đánh dấu vắng",
  ASSIGN: "Phân công",
  REASSIGN: "Đổi bác sĩ",
  UNASSIGN: "Bỏ phân công",
  VOID: "Hủy lượt",
};
const reasons = {
  DOCTOR_UNAVAILABLE: "Bác sĩ bận",
  CLINIC_UNAVAILABLE: "Phòng khám bận",
  PATIENT_REQUEST: "Bệnh nhân yêu cầu",
  SERVICE_UNAVAILABLE: "Dịch vụ không khả dụng",
  OTHER: "Khác",
};
const zone = "Asia/Ho_Chi_Minh";
const day = (d = new Date()) =>
  d.toLocaleDateString("sv-SE", { timeZone: zone });
const stamp = (s?: string) =>
  s
    ? new Date(s).toLocaleString("vi-VN", {
        timeZone: zone,
        dateStyle: "short",
        timeStyle: "short",
      })
    : "";
type Choice = {
  id: string;
  name: string;
  fullName?: string;
  patientCode?: string;
  estimatedPrice?: string;
  estimatedDurationMinutes?: number;
  waiting?: number;
  busy?: boolean;
};
type Page<T> = { items: T[]; hasMore: boolean };
type Visit = {
  clinicalStatus?: string;
  id: string;
  version: number;
  status: string;
  allowedActions: string[];
  doctorId?: string;
  doctorName?: string;
  doctor?: string;
  appointmentCode?: string;
  code?: string;
  arrivalCode?: string;
  patient: string | { fullName: string; patientCode: string };
  start?: string;
  end?: string;
  arrivedAt?: string;
  startedAt?: string;
  completedAt?: string;
  source: string;
  service?: string;
  serviceName?: string;
  estimatedPrice?: string;
  waitingSeconds?: number;
  carryOver?: boolean;
  actual?: Event[];
};
type Event = {
  action: string;
  occurredAt: string;
  status?: string;
  reason?: keyof typeof reasons;
  oldStart?: string;
  newStart?: string;
  oldDoctor?: string;
  newDoctor?: string;
  actorId?: string;
  appointmentId?: string;
};
type Daily = {
  items: Visit[];
  doctors: Choice[];
  waiting: string[];
  current: string[];
  summary: {
    appointments: { total: number };
    walkIns: { total: number };
    waiting: number;
    current: number;
    completed: number;
  };
};
type Slots = {
  slots: { start: string; end: string }[];
  serviceVersion: number;
};
const api = <T,>(path: string, data: Data = {}) =>
  request<T>("appointments/" + path, data);
const walk = (v: Visit) => v.source === "WALK_IN";
const path = (v: Visit) => (walk(v) ? "walk-ins/" : "") + v.id;
const patientName = (v: Visit) =>
  typeof v.patient === "string"
    ? v.patient
    : v.patient.fullName + " · " + v.patient.patientCode;
async function choices(route: string, data: Data = {}) {
  const rows: Choice[] = [];
  for (let page = 1; ; page++) {
    const result = await api<Page<Choice>>(route, {
      ...data,
      page,
      pageSize: 50,
    });
    rows.push(...result.items);
    if (!result.hasMore) return rows;
  }
}
function Options({ rows }: { rows: Choice[] }) {
  return (
    <>
      <option value="">Chọn…</option>
      {rows.map((x) => (
        <option key={x.id} value={x.id}>
          {x.name}
          {x.estimatedPrice != null &&
            " · " +
              x.estimatedDurationMinutes +
              " phút · " +
              x.estimatedPrice +
              " ₫"}
          {x.waiting != null &&
            " · Chờ " + x.waiting + (x.busy ? " · Bận" : "")}
        </option>
      ))}
    </>
  );
}
function Pager({
  page,
  more,
  load,
}: {
  page: number;
  more: boolean;
  load: (p: number) => void;
}) {
  return (
    <div className="inline">
      <button disabled={page === 1} onClick={() => load(page - 1)}>
        Trước
      </button>
      Trang {page}
      <button disabled={!more} onClick={() => load(page + 1)}>
        Sau
      </button>
    </div>
  );
}

export function Appointments({
  destination,
  roles,
  expired,
  savingChange,
  dirtyChange,
}: WorkspaceProps) {
  const admin = roles.includes("ADMIN"),
    desk = admin || roles.includes("RECEPTIONIST");
  const [mode, setMode] = useState("Ngày"),
    [date, setDate] = useState(day()),
    [filter, setFilter] = useState<Data>({});
  const [rows, setRows] = useState<Page<Visit>>(),
    [daily, setDaily] = useState<Daily>(),
    [tab, setTab] = useState("Tất cả"),
    [page, setPage] = useState(1);
  const [selected, select] = useState<Visit>(),
    [action, setAction] = useState(""),
    [events, setEvents] = useState<
      Page<Event> & { arrivedAt?: string; reason?: keyof typeof reasons }
    >(),
    [historyPage, setHistoryPage] = useState(1);
  const [patients, setPatients] = useState<Page<Choice>>(),
    [person, setPerson] = useState<Choice>(),
    [services, setServices] = useState<Choice[]>([]),
    [doctors, setDoctors] = useState<Choice[]>([]),
    [filters, setFilters] = useState<Choice[]>([]);
  const [slots, setSlots] = useState<Slots>(),
    [selection, setSelection] = useState<Data>({}),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [record, open] = useState<RecordView>(),
    [catalog, setCatalog] = useState<Service[]>([]);
  const lock = useRef(false),
    intent = useRef({ key: "", id: "" });
  async function run(job: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    savingChange(true);
    setError("");
    setMessage("");
    try {
      await job();
    } catch (e) {
      if (e === 401 || e === 403) expired(e === 403);
      else
        setError(
          e === 409
            ? "Dữ liệu đã thay đổi hoặc chưa đủ điều kiện. Tải lại và kiểm tra hồ sơ khám."
            : e === 400 || e === 422
              ? record
                ? "Kiểm tra trường bắt buộc, trạng thái dị ứng, răng và mặt răng."
                : "Kiểm tra ngày, bộ lọc và giới hạn 500 lượt, 100 bác sĩ."
              : "Không thể xử lý. Kiểm tra kết quả trước khi thử lại.",
        );
    } finally {
      lock.current = false;
      setBusy(false);
      savingChange(false);
    }
  }
  function reset() {
    select(undefined);
    setAction("");
    setPerson(undefined);
    setPatients(undefined);
    setSlots(undefined);
    setEvents(undefined);
    dirtyChange(false);
  }
  async function load(next = mode, p = 1, d = date, q = filter) {
    reset();
    setDaily(undefined);
    setRows(undefined);
    setMode(next);
    setPage(p);
    setDate(d);
    setFilter(q);
    if (next === "Trong ngày") {
      setDaily(await api<Daily>("daily", { date: d, ...q }));
      return;
    }
    if (next === "Nhật ký") {
      await history("audit", p);
      return;
    }
    if (next === "Khách đến") {
      setRows(await api<Page<Visit>>("walk-ins/list", { page: p }));
      return;
    }
    if (next === "Đặt lịch" || next === "Đến trực tiếp") {
      setPatients(
        await request<Page<Choice>>("patients/list", { page: p, ...q }),
      );
      return;
    }
    const to = day(
      new Date(
        Date.parse(d + "T00:00:00Z") + (next === "Tuần" ? 6 : 0) * 86400000,
      ),
    );
    setRows(await api<Page<Visit>>("list", { from: d, to, page: p, ...q }));
  }
  useEffect(() => {
    void run(async () => {
      if (destination?.kind === "assigned") {
        const result = await api<Daily>("daily", {
          date: destination.date,
          view: "doctor",
        });
        const item = result.items.find(
          (x) => walk(x) && x.id === destination.resourceId,
        );
        if (!item) throw 404;
        setDaily(result);
        setMode("Trong ngày");
        setDate(destination.date);
        setFilter({ view: "doctor" });
        select(item);
      } else if (destination) {
        const item = await api<Visit>(destination.resourceId + "/detail");
        setDate(day(new Date(item.start!)));
        select(item);
      } else await load();
      if (desk) setFilters(await choices("filter-doctors"));
    });
  }, []);
  async function history(route: string, p = 1) {
    setEvents(await api<Page<Event>>(route, { page: p }));
    setHistoryPage(p);
  }
  async function detail(v: Visit) {
    reset();
    select(
      walk(v)
        ? v
        : {
            ...(await api<Visit>(v.id + "/detail")),
            clinicalStatus: v.clinicalStatus,
          },
    );
  }
  async function save(route: string, data: Data) {
    const key = JSON.stringify([route, data]);
    if (intent.current.key !== key)
      intent.current = { key, id: crypto.randomUUID() };
    const result = await api<{
      appointmentId?: string;
      appointmentCode?: string;
      arrivalCode?: string;
    }>(route, { ...data, submissionId: intent.current.id });
    intent.current.key = "";
    if (result.appointmentId) {
      reset();
      select(await api<Visit>(result.appointmentId + "/detail"));
      setMessage("Đã có lịch hẹn. Vui lòng tiếp nhận theo lịch.");
      return;
    }
    setMessage(
      "Đã lưu " + (result.appointmentCode || result.arrivalCode || ""),
    );
    if (route === "create")
      await load("Ngày", 1, day(new Date(String(data.start))), {});
    else if (route === "walk-ins/create")
      await load("Trong ngày", 1, day(), {});
    else await load(mode, page);
  }
  function card(v: Visit) {
    return (
      <article key={path(v)}>
        <strong>
          {v.appointmentCode || v.code || v.arrivalCode} · {patientName(v)}
        </strong>
        <p>
          {stamp(v.start || v.arrivedAt)} {v.end && " – " + stamp(v.end)} ·{" "}
          {statuses[v.status]} {v.carryOver && "· Từ ngày trước"}
        </p>
        <p>
          {v.doctorName || v.doctor || "Chưa phân công"} ·{" "}
          {v.serviceName || v.service || "Đến trực tiếp"}{" "}
          {v.estimatedPrice && v.estimatedPrice + " ₫"}
        </p>
        {v.waitingSeconds != null && (
          <p>Chờ {Math.floor(v.waitingSeconds / 60)} phút</p>
        )}
        {selected === v ? (
          <>
            {[v.arrivedAt, v.startedAt, v.completedAt]
              .filter(Boolean)
              .map((s, i) => (
                <p key={i}>{stamp(s)}</p>
              ))}
            {v.actual?.map((x) => (
              <p key={x.action}>
                {x.action} · {stamp(x.occurredAt)}
              </p>
            ))}
          </>
        ) : (
          <button onClick={() => run(() => detail(v))}>
            Chi tiết {v.appointmentCode || v.code || v.arrivalCode}
          </button>
        )}
      </article>
    );
  }
  if (record && selected)
    return (
      <section className="workspace">
        <p role="alert">{error}</p>
        <fieldset disabled={busy}>
          <Clinical
            initial={record}
            patient={patientName(selected)}
            services={catalog}
            run={run}
            dirtyChange={dirtyChange}
            back={() => {
              open(undefined);
              void run(() => load(mode, page));
            }}
          />
        </fieldset>
      </section>
    );
  const queue =
    daily &&
    (tab === "Tất cả"
      ? daily.items
      : (tab === "Đang chờ" ? daily.waiting : daily.current).map((key) =>
          daily.items.find((v) => v.source + ":" + v.id === key)!,
        ));
  const moving = action === "RESCHEDULE";
  const choosing = !!person || moving;
  return (
    <section className="workspace">
      <h2>Lịch hẹn</h2>
      <Feedback>{message}</Feedback>
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={busy}>
        <div className="inline">
          {[
            "Ngày",
            "Tuần",
            "Trong ngày",
            ...(desk ? ["Đặt lịch", "Đến trực tiếp", "Khách đến"] : []),
            ...(admin ? ["Nhật ký"] : []),
          ].map((m) => (
            <button
              key={m}
              className={m === "Đặt lịch" ? "primary" : undefined}
              aria-pressed={mode === m}
              onClick={() => {
                if ((choosing || action) && !confirm("Bỏ lựa chọn hiện tại?"))
                  return;
                setTab("Tất cả");
                void run(() => load(m, 1, date, {}));
              }}
            >
              {m}
            </button>
          ))}
        </div>
        {selected || person ? (
          <button
            className="secondary"
            onClick={() => run(() => load(mode, page))}
          >
            Quay lại danh sách
          </button>
        ) : (
          <>
            {["Ngày", "Tuần", "Trong ngày"].includes(mode) && (
              <form
                className="inline"
                key={mode + date + JSON.stringify(filter)}
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget),
                    d = String(data.get("date"));
                  data.delete("date");
                  if (data.get("view") === "doctor") data.delete("doctorId");
                  void run(() =>
                    load(
                      mode,
                      1,
                      d,
                      Object.fromEntries([...data].filter(([, v]) => v)),
                    ),
                  );
                }}
              >
                <label>
                  Ngày bắt đầu
                  <input name="date" type="date" defaultValue={date} required />
                </label>
                {desk && (
                  <label>
                    Bác sĩ
                    <Select
                      name="doctorId"
                      defaultValue={String(filter.doctorId || "")}
                    >
                      <Options rows={filters} />
                    </Select>
                  </label>
                )}
                <label>
                  Trạng thái
                  <Select
                    name="status"
                    defaultValue={String(filter.status || "")}
                  >
                    <option value="">Tất cả</option>
                    {Object.entries(statuses)
                      .slice(0, mode === "Trong ngày" ? 11 : 8)
                      .map(([k, v]) => (
                        <option value={k} key={k}>
                          {v}
                        </option>
                      ))}
                  </Select>
                </label>
                {mode === "Trong ngày" ? (
                  <>
                    <label>
                      Tên hoặc mã
                      <input
                        name="search"
                        maxLength={80}
                        defaultValue={String(filter.search || "")}
                      />
                    </label>
                    {desk && roles.includes("DOCTOR") && (
                      <label>
                        Phạm vi
                        <Select
                          name="view"
                          defaultValue={String(filter.view || "")}
                        >
                          <option value="">Tổng hợp</option>
                          <option value="desk">Tiếp đón</option>
                          <option value="doctor">Ca của tôi</option>
                        </Select>
                      </label>
                    )}
                    <label>
                      Nguồn
                      <Select
                        name="source"
                        defaultValue={String(filter.source || "")}
                      >
                        <option value="">Tất cả</option>
                        <option value="APPOINTMENT">Hẹn trước</option>
                        <option value="WALK_IN">Trực tiếp</option>
                      </Select>
                    </label>
                  </>
                ) : (
                  <label>
                    Mã hẹn
                    <input
                      name="code"
                      pattern="[a-zA-Z0-9]{1,24}"
                      defaultValue={String(filter.code || "")}
                    />
                  </label>
                )}
                <button>Lọc lịch</button>
              </form>
            )}
            {daily && (
              <>
                <p>
                  Hẹn {daily.summary.appointments.total} · Trực tiếp{" "}
                  {daily.summary.walkIns.total} · Chờ {daily.summary.waiting} ·
                  Đang khám {daily.summary.current} · Hoàn tất{" "}
                  {daily.summary.completed}
                </p>
                <div className="inline">
                  {["Tất cả", "Đang chờ", "Đang khám"].map((t) => (
                    <button
                      key={t}
                      aria-pressed={tab === t}
                      onClick={() => setTab(t)}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <div className="visits">{queue?.map(card)}</div>
                {!queue?.length && "Không có lượt"}
              </>
            )}
            {rows && (
              <>
                <div className="visits">
                  {rows.items.map((v) =>
                    card(
                      mode === "Khách đến"
                        ? {
                            ...v,
                            source: "WALK_IN",
                            allowedActions:
                              desk && ["WAITING", "ASSIGNED"].includes(v.status)
                                ? ["void"]
                                : [],
                          }
                        : v,
                    ),
                  )}
                </div>
                {!rows.items.length && "Không có lượt"}
                <Pager
                  page={page}
                  more={rows.hasMore}
                  load={(p) => run(() => load(mode, p))}
                />
              </>
            )}
            {patients && (
              <>
                <form
                  className="inline"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const search = new FormData(e.currentTarget).get("search");
                    void run(() => load(mode, 1, date, { search }));
                  }}
                >
                  <label>
                    Tên hoặc mã bệnh nhân
                    <input
                      name="search"
                      defaultValue={String(filter.search || "")}
                    />
                  </label>
                  <button>Tìm bệnh nhân</button>
                </form>
                {patients.items.map((x) => (
                  <article key={x.id}>
                    <button
                      onClick={() =>
                        run(async () => {
                          if (mode === "Đến trực tiếp") {
                            if (
                              confirm(
                                "Ghi nhận " + x.fullName + " đến trực tiếp?",
                              )
                            )
                              await save("walk-ins/create", {
                                patientId: x.id,
                              });
                            return;
                          }
                          const data = { patientId: x.id };
                          setServices(await choices("services", data));
                          setDoctors(await choices("doctors", data));
                          setPerson(x);
                          dirtyChange(true);
                        })
                      }
                    >
                      {x.fullName} · {x.patientCode}
                    </button>
                  </article>
                ))}
                <Pager
                  page={page}
                  more={patients.hasMore}
                  load={(p) => run(() => load(mode, p))}
                />
              </>
            )}
          </>
        )}
        {selected && (
          <>
            {card(selected)}
            {roles.includes("DOCTOR") &&
              ["IN_PROGRESS", "COMPLETED"].includes(selected.status) &&
              (selected.allowedActions.includes(
                walk(selected) ? "complete" : "COMPLETE",
              ) ||
                selected.clinicalStatus) && (
                <button
                  onClick={() =>
                    run(async () => {
                      const items: Service[] = [];
                      for (let page = 1; ; page++) {
                        const batch = await request<Page<Service>>(
                          "services/list",
                          { page },
                        );
                        items.push(...batch.items);
                        if (!batch.hasMore) break;
                      }
                      setCatalog(items);
                      open(
                        await request<RecordView>("clinical/open", {
                          sourceId: selected.id,
                          source: walk(selected) ? "WALK_IN" : "APPOINTMENT",
                        }),
                      );
                    })
                  }
                >
                  Mở hồ sơ khám
                </button>
              )}
            <div className="inline">
              <button
                onClick={() => run(() => history(path(selected) + "/history"))}
              >
                Lịch sử lượt
              </button>
              {selected.allowedActions.map((k) => (
                <button
                  key={k}
                  onClick={() =>
                    run(async () => {
                      if (k === "RESCHEDULE")
                        setDoctors(
                          await choices(selected.id + "/reschedule-doctors"),
                        );
                      setSlots(undefined);
                      setAction(k);
                      dirtyChange(true);
                    })
                  }
                >
                  {verbs[k.toUpperCase()]}
                </button>
              ))}
            </div>
          </>
        )}
        {choosing && (
          <form
            className="inline"
            onChange={() => setSlots(undefined)}
            onSubmit={(e) => {
              e.preventDefault();
              const data = Object.fromEntries(new FormData(e.currentTarget));
              void run(async () => {
                const payload = person
                  ? { ...data, patientId: person.id }
                  : data;
                setSlots(
                  await api<Slots>(
                    moving
                      ? selected!.id + "/reschedule-availability"
                      : "availability",
                    payload,
                  ),
                );
                const { date: ignored, ...rest } = payload;
                void ignored;
                setSelection(rest);
              });
            }}
          >
            {person && (
              <>
                <strong>
                  {person.fullName} · {person.patientCode}
                </strong>
                <label>
                  Dịch vụ
                  <Select name="serviceId" required>
                    <Options rows={services} />
                  </Select>
                </label>
              </>
            )}
            <label>
              Bác sĩ khám
              <Select
                name="doctorId"
                required
                defaultValue={selected?.doctorId}
              >
                <Options rows={doctors} />
              </Select>
            </label>
            <label>
              Ngày khám
              <input name="date" type="date" required defaultValue={date} />
            </label>
            <button>Tìm giờ trống</button>
          </form>
        )}
        {slots && !slots.slots.length && <p>Không có giờ trống</p>}
        {(action || person) && (!choosing || !!slots?.slots.length) && (
          <form
            key={action}
            onSubmit={(e) => {
              e.preventDefault();
              const data = Object.fromEntries(new FormData(e.currentTarget));
              const verb =
                action === "MARK_NO_SHOW"
                  ? "no-show"
                  : action.toLowerCase().replaceAll("_", "-");
              if (
                !confirm(
                  (person ? "Đặt lịch" : verbs[action.toUpperCase()]) +
                    " · " +
                    (person?.fullName || patientName(selected!)) +
                    " " +
                    stamp(String(data.start || selected?.start || "")) +
                    "?",
                )
              )
                return;
              void run(() =>
                person
                  ? save("create", {
                      ...selection,
                      ...data,
                      serviceVersion: slots!.serviceVersion,
                    })
                  : save(path(selected!) + "/" + verb, {
                      version: selected!.version,
                      ...(moving ? selection : {}),
                      ...data,
                    }),
              );
            }}
          >
            {choosing && (
              <label>
                Giờ khám
                <Select name="start" required>
                  <option value="">Chọn giờ</option>
                  {slots?.slots.map((s) => (
                    <option key={s.start} value={s.start}>
                      {stamp(s.start)} – {stamp(s.end)}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            {["assign", "reassign"].includes(action) && (
              <label>
                Phân cho bác sĩ
                <Select name="doctorId" required>
                  <Options
                    rows={daily!.doctors.filter(
                      (x) => x.id !== selected?.doctorId,
                    )}
                  />
                </Select>
              </label>
            )}
            {["REJECT", "CANCEL", "RESCHEDULE", "void"].includes(action) && (
              <label>
                Lý do
                <Select required name="reason">
                  <option value="">Chọn lý do</option>
                  {Object.entries(reasons).map(([k, v]) => (
                    <option value={k} key={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            <button>
              {person ? "Lưu lịch hẹn" : "Lưu · " + verbs[action.toUpperCase()]}
            </button>
          </form>
        )}
        {events && (
          <>
            <h3>Lịch sử</h3>
            {events.arrivedAt && (
              <p>
                Đến {stamp(events.arrivedAt)}{" "}
                {events.reason && reasons[events.reason]}
              </p>
            )}
            {events.items.map((x, i) => (
              <article key={i}>
                {stamp(x.occurredAt)} · {x.action}{" "}
                {x.status && statuses[x.status]} {x.reason && reasons[x.reason]}{" "}
                {x.oldDoctor} {stamp(x.oldStart)} {x.newDoctor}{" "}
                {stamp(x.newStart)} {x.actorId} {x.appointmentId}
              </article>
            ))}
            <Pager
              page={historyPage}
              more={events.hasMore}
              load={(p) =>
                run(() =>
                  history(selected ? path(selected) + "/history" : "audit", p),
                )
              }
            />
          </>
        )}
      </fieldset>
    </section>
  );
}
