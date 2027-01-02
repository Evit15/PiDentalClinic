import { Select } from "./select";
import { Feedback } from "./brand";
import { useState, useRef, useEffect } from "react";
import { request } from "./api";
import type { WorkspaceProps } from "./workspace";
import type { Data } from "./domain";
import {
  methods,
  commands,
  entries,
  vnd,
  validateAmount,
  requiresReference,
} from "./finance";
type Patient = { id: string; fullName: string; patientCode: string };
type Service = {
  id: string;
  serviceCode: string;
  serviceName: string;
  unitPrice: string;
  eligible?: boolean;
  completedAt?: string;
};
type Line = Service & {
  quantity: number;
  procedureId?: string;
  reduction: string;
  net: string;
  discountKind: string;
  priceSource: string;
};
type Invoice = {
  id: string;
  version: number;
  patientId: string;
  patientName: string;
  patientCode: string;
  number?: string;
  createdAt: string;
  issuedAt?: string;
  cancelledAt?: string;
  status: string;
  total: string;
  subtotal: string;
  invoiceDiscount: string;
  lineDiscount: string;
  hasPlan: boolean;
  items: Line[];
  discountKind: string;
  replacementFor?: string;
};
type Debt = {
  id: string;
  number: string;
  status: string;
  total: string;
  settled: string;
  outstanding: string;
};
type Balance = {
  outstanding: string;
  deposit: string;
  invoice?: Debt;
  invoices: Debt[];
};
type Audit = {
  kind: string;
  actorId: string;
  at: string;
  reason?: string;
  version: number;
  changes: { before?: Invoice; after: Invoice };
};
type Entry = {
  id: string;
  number: string;
  kind: string;
  amount: string;
  postedAt: string;
  original?: { number: string };
  invoice?: { number: string };
  method?: string;
  reference?: string;
  remaining?: string;
  actorId?: string;
  reason?: string;
  snapshot?: { before: Balance; after: Balance };
};
type Intent = { route: string; data: Data; description: string };
const status: Record<string, string> = {
  DRAFT: "Nháp",
  ISSUED: "Đã phát hành",
  CANCELLED: "Đã hủy",
  PAID: "Đã thanh toán",
  UNPAID: "Chưa thanh toán",
  PARTIALLY_PAID: "Đã thu một phần",
};
const time = (s?: string) =>
  s
    ? new Date(s).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })
    : "";
const api = <T,>(path: string, data: Data = {}) =>
  request<T>("billing/" + path, data, AbortSignal.timeout(30000));
function values(form: HTMLFormElement) {
  return Object.fromEntries(
    [...new FormData(form)]
      .map(([k, v]) => [k, String(v).trim()])
      .filter(([, v]) => v),
  );
}
function Pager({
  n,
  more,
  go,
}: {
  n: number;
  more: boolean;
  go: (i: number) => void;
}) {
  return (
    <div className="inline">
      <button disabled={!n} onClick={() => go(n - 1)}>
        Trước
      </button>
      Trang {n + 1}
      <button disabled={!more} onClick={() => go(n + 1)}>
        Sau
      </button>
    </div>
  );
}
function Options({ map }: { map: Record<string, string> }) {
  return (
    <>
      {Object.entries(map).map(([k, v]) => (
        <option key={k} value={k}>
          {v}
        </option>
      ))}
    </>
  );
}
function summary(b: Balance) {
  return (
    "Còn phải thu " + vnd(b.outstanding) + " · Cọc khả dụng " + vnd(b.deposit)
  );
}
export function Billing({
  roles,
  savingChange,
  dirtyChange,
  expired,
}: WorkspaceProps) {
  const admin = roles.includes("ADMIN"),
    doctor = roles.includes("DOCTOR");
  const [patient, select] = useState<Patient>(),
    [invoice, detail] = useState<Invoice>(),
    [balance, setBalance] = useState<Balance>();
  const [invoices, setInvoices] = useState<Invoice[]>([]),
    [people, setPeople] = useState<Patient[]>(),
    [query, filter] = useState<Data>({}),
    [page, setPage] = useState(0),
    [more, next] = useState(false);
  const [audit, setAudit] = useState<Audit[]>(),
    [history, show] = useState<Entry[]>(),
    [privileged, privilege] = useState(false),
    [hQuery, setQuery] = useState<Data>({}),
    [hPage, hGo] = useState(0),
    [bPage, bGo] = useState(0);
  const [action, act] = useState(""),
    [line, setLine] = useState<Line>(),
    [source, original] = useState<Entry>(),
    [method, setMethod] = useState(""),
    [options, setOptions] = useState<Service[]>([]),
    [choice, setChoice] = useState(0),
    [hasMore, setMore] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, warn] = useState(""),
    [message, say] = useState(""),
    [pending, hold] = useState<Intent>();
  const lock = useRef(false);
  async function run(job: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    savingChange(true);
    warn("");
    say("");
    try {
      await job();
    } catch (e) {
      if (e === 401 || e === 403) expired(e === 403);
      else
        warn(
          e === 409
            ? "Xung đột phiên bản hoặc số dư. Tải lại và kiểm tra giao dịch."
            : e === 400
              ? "Kiểm tra số tiền, lý do, mã tham chiếu và trạng thái hóa đơn."
              : "Không đọc được kết quả. Kiểm tra lại trước khi thao tác tiếp.",
        );
    } finally {
      lock.current = false;
      setBusy(false);
      savingChange(false);
    }
  }
  function clear() {
    act("");
    setLine(undefined);
    original(undefined);
    dirtyChange(false);
    setMethod("");
    hold(undefined);
  }
  function reset() {
    clear();
    setAudit(undefined);
    show(undefined);
    setBalance(undefined);
    detail(undefined);
    select(undefined);
    setPeople(undefined);
    setInvoices([]);
    bGo(0);
  }
  async function search(lookup: boolean, q: Data = {}, p = 0) {
    if (lookup) {
      const data = await request<{ items: Patient[]; hasMore: boolean }>(
        "patients/list",
        { ...q, page: p + 1 },
      );
      reset();
      setPeople(data.items);
      next(data.hasMore);
    } else {
      const data = await api<Invoice[]>("list", { ...q, page: String(p) });
      reset();
      setInvoices(data);
      next(data.length === 25);
    }
    setPage(p);
    filter(q);
  }
  useEffect(() => {
    void run(() => search(false));
  }, []);
  async function account(person: Patient, i?: Invoice, n = 0) {
    const b = await api<Balance>(person.id + "/finance/summary", {
      invoiceId: i?.id,
      page: String(n),
    });
    reset();
    select(person);
    detail(i);
    setBalance(b);
    bGo(n);
  }
  async function open(id: string) {
    const row = await api<Invoice>(id + "/detail");
    await account(
      {
        id: row.patientId,
        fullName: row.patientName,
        patientCode: row.patientCode,
      },
      row,
    );
  }
  async function ledger(a = false, q: Data = {}, n = 0) {
    const items = await api<Entry[]>(
      patient!.id + "/finance/" + (a ? "audit" : "history"),
      { ...q, page: String(n) },
    );
    show(items);
    privilege(a);
    hGo(n);
    setQuery(q);
    setAudit(undefined);
  }
  async function auditPage(n = 0) {
    setAudit(await api<Audit[]>(invoice!.id + "/audit", { page: String(n) }));
    hGo(n);
    show(undefined);
  }
  async function choices(k: string, n = 0) {
    if (k === "PROCEDURE") {
      const rows = await api<Service[]>(patient!.id + "/procedures", {
        page: String(n),
      });
      setOptions(rows);
      setMore(rows.length === 25);
    } else {
      const rows = await request<{
        items: (Service & { name: string; currentPrice: string })[];
        hasMore: boolean;
      }>("services/list", { page: n + 1 });
      setOptions(
        rows.items.map((s) => ({
          ...s,
          unitPrice: s.currentPrice,
          serviceName: s.name,
        })),
      );
      setMore(rows.hasMore);
    }
    setChoice(n);
  }
  function start(k: string, l?: Line, e?: Entry) {
    void run(async () => {
      if (["PROCEDURE", "MANUAL_SERVICE"].includes(k)) await choices(k);
      act(k);
      setLine(l);
      original(e);
      dirtyChange(true);
    });
  }
  function button(k: string, l?: Line, e?: Entry) {
    return (
      <button
        key={k}
        className={
          ["PAYMENT", "ISSUE"].includes(k)
            ? "primary"
            : ["CANCEL", "REMOVE"].includes(k)
              ? "danger"
              : "secondary"
        }
        onClick={() => start(k, l, e)}
      >
        {k === "DISCOUNT" && l ? "Giảm giá dòng" : commands[k] || entries[k]}
      </button>
    );
  }
  const due = balance?.invoice;
  const canPay = due && due.outstanding !== "0";
  const posting = !!entries[action],
    reversing = action.endsWith("_REVERSAL"),
    external = posting && !reversing && action !== "ALLOCATION";
  const title =
    action === "DISCOUNT" && line
      ? "Giảm giá dòng"
      : commands[action] || entries[action];
  async function submit(x: Intent) {
    if (x.route === "command") {
      const i = await api<Invoice>("command", x.data);
      clear();
      say("Đã lưu " + (i.number || "hóa đơn nháp"));
      detail(i);
      setBalance(undefined);
      setAudit(undefined);
      show(undefined);
      await account(patient!, i).catch(() => warn("Đã lưu. Tải lại số dư."));
    } else {
      const r = await api<Entry>(x.route, x.data);
      clear();
      say("Đã ghi " + r.number);
      show(undefined);
      setBalance(undefined);
      await account(patient!, invoice).catch(() =>
        warn("Đã ghi. Tải lại số dư."),
      );
    }
  }
  async function send(x: Intent) {
    try {
      await submit(x);
    } catch (e) {
      if (typeof e !== "number" || e >= 500) {
        if (!lock.current) return;
        warn("Chưa xác định kết quả. Kiểm tra lại bằng đúng yêu cầu này.");
        return;
      }
      hold(undefined);
      throw e;
    }
  }
  function prepare(form: HTMLFormElement) {
    const data = values(form),
      k = action,
      id = invoice?.id;
    const body: Data = { ...data, requestId: crypto.randomUUID() };
    const descriptions = [
      title,
      patient!.fullName,
      patient!.patientCode,
      invoice?.number,
      line?.serviceName,
      source?.number,
    ];
    if (posting) {
      const limits = [
        ...(["PAYMENT", "ALLOCATION"].includes(k) ? [due!.outstanding] : []),
        ...(source ? [source.remaining!] : []),
      ];
      if (!validateAmount(data.amount, limits)) {
        warn("Số tiền phải là số nguyên dương trong hạn mức.");
        return;
      }
      if (k === "PAYMENT" || k === "ALLOCATION") body.invoiceId = id;
      if (source) body.originalId = source.id;
      descriptions.push(
        vnd(data.amount),
        methods[method],
        data.reference,
        data.reason,
      );
    } else {
      body.kind = k;
      if (k === "CREATE") body.patientId = patient!.id;
      else {
        body.invoiceId = id;
        body.version = invoice!.version;
      }
      if (line) body.itemId = line.id;
      if (data.quantity) body.quantity = Number(data.quantity);
      if (["ISSUE", "CANCEL", "MANUAL_SERVICE"].includes(k))
        body.confirmed = true;
      if (data.discountKind === "NONE") body.value = "0";
      descriptions.push(
        invoice && vnd(invoice.total),
        options.find((s) => s.id === (data.procedureId || data.serviceId))
          ?.serviceName,
        data.quantity,
        data.discountKind,
        data.value,
        data.reason,
      );
    }
    const description = descriptions.filter(Boolean).join(" · ");
    if (!confirm(description + "?")) return;
    const x = {
      route: posting
        ? patient!.id + "/finance/" + k.toLowerCase().replaceAll("_", "-")
        : "command",
      data: body,
      description,
    };
    hold(x);
    void run(() => send(x));
  }
  const draft = invoice?.status === "DRAFT",
    restricted =
      !admin &&
      invoice &&
      (invoice.discountKind !== "NONE" ||
        invoice.items.some(
          (l) => l.priceSource !== "CATALOG" || l.discountKind !== "NONE",
        ));
  return (
    <section className="workspace">
      <h1>Thu ngân</h1>
      <p>Chứng từ nội bộ · VND · Giờ Việt Nam</p>
      <Feedback>{message}</Feedback>
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={busy}>
        {pending ? (
          <>
            <p>{pending.description}</p>
            <button onClick={() => run(() => send(pending))}>
              Kiểm tra lại cùng mã yêu cầu
            </button>
          </>
        ) : action ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              prepare(e.currentTarget);
            }}
          >
            <h2>{title}</h2>
            <strong>
              {patient?.fullName} · {patient?.patientCode} · {invoice?.number}{" "}
              {line?.serviceName}
            </strong>
            {invoice && (
              <p>
                Tổng hóa đơn {vnd(invoice.total)} ·{" "}
                {due && "Còn " + vnd(due.outstanding)}
              </p>
            )}
            {source && (
              <p>
                {source.number} · Gốc {vnd(source.amount)} · Còn{" "}
                {vnd(source.remaining!)}
              </p>
            )}
            {["MANUAL_SERVICE", "PROCEDURE"].includes(action) && (
              <>
                <label>
                  Nguồn thu
                  <Select
                    key={choice}
                    name={action === "PROCEDURE" ? "procedureId" : "serviceId"}
                    required
                  >
                    <option value="">Chọn</option>
                    {options.map((s) => (
                      <option
                        key={s.id}
                        value={s.id}
                        disabled={s.eligible === false}
                      >
                        {s.serviceCode} · {s.serviceName} · {vnd(s.unitPrice)}{" "}
                        {time(s.completedAt)}{" "}
                        {s.eligible === false && "Đã tính"}
                      </option>
                    ))}
                  </Select>
                </label>
                <div className="inline">
                  <button
                    type="button"
                    disabled={!choice}
                    onClick={() => run(() => choices(action, choice - 1))}
                  >
                    Trước
                  </button>
                  <button
                    type="button"
                    disabled={!hasMore}
                    onClick={() => run(() => choices(action, choice + 1))}
                  >
                    Sau
                  </button>
                </div>
              </>
            )}
            {["MANUAL_SERVICE", "QUANTITY"].includes(action) && (
              <label>
                Số lượng
                <input
                  type="number"
                  min={1}
                  max={999999}
                  defaultValue={line?.quantity || 1}
                  name="quantity"
                  required
                />
              </label>
            )}
            {action === "MANUAL_SERVICE" && (
              <label>
                <input type="checkbox" required />
                Dịch vụ riêng đã thực hiện, không trùng thủ thuật
              </label>
            )}
            {action === "LINK" && (
              <label>
                Mã kế hoạch thuộc quyền của tôi
                <input name="planId" required autoComplete="off" />
              </label>
            )}
            {action === "DISCOUNT" && (
              <label>
                Loại giảm
                <Select
                  name="discountKind"
                  required
                  onChange={(e) => setMethod(e.target.value)}
                >
                  <option value="">Chọn</option>
                  <option value="NONE">Bỏ giảm</option>
                  <option value="FIXED">VND</option>
                  <option value="BPS">Điểm cơ bản (100 = 1%)</option>
                </Select>
              </label>
            )}
            {(action === "OVERRIDE" ||
              (action === "DISCOUNT" && method !== "NONE")) && (
              <label>
                {method === "BPS" ? "Điểm cơ bản (0–10000)" : "Giá trị VND"}
                <input
                  required
                  name="value"
                  inputMode="numeric"
                  pattern="0|[1-9][0-9]{0,17}"
                />
              </label>
            )}
            {action === "CANCEL" && (
              <p>
                Hủy không hoàn tiền. Phải xử lý hết các khoản đã thu trước khi
                hủy.
              </p>
            )}
            {posting && (
              <>
                <label>
                  Số tiền VND
                  <input
                    name="amount"
                    inputMode="numeric"
                    pattern="[1-9][0-9]{0,17}"
                    required
                    readOnly={reversing}
                    defaultValue={reversing ? source?.amount : ""}
                  />
                </label>
                <p>
                  Không nhập số thẻ, mật khẩu, PIN hoặc OTP. Chỉ ghi nhận giao
                  dịch đã thực hiện.
                </p>
              </>
            )}
            {external && (
              <label>
                Phương thức
                <Select
                  name="method"
                  required
                  onChange={(e) => setMethod(e.target.value)}
                >
                  <option value="">Chọn</option>
                  <Options map={methods} />
                </Select>
              </label>
            )}
            {external && requiresReference(method) && (
              <label>
                Mã tham chiếu
                <input
                  name="reference"
                  required
                  autoComplete="off"
                  maxLength={80}
                />
              </label>
            )}
            {(["CANCEL", "DISCOUNT", "OVERRIDE", "REFRESH"].includes(action) ||
              (posting && action.includes("_"))) && (
              <label>
                Lý do
                <input required name="reason" maxLength={240} />
              </label>
            )}
            <button>Xác nhận · {title}</button>
            <button
              type="button"
              onClick={() => {
                clear();
                warn("");
              }}
            >
              Đóng biểu mẫu
            </button>
          </form>
        ) : !patient ? (
          <>
            <div className="inline">
              <button onClick={() => run(() => search(false))}>Hóa đơn</button>
              <button onClick={() => run(() => search(true))}>
                Chọn bệnh nhân
              </button>
            </div>
            <form
              className="inline"
              key={people ? "people" : "invoice"}
              onSubmit={(e) => {
                e.preventDefault();
                const q = values(e.currentTarget);
                void run(() => search(!!people, q));
              }}
            >
              <label>
                Tên hoặc mã
                <input
                  name="search"
                  maxLength={80}
                  defaultValue={String(query.search || "")}
                />
              </label>
              {!people && (
                <>
                  <label>
                    Ngày lập
                    <input
                      type="date"
                      name="date"
                      defaultValue={String(query.date || "")}
                    />
                  </label>
                  <label>
                    Trạng thái
                    <Select
                      name="status"
                      defaultValue={String(query.status || "")}
                    >
                      <option value="">Tất cả</option>
                      <option value="DRAFT">Nháp</option>
                      <option value="ISSUED">Đã phát hành</option>
                      <option value="CANCELLED">Đã hủy</option>
                    </Select>
                  </label>
                </>
              )}
              <button>Tìm</button>
            </form>
            <div className="visits">
              {people
                ? people.map((p) => (
                    <button key={p.id} onClick={() => run(() => account(p))}>
                      {p.fullName} · {p.patientCode}
                    </button>
                  ))
                : invoices.map((i) => (
                    <article key={i.id}>
                      <strong>
                        {i.patientName} · {i.patientCode}
                      </strong>
                      <p>
                        {time(i.createdAt)} · {status[i.status]} ·{" "}
                        {vnd(i.total)}
                      </p>
                      <button onClick={() => run(() => open(i.id))}>
                        Xem {i.number || "hóa đơn nháp"}
                      </button>
                    </article>
                  ))}
            </div>
            <Pager
              n={page}
              more={more}
              go={(p) => run(() => search(!!people, query, p))}
            />
          </>
        ) : (
          <>
            <div className="inline">
              <button onClick={() => run(() => search(false))}>
                Danh sách hóa đơn
              </button>
              <button
                onClick={() =>
                  run(() => search(false, { patientId: patient.id }))
                }
              >
                Hóa đơn của bệnh nhân
              </button>
              <button
                onClick={() =>
                  run(() => (invoice ? open(invoice.id) : account(patient)))
                }
              >
                Tải lại số dư
              </button>
            </div>
            <h2>
              {patient.fullName} · {patient.patientCode}
            </h2>
            {balance && (
              <div className="balance">
                <strong>{summary(balance)}</strong>
                {invoice && (
                  <p>
                    {invoice.number || status[invoice.status]} · Tổng{" "}
                    {vnd(invoice.total)}
                  </p>
                )}
                {due && (
                  <p>
                    {status[due.status]} · Đã thu {vnd(due.settled)} · Còn{" "}
                    {vnd(due.outstanding)}
                  </p>
                )}
              </div>
            )}
            {invoice ? (
              <>
                <p>
                  {status[invoice.status]} · {time(invoice.createdAt)} · v
                  {invoice.version} {invoice.hasPlan && "· Có liên kết"}{" "}
                  {invoice.replacementFor && "· Bản thay thế"}
                </p>
                {invoice.issuedAt && <p>Phát hành {time(invoice.issuedAt)}</p>}
                {invoice.cancelledAt && (
                  <p>Đã hủy {time(invoice.cancelledAt)}</p>
                )}
                {restricted && draft && (
                  <p>
                    Cần quản trị viên kiểm tra lại giá và chiết khấu khi sửa.
                  </p>
                )}
                <div className="visits">
                  {invoice.items.map((l) => (
                    <article key={l.id}>
                      <strong>
                        {l.serviceCode} · {l.serviceName}
                      </strong>
                      <p>
                        {l.procedureId ? "Thủ thuật" : "Dịch vụ riêng"} ·{" "}
                        {l.priceSource} · {l.quantity} × {vnd(l.unitPrice)}
                      </p>
                      <p>
                        Giảm {vnd(l.reduction)} · Còn {vnd(l.net)}
                      </p>
                      {draft && !restricted && (
                        <div className="inline">
                          {!l.procedureId && button("QUANTITY", l)}
                          {button("REMOVE", l)}
                          {admin &&
                            ["DISCOUNT", "REFRESH", "OVERRIDE"].map((k) =>
                              button(k, l),
                            )}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
                <p>
                  Tạm tính {vnd(invoice.subtotal)} · Giảm theo dòng{" "}
                  {vnd(invoice.lineDiscount)} · Giảm hóa đơn{" "}
                  {vnd(invoice.invoiceDiscount)}
                </p>
                <div className="inline">
                  {draft && (
                    <>
                      {!restricted && (
                        <>
                          {button("PROCEDURE")}
                          {button("MANUAL_SERVICE")}
                          {admin && button("DISCOUNT")}
                          {doctor &&
                            button(invoice.hasPlan ? "UNLINK" : "LINK")}
                        </>
                      )}
                      {invoice.items.length > 0 && button("ISSUE")}
                    </>
                  )}
                  {(draft || (admin && invoice.status === "ISSUED")) &&
                    button("CANCEL")}
                  {invoice.status === "CANCELLED" && admin && button("REPLACE")}
                  {admin && (
                    <button onClick={() => run(() => auditPage())}>
                      Nhật ký hóa đơn
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                {button("CREATE")}
                {balance && (
                  <>
                    <h3>Hóa đơn còn nợ</h3>
                    {balance.invoices.map((i) => (
                      <button key={i.id} onClick={() => run(() => open(i.id))}>
                        {i.number} · {vnd(i.outstanding)}
                      </button>
                    ))}
                    <Pager
                      n={bPage}
                      more={balance.invoices.length === 25}
                      go={(n) => run(() => account(patient, undefined, n))}
                    />
                  </>
                )}
              </>
            )}
            {balance && (
              <div className="inline">
                {canPay && button("PAYMENT")}
                {button("DEPOSIT")}
                <button
                  onClick={() => run(() => ledger(false, { kind: "DEPOSIT" }))}
                >
                  Các khoản cọc
                </button>
                <button onClick={() => run(() => ledger())}>
                  Lịch sử thu chi
                </button>
                {invoice && (
                  <button
                    onClick={() =>
                      run(() => ledger(false, { invoiceId: invoice.id }))
                    }
                  >
                    Giao dịch hóa đơn
                  </button>
                )}
                {admin && (
                  <button onClick={() => run(() => ledger(true))}>
                    Nhật ký tài chính
                  </button>
                )}
              </div>
            )}
            {audit && (
              <>
                <h3>Nhật ký hóa đơn</h3>
                {audit.map((a) => (
                  <article key={a.version}>
                    {time(a.at)} · {commands[a.kind]} · v{a.version} ·{" "}
                    {a.actorId} {a.reason}
                    {[a.changes.before, a.changes.after].map(
                      (x, i) =>
                        x && (
                          <details key={i}>
                            <summary>
                              {i ? "Sau" : "Trước"} · {vnd(x.total)}
                            </summary>
                            {x.items.map((l) => (
                              <p key={l.id}>
                                {l.serviceCode} · {l.serviceName} · {l.quantity}{" "}
                                × {vnd(l.unitPrice)} · Giảm {vnd(l.reduction)}
                              </p>
                            ))}
                            <p>Giảm hóa đơn {vnd(x.invoiceDiscount)}</p>
                          </details>
                        ),
                    )}
                  </article>
                ))}
                <Pager
                  n={hPage}
                  more={audit.length === 25}
                  go={(n) => run(() => auditPage(n))}
                />
              </>
            )}
            {history && (
              <>
                <h3>{privileged ? "Nhật ký tài chính" : "Lịch sử thu chi"}</h3>
                <form
                  key={JSON.stringify(hQuery)}
                  className="inline"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const data = values(e.currentTarget);
                    if (data.from)
                      data.from = new Date(
                        data.from + "T00:00:00+07:00",
                      ).toISOString();
                    if (data.to)
                      data.to = new Date(
                        Date.parse(data.to + "T00:00:00+07:00") + 86400000,
                      ).toISOString();
                    if (hQuery.invoiceId)
                      data.invoiceId = String(hQuery.invoiceId);
                    void run(() => ledger(privileged, data));
                  }}
                >
                  <label>
                    Số phiếu
                    <input
                      name="number"
                      defaultValue={String(hQuery.number || "")}
                    />
                  </label>
                  <label>
                    Loại
                    <Select
                      name="kind"
                      defaultValue={String(hQuery.kind || "")}
                    >
                      <option value="">Tất cả</option>
                      <Options map={entries} />
                    </Select>
                  </label>
                  <label>
                    Phương thức
                    <Select
                      name="method"
                      defaultValue={String(hQuery.method || "")}
                    >
                      <option value="">Tất cả</option>
                      <Options map={methods} />
                    </Select>
                  </label>
                  <label>
                    Từ ngày
                    <input
                      type="date"
                      name="from"
                      defaultValue={
                        hQuery.from
                          ? new Date(Date.parse(String(hQuery.from)) + 25200000)
                              .toISOString()
                              .slice(0, 10)
                          : ""
                      }
                    />
                  </label>
                  <label>
                    Đến hết
                    <input
                      type="date"
                      name="to"
                      defaultValue={
                        hQuery.to ? String(hQuery.to).slice(0, 10) : ""
                      }
                    />
                  </label>
                  <button>Lọc giao dịch</button>
                </form>
                {history.map((e) => (
                  <article key={e.id}>
                    <strong>
                      {e.number} · {entries[e.kind]} · {vnd(e.amount)}
                    </strong>
                    <p>
                      {time(e.postedAt)} ·{" "}
                      {e.method ? methods[e.method] : "Nội bộ"} {e.reference}{" "}
                      {e.invoice?.number}{" "}
                      {e.original && "· Gốc " + e.original.number}
                    </p>
                    {e.remaining != null && <p>Còn {vnd(e.remaining)}</p>}
                    {privileged && e.snapshot && (
                      <p>
                        {e.actorId} · {e.reason} · {summary(e.snapshot.before)}{" "}
                        → {summary(e.snapshot.after)}
                      </p>
                    )}
                    {e.remaining && BigInt(e.remaining) > 0n && (
                      <div className="inline">
                        {canPay &&
                          e.kind === "DEPOSIT" &&
                          button("ALLOCATION", undefined, e)}
                        {admin &&
                          ["DEPOSIT", "PAYMENT"].includes(e.kind) &&
                          button(e.kind + "_REFUND", undefined, e)}
                        {admin &&
                          e.remaining === e.amount &&
                          ["DEPOSIT", "PAYMENT", "ALLOCATION"].includes(
                            e.kind,
                          ) &&
                          button(e.kind + "_REVERSAL", undefined, e)}
                      </div>
                    )}
                  </article>
                ))}
                <Pager
                  n={hPage}
                  more={history.length === 25}
                  go={(n) => run(() => ledger(privileged, hQuery, n))}
                />
              </>
            )}
          </>
        )}
      </fieldset>
    </section>
  );
}
