import { Select } from "./select";
import { useEffect, useRef, useState } from "react";
import { request } from "./api";
import { Workspace, type WorkspaceProps } from "./workspace";
import { Appointments } from "./appointments";
import {
  views,
  permitted,
  summary,
  labels,
  stamp,
  type Query,
  type Report,
  type Row,
} from "./report";
import { entries, methods, vnd } from "./finance";

type Notice = { id: string; readAt?: string; createdAt: string; body: string };
type Inbox = { unread: number; items: Notice[]; next?: string };
type Preview = ReturnType<typeof summary> & { file?: File; url?: string };
const terms = { ...labels, ...entries };
function Metrics({ row, filter }: { row: Row; filter?: (id: string) => void }) {
  return (
    <dl>
      {Object.entries(row)
        .filter(([k]) => Object.hasOwn(terms, k))
        .map(([k, x]) => (
          <div key={k}>
            <dt>{terms[k]}</dt>
            <dd>
              {Array.isArray(x) ? (
                x.map((a, i) => (
                  <article key={i}>
                    <Metrics row={a} />
                    {filter && k === "items" && a.id && (
                      <button onClick={() => filter(a.id)}>Lọc nhóm này</button>
                    )}
                  </article>
                ))
              ) : typeof x === "object" && x ? (
                <Metrics row={x as Row} />
              ) : typeof x === "string" ? (
                k === "calculatedAt" ? (
                  stamp(x)
                ) : k === "kind" ? (
                  entries[x]
                ) : k === "method" ? (
                  methods[x]
                ) : !["name", "code", "quantity", "manual"].includes(k) &&
                  /^-?\d+$/.test(x) ? (
                  vnd(x)
                ) : (
                  x
                )
              ) : (
                String(x ?? "—")
              )}
            </dd>
          </div>
        ))}
    </dl>
  );
}
async function png(lines: string[]) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error();
  ctx.font = "34px sans-serif";
  const rows: string[] = [];
  for (const line of lines) {
    let s = "";
    for (const ch of line) {
      if (ctx.measureText(s + ch).width > 952) {
        rows.push(s);
        s = "";
      }
      s += ch;
    }
    rows.push(s);
  }
  canvas.height = rows.length * 65 + 120;
  if (canvas.height > 4096) throw Error();
  ctx.fillStyle = "#f2f8f7";
  ctx.fillRect(0, 0, 1080, canvas.height);
  ctx.fillStyle = "#095c56";
  ctx.fillRect(0, 0, 1080, 112);
  rows.forEach((line, i) => {
    ctx.fillStyle = i ? "#163a37" : "white";
    ctx.font = i < 2 ? "bold 34px sans-serif" : "34px sans-serif";
    ctx.fillText(line, 58, i === 0 ? 70 : 115 + i * 65, 960);
  });
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject()), "image/png"),
  );
  if (blob.size > 6000000) throw Error();
  return new File([blob], "pidental.png", { type: "image/png" });
}
export function Dashboard(props: WorkspaceProps) {
  const { roles, clinic, expired, savingChange } = props;
  const inbox = props.area === "inbox",
    allowed = permitted(roles);
  const [feed, setFeed] = useState<Inbox>(),
    [target, jump] = useState<WorkspaceProps["destination"]>(),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  const [view, choose] = useState(allowed[0]),
    [period, range] = useState("today"),
    [report, set] = useState<Report>(),
    [query, save] = useState<Query>(),
    [preview, show] = useState<Preview>();
  const lock = useRef(false),
    generation = useRef(0);
  async function run(task: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    savingChange(true);
    warn("");
    try {
      await task();
    } catch (e) {
      if (e === 401 || e === 403) expired(e === 403);
      else
        warn(
          e === 400
            ? "Kiểm tra bộ lọc và khoảng ngày (tối đa 366 ngày)."
            : "Không thể thực hiện. Kiểm tra quyền và tải lại.",
        );
    } finally {
      lock.current = false;
      wait(false);
      savingChange(false);
    }
  }
  async function load(before?: string) {
    setFeed(undefined);
    setFeed(await request<Inbox>("inbox/list", { before }));
  }
  async function fetchReport(q: Query) {
    set(undefined);
    show(undefined);
    const r = await request<Report>("reports", q);
    save({ ...q, period: "custom", from: r.from, to: r.to });
    set(r);
  }
  useEffect(() => {
    if (inbox) void run(() => load());
    else void run(() => fetchReport({ view, period, grouping: "day" }));
  }, []);
  useEffect(() => {
    const visibility = () => {
      generation.current++;
      show(undefined);
      if (!document.hidden && inbox && !target) void run(() => load());
    };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      generation.current++;
    };
  }, [target]);
  useEffect(
    () => () => {
      if (preview?.url) URL.revokeObjectURL(preview.url);
    },
    [preview],
  );
  if (target) {
    const Child = target.kind === "review" ? Workspace : Appointments;
    return (
      <>
        <button
          onClick={() => {
            if (!confirm("Trở lại thông báo và bỏ nội dung chưa lưu?")) return;
            props.dirtyChange(false);
            jump(undefined);
            void run(() => load());
          }}
        >
          Về thông báo
        </button>
        <Child
          {...props}
          area={target.kind === "review" ? "access" : "appointments"}
          destination={target}
        />
      </>
    );
  }
  async function notice(id: string, open: boolean) {
    const path = "inbox/" + id;
    const dest = open
      ? await request<NonNullable<typeof target>>(path + "/destination")
      : undefined;
    await request(path + "/read");
    if (dest) jump(dest);
    else await load();
  }
  if (inbox)
    return (
      <section className="workspace">
        <h1>Thông báo</h1>
        <p role="alert">{error}</p>
        <fieldset disabled={busy}>
          <div className="inline">
            <button onClick={() => run(() => load())}>Làm mới</button>
            <button
              disabled={!feed?.unread}
              onClick={() => {
                if (confirm("Đánh dấu đã đọc tất cả thông báo nhân viên?"))
                  void run(async () => {
                    await request("inbox/read-all");
                    await load();
                  });
              }}
            >
              Đọc tất cả
            </button>
          </div>
          {feed && (
            <>
              <p role="status">Chưa đọc · {feed.unread}</p>
              {feed.items.map((x) => (
                <article key={x.id}>
                  <strong>
                    {x.readAt ? "Đã đọc" : "Chưa đọc"} · {stamp(x.createdAt)}
                  </strong>
                  <p>{x.body}</p>
                  <div className="inline">
                    <button onClick={() => run(() => notice(x.id, true))}>
                      Mở thông báo
                    </button>
                    {!x.readAt && (
                      <button onClick={() => run(() => notice(x.id, false))}>
                        Đánh dấu đã đọc
                      </button>
                    )}
                  </div>
                </article>
              ))}
              {feed.next && (
                <button onClick={() => run(() => load(feed.next))}>
                  Cũ hơn
                </button>
              )}
            </>
          )}
        </fieldset>
      </section>
    );
  async function prepare(image: boolean) {
    const rev = generation.current;
    const current = await request<Report>("reports", query);
    if (
      current.clinicId !== report?.clinicId ||
      !allowed.includes(current.view)
    )
      throw Error();
    const data = summary(current, query!, clinic!);
    const file = image ? await png(data.lines) : undefined;
    if (document.hidden || rev !== generation.current) return;
    set(current);
    show({ ...data, file, url: file && URL.createObjectURL(file) });
  }
  async function verify() {
    const rev = generation.current;
    const fresh = await request<Report>("reports", query);
    if (
      document.hidden ||
      rev !== generation.current ||
      fresh.clinicId !== report?.clinicId ||
      fresh.view !== report.view
    ) {
      show(undefined);
      throw Error();
    }
  }
  const payload = preview?.file
    ? { files: [preview.file], text: preview.caption }
    : { text: preview?.text };
  const canShare =
    preview &&
    window.isSecureContext &&
    typeof navigator.share === "function" &&
    (navigator.canShare ? navigator.canShare(payload) : !preview.file);
  const page = Number(query?.page || 1);
  function group(id: string) {
    if (query)
      void run(() =>
        fetchReport({
          ...query,
          page: "1",
          [view === "doctors" ? "doctorId" : "serviceId"]: id,
        }),
      );
  }
  return (
    <section className="workspace report">
      <h1>Báo cáo</h1>
      <p role="alert">{error}</p>
      <fieldset disabled={busy}>
        {preview ? (
          <>
            <h2>Xem trước</h2>
            <p>
              Người nhận có thể lưu và chuyển tiếp. Không thể thu hồi bản sao.
              Mở trình chia sẻ không xác nhận đã gửi.
            </p>
            {preview.url && <img alt="Bản xem trước PNG" src={preview.url} />}
            <pre>{preview.file ? preview.caption : preview.text}</pre>
            {canShare && (
              <button
                onClick={() =>
                  run(async () => {
                    try {
                      await verify();
                      await navigator.share(payload);
                    } catch (e) {
                      if (!(
                        e instanceof DOMException && e.name === "AbortError"
                      ))
                        throw e;
                    }
                  })
                }
              >
                Chia sẻ ngay
              </button>
            )}
            {window.isSecureContext &&
              navigator.clipboard &&
              (!preview.file ||
                (typeof ClipboardItem !== "undefined" &&
                  navigator.clipboard.write !== undefined)) && (
                <button
                  onClick={() => {
                    if (
                      !confirm("Sao chép nội dung vào bộ nhớ tạm của thiết bị?")
                    )
                      return;
                    void run(async () => {
                      await verify();
                      if (preview.file)
                        await navigator.clipboard.write([
                          new ClipboardItem({
                            "image/png": preview.file,
                            "text/plain": new Blob([preview.caption], {
                              type: "text/plain",
                            }),
                          }),
                        ]);
                      else await navigator.clipboard.writeText(preview.text);
                      warn("Đã sao chép.");
                    });
                  }}
                >
                  Sao chép
                </button>
              )}
            <button onClick={() => show(undefined)}>Đóng xem trước</button>
          </>
        ) : (
          <>
            <form
              className="inline"
              onSubmit={(e) => {
                e.preventDefault();
                const f = Object.fromEntries(new FormData(e.currentTarget));
                void run(() => fetchReport(f as Query));
              }}
              onChange={() => set(undefined)}
            >
              <label>
                Loại báo cáo
                <Select
                  name="view"
                  value={view}
                  onChange={(e) => choose(e.target.value)}
                >
                  {allowed.map((x) => (
                    <option key={x} value={x}>
                      {views[x]}
                    </option>
                  ))}
                </Select>
              </label>
              <label>
                Kỳ
                <Select
                  name="period"
                  value={period}
                  onChange={(e) => range(e.target.value)}
                >
                  <option value="today">Hôm nay</option>
                  <option value="yesterday">Hôm qua</option>
                  <option value="seven">7 ngày</option>
                  <option value="month">Tháng này</option>
                  <option value="previous">Tháng trước</option>
                  <option value="custom">Tùy chọn</option>
                </Select>
              </label>
              {period === "custom" && (
                <>
                  <label>
                    Từ ngày
                    <input
                      name="from"
                      type="date"
                      required
                      defaultValue={query?.from}
                    />
                  </label>
                  <label>
                    Đến ngày
                    <input
                      name="to"
                      type="date"
                      required
                      defaultValue={query?.to}
                    />
                  </label>
                </>
              )}
              <label>
                Nhóm
                <Select name="grouping" defaultValue={query?.grouping}>
                  <option value="day">Ngày</option>
                  <option value="week">Tuần</option>
                </Select>
              </label>
              <button>Xem báo cáo</button>
            </form>
            {report && query && (
              <>
                <h2>
                  {views[report.view]} · {clinic}
                </h2>
                <p>
                  {report.from} – {report.to} · {stamp(report.generatedAt)}
                </p>
                <p>
                  Số dư tại thời điểm tính, không trừ cọc. Chứng từ nội bộ. Ký
                  hồ sơ và hoàn tất lượt khám là hai chỉ số riêng.
                </p>
                <div className="inline">
                  <button onClick={() => run(() => prepare(false))}>
                    Xem trước văn bản
                  </button>
                  <button onClick={() => run(() => prepare(true))}>
                    Xem trước PNG
                  </button>
                </div>
                {!!report.trends?.length && (
                  <details open>
                    <summary>
                      Xu hướng · {report.grouping === "day" ? "Ngày" : "Tuần"}
                    </summary>
                    <table>
                      <thead>
                        <tr>
                          <th>Kỳ</th>
                          <th>Chỉ số</th>
                          <th>Số lượng</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.trends.map((t) => (
                          <tr key={t.metric + t.bucket}>
                            <td>{t.bucket}</td>
                            <td>{labels[t.metric]}</td>
                            <td>
                              {t.count}{" "}
                              <meter
                                aria-label={labels[t.metric]}
                                min={0}
                                max={Math.max(
                                  1,
                                  ...report
                                    .trends!.filter(
                                      (x) => x.metric === t.metric,
                                    )
                                    .map((x) => x.count),
                                )}
                                value={t.count}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </details>
                )}
                {(query.doctorId || query.serviceId) && (
                  <button
                    onClick={() =>
                      run(() =>
                        fetchReport({
                          ...query,
                          doctorId: undefined,
                          serviceId: undefined,
                          page: "1",
                        }),
                      )
                    }
                  >
                    Bỏ lọc nhóm
                  </button>
                )}
                <Metrics
                  row={report}
                  filter={
                    ["doctors", "services"].includes(view) ? group : undefined
                  }
                />
                {report.items && (
                  <div className="inline">
                    <button
                      disabled={page === 1}
                      onClick={() =>
                        run(() =>
                          fetchReport({ ...query, page: String(page - 1) }),
                        )
                      }
                    >
                      Trước
                    </button>
                    Trang {page}
                    <button
                      disabled={!report.more}
                      onClick={() =>
                        run(() =>
                          fetchReport({ ...query, page: String(page + 1) }),
                        )
                      }
                    >
                      Sau
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </fieldset>
    </section>
  );
}
