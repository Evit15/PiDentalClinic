import { Select } from "./select";
import { Feedback } from "./brand";
import { request } from "./api";
import { sections, translate, type Row, type Area, type Data } from "./domain";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { Lookup, Editor, Review, Membership, Revoke } from "./forms";

type Page = { items: Row[]; page: number; hasMore: boolean };
export type WorkspaceProps = {
  clinic?: string;
  destination?: { kind: string; resourceId: string; date: string };
  area: Area;
  roles: string[];
  dirtyChange: (v: boolean) => void;
  savingChange: (v: boolean) => void;
  expired: (denied: boolean) => void;
};
const fields: Record<string, string> = {
  patientCode: "Mã bệnh nhân",
  fullName: "Họ tên",
  dateOfBirth: "Ngày sinh",
  gender: "Giới tính",
  phoneNumber: "Điện thoại",
  email: "Email",
  address: "Địa chỉ",
  emergencyContactName: "Liên hệ khẩn cấp",
  emergencyContactPhone: "Số khẩn cấp",
  administrativeNotes: "Ghi chú hành chính",
  serviceCode: "Mã dịch vụ",
  name: "Tên",
  categoryName: "Nhóm",
  description: "Mô tả",
  estimatedDurationMinutes: "Thời lượng (phút)",
  sortOrder: "Thứ tự",
  currentPrice: "Đơn giá",
  previousPrice: "Giá trước",
  newPrice: "Giá mới",
  changedAt: "Ngày đổi",
  changedBy: "Người đổi",
  roles: "Vai trò",
  relationship: "Quan hệ",
  phone: "Điện thoại",
  birthDate: "Ngày sinh",
  question: "Yêu cầu",
  answer: "Phản hồi",
  reason: "Lý do",
  note: "Ghi chú",
  requesterId: "Người yêu cầu",
  createdAt: "Ngày tạo",
  userId: "Tài khoản",
  grantedAt: "Ngày cấp",
  action: "Thao tác",
  role: "Vai trò",
  actorId: "Người thực hiện",
  memberId: "Thành viên",
  occurredAt: "Thời điểm",
  changedFields: "Trường đã đổi",
  status: "Trạng thái",
};
function display(key: string, value: unknown): string {
  if (Array.isArray(value))
    return value.map((v) => fields[v] ?? translate(String(v))).join(", ");
  if (["currentPrice", "previousPrice", "newPrice"].includes(key))
    return Number(value).toLocaleString("vi-VN") + " ₫";
  if (key.endsWith("At"))
    return new Date(String(value)).toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
    });
  if (key === "birthDate") return String(value).slice(0, 10);
  return [
    "status",
    "gender",
    "relationship",
    "question",
    "answer",
    "note",
    "role",
  ].includes(key)
    ? translate(String(value))
    : String(value);
}
function title(row: Row) {
  return (
    row.fullName ||
    row.name ||
    row.user?.displayName ||
    row.user?.email ||
    translate(row.relationship ?? "") ||
    "Yêu cầu"
  );
}
function Details({ row }: { row: Row }) {
  return (
    <dl>
      {row.user && (
        <>
          <dt>Tài khoản</dt>
          <dd>{row.user.email}</dd>
        </>
      )}
      {Object.entries(fields)
        .filter(([k]) => row[k] != null)
        .map(([k, v]) => (
          <div key={k}>
            <dt>{v}</dt>
            <dd>{display(k, row[k])}</dd>
          </div>
        ))}
    </dl>
  );
}
const errors: Record<number, string> = {
  400: "Kiểm tra lại dữ liệu đã nhập.",
  403: "Bạn không còn quyền thực hiện thao tác này.",
  404: "Không tìm thấy dữ liệu.",
  409: "Dữ liệu đã thay đổi, bị trùng hoặc không thể chuyển trạng thái. Kiểm tra và tải lại.",
  429: "Quá nhiều yêu cầu. Vui lòng thử lại sau.",
};
export function Workspace({
  destination,
  area,
  roles,
  dirtyChange,
  savingChange,
  expired,
}: WorkspaceProps) {
  const admin = roles.includes("ADMIN"),
    patients = area === "patients",
    access = area === "access",
    members = area === "members",
    writer = admin || roles.includes("RECEPTIONIST"),
    editor = admin || roles.includes("DOCTOR"),
    editable = patients ? writer : !access && !members && editor;
  const [list, setList] = useState<Page>(),
    [row, select] = useState<Row>(),
    [editing, edit] = useState(false),
    [history, setHistory] = useState<Page>(),
    [route, setRoute] = useState(""),
    [filter, setFilter] = useState<Data>({}),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const dirty = useRef(false),
    lock = useRef(false),
    mounted = useRef(true);
  function mark(v: boolean) {
    dirty.current = v;
    dirtyChange(v);
  }
  function leave() {
    if (dirty.current && !confirm("Bỏ các thay đổi chưa lưu?")) return false;
    mark(false);
    return true;
  }
  async function run(task: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    savingChange(true);
    setError("");
    setNotice("");
    try {
      await task();
    } catch (e) {
      if (!mounted.current) return;
      if (e === 401 || e === 403) {
        expired(e === 403);
        return;
      }
      setError(
        errors[Number(e)] ??
          "Không thể hoàn tất. Vui lòng kiểm tra kết nối và tải lại trước khi thử tiếp.",
      );
    } finally {
      lock.current = false;
      if (mounted.current) {
        setBusy(false);
        savingChange(false);
      }
    }
  }
  function back() {
    edit(false);
    select(undefined);
    setHistory(undefined);
    setError("");
    setNotice("");
  }
  async function load(page = 1, query = filter) {
    const result = await request<Page>(area + "/list", { ...query, page });
    back();
    setFilter(query);
    setList(result);
  }
  useEffect(() => {
    mounted.current = true;
    void run(async () => {
      await load();
      if (destination && access)
        select(
          await request<Row>("access/" + destination.resourceId + "/detail"),
        );
    });
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      mounted.current = false;
      window.removeEventListener("beforeunload", warn);
      dirtyChange(false);
      savingChange(false);
    };
  }, []);
  function save(path: string, data: Data) {
    void run(async () => {
      if (path === "patients/create") {
        const matches = await request<Row[]>("patients/duplicates", data);
        if (matches.length) {
          if (
            !confirm(
              "Có hồ sơ tương tự. Xác nhận đây là bệnh nhân khác?\n" +
                matches
                  .map((r) =>
                    [r.patientCode, r.fullName, r.dateOfBirth].join(" · "),
                  )
                  .join("\n"),
            )
          )
            return;
          data.confirmDuplicates = true;
        }
      }
      await request(path, data);
      mark(false);
      back();
      setList(undefined);
      setNotice("Đã lưu thay đổi.");
      await load(1);
      setNotice("Đã lưu thay đổi.");
    });
  }
  function log(path: string, page = 1) {
    if (!leave()) return;
    void run(async () => {
      setHistory(await request<Page>(path, { page }));
      setRoute(path);
    });
  }
  function pager(data: Page, go: (page: number) => void) {
    return (
      <footer>
        <button disabled={data.page <= 1} onClick={() => go(data.page - 1)}>
          Trước
        </button>
        Trang {data.page}
        <button disabled={!data.hasMore} onClick={() => go(data.page + 1)}>
          Sau
        </button>
      </footer>
    );
  }
  function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const query = Object.fromEntries(new FormData(e.currentTarget));
    if (!query.status) delete query.status;
    if (!query.categoryId) delete query.categoryId;
    void run(() => load(1, query));
  }
  const prefix = area + "/" + row?.id + "/",
    archived = row?.status === "ARCHIVED";
  return (
    <section
      className="workspace"
      onChangeCapture={(event) => {
        if (row && (event.target as HTMLElement).closest("form")) mark(true);
      }}
    >
      <small>PHÒNG KHÁM</small>
      <h1>{sections[area]}</h1>
      <Feedback>{busy ? "Đang xử lý…" : notice}</Feedback>
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={busy}>
        {(history || row || editing) && (
          <button
            className="secondary"
            onClick={() => {
              if (leave()) {
                if (history) setHistory(undefined);
                else back();
              }
            }}
          >
            ← Quay lại
          </button>
        )}
        {history ? (
          <>
            <h2>
              {route.endsWith("grants")
                ? "Quyền đang cấp"
                : route.endsWith("prices")
                  ? "Lịch sử giá"
                  : "Nhật ký"}
            </h2>
            {history.items.length === 0 && <p>Chưa có dữ liệu.</p>}
            {history.items.map((item, i) => (
              <article key={item.id ?? i}>
                <Details row={item} />
                {route.endsWith("grants") && <Revoke row={item} save={save} />}
              </article>
            ))}
            {pager(history, (p) => log(route, p))}
          </>
        ) : editing ? (
          <Editor area={area} row={row} save={save} mark={mark} />
        ) : row ? (
          <>
            <h2>{title(row)}</h2>
            <Details row={row} />
            <div className="inline">
              {editable && !archived && (
                <button className="primary" onClick={() => edit(true)}>
                  Chỉnh sửa
                </button>
              )}
              {admin && !access && !members && (
                <button
                  className={archived ? "secondary" : "danger"}
                  onClick={() => {
                    if (
                      confirm(
                        (archived ? "Khôi phục " : "Lưu trữ ") +
                          title(row) +
                          "?",
                      )
                    )
                      save(prefix + (archived ? "restore" : "archive"), {
                        version: row.version,
                      });
                  }}
                >
                  {archived ? "Khôi phục" : "Lưu trữ"}
                </button>
              )}
              {admin && !members && !access && (
                <button onClick={() => log(prefix + "history")}>Nhật ký</button>
              )}
              {area === "services" && editor && (
                <button onClick={() => log(prefix + "prices")}>
                  Lịch sử giá
                </button>
              )}
              {patients && writer && (
                <button onClick={() => log("access/" + row.id + "/grants")}>
                  Quyền truy cập
                </button>
              )}
              {access && (
                <button onClick={() => log(prefix + "events")}>Nhật ký</button>
              )}
            </div>
            {members && <Membership row={row} save={save} />}
            {access && ["PENDING", "NEEDS_INFO"].includes(row.status) && (
              <Review row={row} save={save} mark={mark} />
            )}
          </>
        ) : (
          <>
            <div className="inline">
              {(editable || members) && (
                <button onClick={() => edit(true)}>
                  {members ? "Thêm thành viên" : "Tạo mới"}
                </button>
              )}
              {members && (
                <button onClick={() => log("members/history")}>
                  Nhật ký vai trò
                </button>
              )}
            </div>
            <form className="inline" onSubmit={search}>
              {!access && (
                <label>
                  Tìm kiếm
                  <input
                    name="search"
                    type="search"
                    defaultValue={String(filter.search ?? "")}
                  />
                </label>
              )}
              {(access || (!members && (patients ? admin : editor))) && (
                <label>
                  Trạng thái
                  <Select
                    name="status"
                    defaultValue={String(filter.status ?? "")}
                  >
                    {(access
                      ? [
                          "",
                          "PENDING",
                          "NEEDS_INFO",
                          "APPROVED",
                          "REJECTED",
                          "CANCELLED",
                          "EXPIRED",
                        ]
                      : ["ACTIVE", "ARCHIVED"]
                    ).map((s) => (
                      <option value={s} key={s}>
                        {translate(s) || "Tất cả"}
                      </option>
                    ))}
                  </Select>
                </label>
              )}
              {patients && (
                <label>
                  Sắp xếp
                  <Select
                    name="sort"
                    defaultValue={String(filter.sort ?? "created")}
                  >
                    <option value="created">Ngày tạo</option>
                    <option value="name">Họ tên</option>
                  </Select>
                </label>
              )}
              {area === "services" && (
                <details>
                  <summary>Lọc theo nhóm</summary>
                  <Lookup optional />
                </details>
              )}
              <button>Tìm</button>
            </form>
            {list?.items.length === 0 && <p>Không có kết quả.</p>}
            {list?.items.map((item) => (
              <button
                className="record"
                key={item.id}
                onClick={() =>
                  void run(async () =>
                    select(
                      await request<Row>(area + "/" + item.id + "/detail"),
                    ),
                  )
                }
              >
                <strong>{title(item)}</strong>
                <span>
                  {String(
                    item.patientCode ??
                      item.serviceCode ??
                      item.user?.email ??
                      (item.relationship
                        ? translate(item.relationship)
                        : undefined) ??
                      "",
                  )}
                </span>
                <span>
                  {item.currentPrice != null
                    ? display("currentPrice", item.currentPrice)
                    : String(item.dateOfBirth ?? item.categoryName ?? "")}
                </span>
                <span>{translate(item.status)}</span>
              </button>
            ))}
            {list && pager(list, (p) => void run(() => load(p)))}
          </>
        )}
      </fieldset>
    </section>
  );
}
