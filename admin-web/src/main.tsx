import { useState, useEffect, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { QRCodeSVG } from "qrcode.react";
import { google } from "./google";
import "./style.css";

const roles = {
  DOCTOR: "Bác sĩ",
  RECEPTIONIST: "Lễ tân",
  ASSISTANT: "Trợ lý",
  ADMIN: "Quản trị viên",
};
type Role = keyof typeof roles;
type Member = {
  id: string;
  name: string;
  username: string;
  self: boolean;
  roles: Role[];
  pausedRoles: Role[];
  activatedAt?: string;
  intendedRole: Role;
};
type Audit = {
  id: string;
  action: string;
  time: string;
  success: boolean;
  targetId: string;
  actorId: string;
};
type Status = {
  stage: string;
  username: string;
  admin: boolean;
  clinic: string;
  recent: boolean;
  force: boolean;
  enrolled: boolean;
};
type Reply = {
  temporary?: string;
  codes?: string[];
  manual?: string;
  uri?: string;
  nonce?: string;
};
type Data = Record<string, unknown>;
const labels: Record<string, string> = {
  login: "Đăng nhập",
  password: "Đổi mật khẩu ban đầu",
  link: "Liên kết Google",
  challenge: "Xác minh đăng nhập",
  enroll: "Thiết lập xác thực hai bước",
  activate: "Kích hoạt tài khoản",
  list: "Nhân viên",
  invite: "Thêm nhân viên",
  audit: "Nhật ký bảo mật",
  security: "Bảo mật cá nhân",
  policy: "Chính sách MFA",
};
async function api<T>(action: string, payload: Data = {}): Promise<T> {
  const response = await fetch("/api/v1/staff", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-PiDental": "admin" },
    body: JSON.stringify({ action, ...payload }),
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!response.ok) throw response.status;
  return response.json();
}
function RoleSelect() {
  return (
    <label>
      Vai trò
      <select name="role">
        {Object.entries(roles).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
}
function App() {
  const [user, setUser] = useState<Status>(),
    [tab, setTab] = useState("security"),
    [busy, setBusy] = useState(true),
    [message, setMessage] = useState(""),
    [reply, setReply] = useState<Reply>({}),
    [rows, setRows] = useState<Member[]>([]),
    [events, setEvents] = useState<Audit[]>([]),
    [page, setPage] = useState(1),
    [more, setMore] = useState(false),
    [search, setSearch] = useState("");
  const screen = user?.stage === "active" ? tab : (user?.stage ?? "login");
  async function refresh(next = tab, p = 1, q = "") {
    const current = await api<Status>("status");
    setUser(current);
    if (!current.admin) next = "security";
    setTab(next);
    setSearch(q);
    setPage(p);
    if (next === "list" || next === "audit") {
      const data = await api<{ items: Member[] | Audit[]; more: boolean }>(
        next,
        { page: p, name: q },
      );
      setMore(data.more);
      if (next === "list") setRows(data.items as Member[]);
      else setEvents(data.items as Audit[]);
    }
  }
  function clear() {
    setUser(undefined);
    setTab("security");
    setRows([]);
    setEvents([]);
    setReply({});
    setSearch("");
  }
  async function run(
    action: string,
    data: Data = {},
    next = tab,
    p = 1,
    q = "",
  ) {
    setBusy(true);
    setMessage("");
    try {
      if (action === "logout") {
        await api(action);
        clear();
        return;
      }
      if (action === "link") {
        const proof = await google();
        if (!proof) return;
        data = { proof, code: reply.nonce };
      }
      const response = action === "view" ? {} : await api<Reply>(action, data);
      setReply(response);
      await refresh(next, p, q);
      if (!["view", "begin", "enroll"].includes(action))
        setMessage("Đã hoàn tất.");
    } catch (e) {
      if (action === "view" && e === 401) {
        clear();
        return;
      }
      if (e === 403 || e === 401) {
        try {
          await refresh("security");
        } catch {
          clear();
        }
      }
      setMessage(
        e === 429
          ? "Quá nhiều lần thử. Vui lòng đợi 10 phút."
          : e === 401
            ? "Thông tin đăng nhập hoặc mã xác minh không đúng."
            : e === 403
              ? "Không đủ quyền hoặc phiên đã hết hạn. Hãy đăng nhập lại."
              : e === 409
                ? "Không thể thực hiện vì xung đột tài khoản."
                : "Không thể hoàn tất. Kiểm tra kết nối và thử lại.",
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void run("view");
  }, []);
  function submit(action: string, extra: Data = {}) {
    return (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.currentTarget));
      if (action === "list")
        return void run("view", {}, "list", 1, String(data.name));
      if (
        ["grant", "remove"].includes(action) &&
        !confirm("Xác nhận thay đổi quyền nhân viên?")
      )
        return;
      e.currentTarget.reset();
      void run(action, { ...data, ...extra });
    };
  }
  const button = (
    text: string,
    action: string,
    data: Data = {},
    warning?: string,
  ) => (
    <button
      onClick={() => {
        if (!warning || confirm(warning)) void run(action, data);
      }}
    >
      {text}
    </button>
  );
  const setup = reply.manual ? (
    <form onSubmit={submit("confirm")}>
      <p>
        Quét mã bằng Google Authenticator hoặc nhập khóa bên dưới trong 5 phút.
        Không chia sẻ khóa.
      </p>
      <QRCodeSVG value={reply.uri!} size={180} />
      <code>{reply.manual}</code>
      <label>
        Mã 6 chữ số
        <input required name="code" inputMode="numeric" pattern="[0-9]{6}" />
      </label>
      <button>Xác nhận mã</button>
    </form>
  ) : (
    button("Thiết lập MFA", "enroll")
  );
  const active = user?.stage === "active";
  return (
    <>
      <header>
        <strong>
          <b>π</b> PiDental
        </strong>
        <span>{user?.clinic ?? "Quản trị phòng khám"}</span>
        {user && (
          <button disabled={busy} onClick={() => run("logout")}>
            Đăng xuất
          </button>
        )}
      </header>
      <main className={active ? "wide" : ""}>
        <fieldset disabled={busy}>
          {active && (
            <nav>
              {(user.admin
                ? ["list", "invite", "audit", "policy", "security"]
                : ["security"]
              ).map((key) => (
                <button
                  key={key}
                  aria-pressed={tab === key}
                  onClick={() => run("view", {}, key)}
                >
                  {labels[key]}
                </button>
              ))}
            </nav>
          )}
          <section>
            <small>{user?.username ?? "CỔNG NHÂN VIÊN"}</small>
            <h1>{labels[screen]}</h1>
            <div role="status">{busy ? "Đang xử lý…" : message}</div>
            {user && !user.recent && (
              <p>
                Đăng nhập lại để thay đổi thông tin bảo mật hoặc quyền truy cập.
              </p>
            )}
            {reply.temporary || reply.codes ? (
              <aside>
                <h2>
                  {reply.temporary
                    ? "Mật khẩu dùng một lần · 24 giờ"
                    : "Mã khôi phục dùng một lần"}
                </h2>
                <p>
                  Lưu ở nơi an toàn ngay bây giờ. Các mã chỉ hiển thị lần này.
                </p>
                <code>{reply.temporary ?? reply.codes?.join("\n")}</code>
                <button onClick={() => setReply({})}>Đã lưu an toàn</button>
              </aside>
            ) : (
              <>
                {["login", "password", "invite"].includes(screen) && (
                  <form key={screen} onSubmit={submit(screen)}>
                    {screen === "invite" && (
                      <>
                        <label>
                          Họ và tên
                          <input name="name" required maxLength={120} />
                        </label>
                        <RoleSelect />
                      </>
                    )}
                    {screen !== "password" && (
                      <label>
                        Tên đăng nhập
                        <input
                          name="username"
                          required
                          autoComplete="username"
                          pattern="[A-Za-z0-9][A-Za-z0-9._\\-]{2,63}"
                        />
                      </label>
                    )}
                    {screen !== "invite" && (
                      <label>
                        {screen === "login"
                          ? "Mật khẩu"
                          : "Mật khẩu mới · tối thiểu 15 ký tự"}
                        <input
                          type="password"
                          name="password"
                          required
                          minLength={screen === "login" ? 1 : 15}
                          maxLength={512}
                          autoComplete={
                            screen === "login"
                              ? "current-password"
                              : "new-password"
                          }
                        />
                      </label>
                    )}
                    <button>{labels[screen]}</button>
                  </form>
                )}
                {screen === "link" && (
                  <>
                    <p>
                      Chọn tài khoản Google của chính bạn. Nếu đã là bệnh nhân,
                      hãy dùng tài khoản hiện có để giữ quyền truy cập.
                    </p>
                    {reply.nonce
                      ? button("Chọn tài khoản Google", "link")
                      : button("Bắt đầu liên kết", "begin")}
                  </>
                )}
                {screen === "activate" && button("Kích hoạt", "activate")}
                {screen === "challenge" && (
                  <form onSubmit={submit("challenge")}>
                    <label>
                      Mã xác thực hoặc mã khôi phục
                      <input
                        required
                        name="code"
                        autoComplete="one-time-code"
                      />
                    </label>
                    <button>Xác minh</button>
                  </form>
                )}
                {screen === "enroll" && setup}
                {screen === "security" && (
                  <>
                    <p>
                      Đã kích hoạt · Google đã liên kết · MFA{" "}
                      {user?.enrolled ? "đã bật" : "chưa bật"}
                    </p>
                    {user?.enrolled
                      ? button(
                          "Tạo lại mã khôi phục",
                          "codes",
                          {},
                          "Hủy toàn bộ mã cũ?",
                        )
                      : setup}
                    <hr />
                    {button("Đăng xuất các phiên Web khác", "revoke")}
                  </>
                )}
                {screen === "policy" && (
                  <>
                    <p>
                      Yêu cầu MFA cho mọi tài khoản nhân viên đăng nhập bằng mật
                      khẩu tại phòng khám. Không áp dụng cho Google trên điện
                      thoại. Tắt yêu cầu vẫn giữ MFA đã đăng ký.
                    </p>
                    {user?.enrolled ? (
                      button(
                        user.force ? "Tắt yêu cầu MFA" : "Bật yêu cầu MFA",
                        user.force ? "relax" : "force",
                        {},
                        "Áp dụng ngay cho cả các phiên hiện tại?",
                      )
                    ) : (
                      <p>Hãy thiết lập MFA cá nhân trước.</p>
                    )}
                  </>
                )}
                {screen === "list" && (
                  <>
                    <form className="inline" onSubmit={submit("list")}>
                      <input
                        name="name"
                        aria-label="Tìm nhân viên"
                        placeholder="Tên hoặc tên đăng nhập"
                        defaultValue={search}
                      />
                      <button>Tìm</button>
                    </form>
                    {!rows.length && <p>Không tìm thấy nhân viên.</p>}
                    {rows.map((m) => (
                      <details key={m.id}>
                        <summary>
                          {m.name} · {m.username} —{" "}
                          {m.pausedRoles.length
                            ? "Tạm dừng"
                            : m.activatedAt
                              ? m.roles.map((r) => roles[r]).join(", ") ||
                                "Chưa có quyền"
                              : "Chờ kích hoạt · " + roles[m.intendedRole]}
                        </summary>
                        {m.self ? (
                          <p>Tài khoản hiện tại</p>
                        ) : (
                          <>
                            {m.activatedAt &&
                              (m.pausedRoles.length ? (
                                button(
                                  "Khôi phục quyền",
                                  "resume",
                                  { target: m.id },
                                  "Khôi phục các vai trò trước khi tạm dừng?",
                                )
                              ) : (
                                <>
                                  {(["grant", "remove"] as const).map((a) => (
                                    <form
                                      key={a}
                                      className="inline"
                                      onSubmit={submit(a, { target: m.id })}
                                    >
                                      <RoleSelect />
                                      <button>
                                        {a === "grant"
                                          ? "Cấp quyền"
                                          : "Thu hồi"}
                                      </button>
                                    </form>
                                  ))}
                                  {button(
                                    "Tạm dừng",
                                    "pause",
                                    { target: m.id },
                                    "Thu hồi quyền nhân viên và đóng các phiên Web?",
                                  )}
                                </>
                              ))}
                            {["reset", "clear"].map((a) => (
                              <div key={a}>
                                {button(
                                  a === "reset"
                                    ? "Cấp lại mật khẩu"
                                    : "Đặt lại MFA",
                                  a,
                                  { target: m.id, code: "VERIFIED_LOSS" },
                                  "Xác nhận đã kiểm tra danh tính và xác minh mất phương thức đăng nhập? Các phiên Web sẽ bị đóng.",
                                )}
                              </div>
                            ))}
                          </>
                        )}
                      </details>
                    ))}
                  </>
                )}
                {screen === "audit" && (
                  <>
                    {!events.length && <p>Chưa có sự kiện.</p>}
                    {events.map((e) => (
                      <details key={e.id}>
                        <summary>
                          {new Date(e.time).toLocaleString("vi-VN")} ·{" "}
                          {e.action} · {e.success ? "Thành công" : "Từ chối"}
                        </summary>
                        Người thực hiện {e.actorId ?? "—"} · Tài khoản{" "}
                        {e.targetId ?? "—"}
                      </details>
                    ))}
                  </>
                )}
                {["audit", "list"].includes(screen) && (
                  <footer>
                    <button
                      disabled={page === 1}
                      onClick={() => run("view", {}, tab, page - 1, search)}
                    >
                      Trước
                    </button>{" "}
                    Trang {page}{" "}
                    <button
                      disabled={!more}
                      onClick={() => run("view", {}, tab, page + 1, search)}
                    >
                      Sau
                    </button>
                  </footer>
                )}
              </>
            )}
          </section>
        </fieldset>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
