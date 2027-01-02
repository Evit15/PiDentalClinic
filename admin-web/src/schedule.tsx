import { Select } from "./select";
import { Feedback } from "./brand";
import { useEffect, useRef, useState } from "react";
import { request } from "./api";
import type { WorkspaceProps } from "./workspace";

const kinds = {
  FULL_DAY_OFF: "Nghỉ cả ngày",
  BLOCK_INTERVALS: "Chặn khoảng giờ",
  REPLACE_DAY_SCHEDULE: "Thay ca trong ngày",
};
type Kind = keyof typeof kinds;
type Span = { startMinute: number; endMinute: number; weekday?: number };
type Day = {
  date: string;
  kind: Kind | null;
  intervals: Span[];
  working: Span[];
};
type Schedule = {
  version: number;
  weekly: Span[];
  days: Day[];
  slots: { start: string; end: string }[];
};
type Doctor = { id: string; name: string; own: boolean };
type Settings = { version: number; slotIntervalMinutes: number };
type EventRow = {
  id: string;
  action: string;
  occurredAt: string;
  doctorId?: string;
  actorId: string;
  version: number;
};
const weekdays = [
  "Thứ hai",
  "Thứ ba",
  "Thứ tư",
  "Thứ năm",
  "Thứ sáu",
  "Thứ bảy",
  "Chủ nhật",
];
const zone = "Asia/Ho_Chi_Minh";
function time(value: number) {
  return [Math.floor(value / 60), value % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
function minutes(value: string) {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}
function local(iso: string) {
  return new Date(iso).toLocaleTimeString("vi-VN", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
  });
}
function Intervals({
  value,
  onChange,
  weekly,
}: {
  value: Span[];
  onChange: (v: Span[]) => void;
  weekly: boolean;
}) {
  return (
    <>
      {value.map((span, i) => {
        function change(part: Partial<Span>) {
          onChange(value.map((s, j) => (j === i ? { ...s, ...part } : s)));
        }
        return (
          <article className="inline" key={i}>
            {weekly && (
              <label>
                Ngày
                <Select
                  value={span.weekday}
                  onChange={(e) => change({ weekday: Number(e.target.value) })}
                >
                  {weekdays.map((name, n) => (
                    <option key={name} value={n + 1}>
                      {name}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            <label>
              Từ
              <input
                type="time"
                required
                value={
                  Number.isFinite(span.startMinute)
                    ? time(span.startMinute)
                    : ""
                }
                onChange={(e) =>
                  change({ startMinute: minutes(e.target.value) })
                }
              />
            </label>
            <label>
              Đến (00:00 là cuối ngày)
              <input
                type="time"
                required
                value={
                  Number.isFinite(span.endMinute)
                    ? time(span.endMinute % 1440)
                    : ""
                }
                onChange={(e) =>
                  change({
                    endMinute:
                      e.target.value === "00:00"
                        ? 1440
                        : minutes(e.target.value),
                  })
                }
              />
            </label>
            <button
              type="button"
              className="secondary"
              onClick={() => onChange(value.filter((_, j) => i !== j))}
            >
              Xóa ca
            </button>
          </article>
        );
      })}
      <button
        type="button"
        onClick={() =>
          onChange([
            ...value,
            {
              ...(weekly ? { weekday: 1 } : {}),
              startMinute: 480,
              endMinute: 720,
            },
          ])
        }
      >
        Thêm ca
      </button>
    </>
  );
}
export function SchedulePanel({
  roles,
  expired,
  savingChange,
  dirtyChange,
}: WorkspaceProps) {
  const admin = roles.includes("ADMIN");
  const [doctors, setDoctors] = useState<Doctor[]>([]),
    [page, setPage] = useState(1),
    [doctor, pick] = useState<Doctor>(),
    [settings, configure] = useState<Settings>(),
    [schedule, show] = useState<Schedule>(),
    [date, setDate] = useState(() =>
      new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(new Date()),
    ),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [notice, announce] = useState(""),
    [mode, edit] = useState<"week" | Day>(),
    [kind, choose] = useState<Kind>("FULL_DAY_OFF"),
    [intervals, adjust] = useState<Span[]>([]),
    [slots, preview] = useState<Schedule["slots"]>(),
    [audit, log] = useState<EventRow[]>(),
    [auditPage, turn] = useState(1);
  const locked = useRef(false);
  async function run(work: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    wait(true);
    savingChange(true);
    fail("");
    announce("");
    try {
      await work();
    } catch (e) {
      if (e === 401 || e === 403) expired(e === 403);
      else
        fail(
          e === 409
            ? "Lịch đã thay đổi hoặc có cuộc hẹn bị ảnh hưởng. Kiểm tra lại trước khi lưu."
            : e === 400
              ? "Kiểm tra ngày và khoảng giờ. Các ca không được chồng nhau."
              : "Không thể hoàn tất. Vui lòng tải lại lịch.",
        );
    } finally {
      wait(false);
      savingChange(false);
      locked.current = false;
    }
  }
  function load(p: number) {
    void run(async () => {
      const [list, config] = await Promise.all([
        request<{ items: Doctor[] }>("schedule/doctors", { page: p }),
        request<Settings>("schedule/settings"),
      ]);
      setPage(p);
      setDoctors(list.items);
      configure(config);
      pick(undefined);
      show(undefined);
      preview(undefined);
    });
  }
  useEffect(() => {
    load(1);
    return () => {
      savingChange(false);
      dirtyChange(false);
    };
  }, []);
  useEffect(() => {
    if (!mode) return;
    dirtyChange(true);
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      dirtyChange(false);
      window.removeEventListener("beforeunload", warn);
    };
  }, [mode]);
  async function read(d: Doctor, day: string) {
    const result = await request<Schedule>("schedule/" + d.id + "/read", {
      date: day,
      days: 7,
    });
    pick(d);
    show(result);
    setDate(day);
    preview(undefined);
  }
  function changeDay(delta: number) {
    const day = new Date(date + "T00:00:00Z");
    day.setUTCDate(day.getUTCDate() + delta);
    void run(() => read(doctor!, day.toISOString().slice(0, 10)));
  }
  function history(p: number) {
    void run(async () => {
      const data = await request<{ items: EventRow[] }>("schedule/audit", {
        page: p,
      });
      log(data.items);
      turn(p);
    });
  }
  const path = "schedule/" + doctor?.id + "/";
  function save(remove = false) {
    if (!doctor || !mode || !schedule) return;
    if (
      !confirm(
        remove
          ? "Xóa ngoại lệ và dùng lại lịch tuần?"
          : "Lưu thay đổi lịch của " + doctor.name + "?",
      )
    )
      return;
    void run(async () => {
      const weekly = mode === "week";
      await request(
        path +
          (weekly ? "week" : mode.date + (remove ? "/remove" : "/exception")),
        {
          version: schedule.version,
          ...(remove
            ? {}
            : weekly
              ? { intervals }
              : { kind, intervals: kind === "FULL_DAY_OFF" ? [] : intervals }),
        },
      );
      edit(undefined);
      show(undefined);
      await read(doctor, date);
      announce("Đã cập nhật lịch.");
    });
  }
  const canEdit = admin || (doctor?.own && roles.includes("DOCTOR"));
  return (
    <section className="workspace">
      <small>GIỜ VIỆT NAM</small>
      <h1>Lịch bác sĩ</h1>
      <Feedback>{busy ? "Đang xử lý…" : notice}</Feedback>
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={busy}>
        {mode ? (
          <form
            className="shifts"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <h2>
              {doctor?.name} · {mode === "week" ? "Lịch tuần" : mode.date}
            </h2>
            {mode !== "week" && (
              <label>
                Ngoại lệ
                <Select
                  value={kind}
                  onChange={(e) => choose(e.target.value as Kind)}
                >
                  {Object.entries(kinds).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            {(mode === "week" || kind !== "FULL_DAY_OFF") && (
              <Intervals
                value={intervals}
                onChange={adjust}
                weekly={mode === "week"}
              />
            )}
            <button>Lưu lịch</button>
            {mode !== "week" && mode.kind && (
              <button type="button" onClick={() => save(true)}>
                Xóa ngoại lệ
              </button>
            )}
            <button
              type="button"
              className="secondary"
              onClick={() => {
                if (confirm("Bỏ các thay đổi chưa lưu?")) {
                  edit(undefined);
                  fail("");
                }
              }}
            >
              Hủy chỉnh sửa
            </button>
          </form>
        ) : (
          <>
            <div className="inline">
              <label>
                Bác sĩ
                <Select
                  aria-label="Bác sĩ"
                  value={doctor?.id ?? ""}
                  onChange={(e) => {
                    const d = doctors.find((x) => x.id === e.target.value);
                    if (d) void run(() => read(d, date));
                  }}
                >
                  <option disabled value="">
                    Chọn bác sĩ
                  </option>
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                      {d.own ? " · Tôi" : ""} · {d.id.slice(0, 8)}
                    </option>
                  ))}
                </Select>
              </label>
              {page > 1 && (
                <button onClick={() => load(page - 1)}>Trang trước</button>
              )}
              {doctors.length === 20 && (
                <button onClick={() => load(page + 1)}>Trang tiếp</button>
              )}
            </div>
            {!busy && doctors.length === 0 && (
              <p>Không có bác sĩ trên trang này.</p>
            )}
            {doctor && (
              <>
                <form
                  className="inline"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const day = String(
                      new FormData(e.currentTarget).get("date"),
                    );
                    void run(() => read(doctor, day));
                  }}
                >
                  <label>
                    Ngày bắt đầu
                    <input
                      key={date}
                      type="date"
                      name="date"
                      required
                      defaultValue={date}
                    />
                  </label>
                  <button>Xem lịch</button>
                </form>
                {schedule && (
                  <>
                    <div className="inline">
                      <button onClick={() => changeDay(-7)}>Tuần trước</button>
                      <button onClick={() => changeDay(7)}>Tuần sau</button>
                      {canEdit && (
                        <button
                          onClick={() => {
                            adjust(schedule.weekly);
                            edit("week");
                          }}
                        >
                          Sửa lịch tuần
                        </button>
                      )}
                    </div>
                    <div className="agenda">
                      {schedule.days.map((day) => (
                        <article key={day.date}>
                          <strong>
                            {new Date(
                              day.date + "T00:00:00Z",
                            ).toLocaleDateString("vi-VN", {
                              weekday: "long",
                              day: "2-digit",
                              month: "2-digit",
                              year: "numeric",
                              timeZone: zone,
                            })}
                          </strong>
                          {day.kind && <p>{kinds[day.kind]}</p>}
                          {day.working.length ? (
                            day.working.map((s) => (
                              <p key={s.startMinute}>
                                {time(s.startMinute)} – {time(s.endMinute)}
                              </p>
                            ))
                          ) : (
                            <p>Không có ca</p>
                          )}
                          {canEdit && (
                            <button
                              className="secondary"
                              aria-label={"Ngoại lệ " + day.date}
                              onClick={() => {
                                choose(day.kind ?? "FULL_DAY_OFF");
                                adjust(day.intervals);
                                edit(day);
                              }}
                            >
                              Ngoại lệ
                            </button>
                          )}
                        </article>
                      ))}
                    </div>
                    <form
                      className="inline"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const data = new FormData(e.currentTarget);
                        void run(async () => {
                          const r = await request<Schedule>(path + "preview", {
                            date: data.get("day"),
                            durationMinutes: Number(data.get("duration")),
                          });
                          preview(r.slots);
                        });
                      }}
                    >
                      <label>
                        Ngày xem trước
                        <Select name="day" onChange={() => preview(undefined)}>
                          {schedule.days.map((d) => (
                            <option key={d.date}>{d.date}</option>
                          ))}
                        </Select>
                      </label>
                      <label>
                        Thời lượng (phút)
                        <input
                          type="number"
                          name="duration"
                          min={1}
                          max={1440}
                          defaultValue={30}
                          required
                          onChange={() => preview(undefined)}
                        />
                      </label>
                      <button>Xem khung giờ</button>
                    </form>
                    {slots && (
                      <p>
                        Khung giờ làm việc, chưa kiểm tra lịch đã đặt.{" "}
                        {slots.length
                          ? slots
                              .map((s) => local(s.start) + "–" + local(s.end))
                              .join(", ")
                          : "Không có khung giờ."}
                      </p>
                    )}
                  </>
                )}
              </>
            )}
            {settings && (
              <p>
                Bước thời gian của phòng khám · {settings.slotIntervalMinutes}{" "}
                phút
              </p>
            )}
            {admin && settings && (
              <>
                <form
                  className="inline"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const slotIntervalMinutes = Number(
                      new FormData(e.currentTarget).get("minutes"),
                    );
                    if (confirm("Đổi bước thời gian cho cả phòng khám?"))
                      void run(async () => {
                        configure(
                          await request<Settings>("schedule/settings/save", {
                            version: settings.version,
                            slotIntervalMinutes,
                          }),
                        );
                        preview(undefined);
                        announce("Đã lưu cấu hình.");
                      });
                  }}
                >
                  <label>
                    Bước thời gian
                    <Select
                      key={settings.version}
                      name="minutes"
                      defaultValue={settings.slotIntervalMinutes}
                    >
                      {[5, 10, 15, 20, 30, 60].map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </Select>
                  </label>
                  <button>Lưu cấu hình</button>
                </form>
                <button onClick={() => history(1)}>Nhật ký lịch</button>
                {audit && (
                  <>
                    <h2>Thay đổi lịch</h2>
                    {!audit.length && <p>Chưa có thay đổi.</p>}
                    {audit.map((r) => (
                      <article key={r.id}>
                        {new Date(r.occurredAt).toLocaleString("vi-VN", {
                          timeZone: zone,
                        })}{" "}
                        · {r.action} · Phiên bản {r.version}
                        <p>Người thực hiện · {r.actorId}</p>
                        {r.doctorId && <p>Bác sĩ · {r.doctorId}</p>}
                      </article>
                    ))}
                    {auditPage > 1 && (
                      <button onClick={() => history(auditPage - 1)}>
                        Trước
                      </button>
                    )}
                    {audit.length === 20 && (
                      <button onClick={() => history(auditPage + 1)}>
                        Sau
                      </button>
                    )}
                  </>
                )}
              </>
            )}
          </>
        )}
      </fieldset>
    </section>
  );
}
