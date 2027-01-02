import { Select } from "./select";
import { useState, type FormEvent } from "react";
import { translate, type Area, type Row, type Save, type Data } from "./domain";
import { request } from "./api";
type FormProps = { save: Save; mark: (dirty: boolean) => void };
export function Lookup({
  patients = false,
  row,
  optional = false,
}: {
  patients?: boolean;
  row?: Row;
  optional?: boolean;
}) {
  const [term, search] = useState(patients ? (row?.fullName ?? "") : ""),
    [items, set] = useState<Row[]>([]),
    [page, move] = useState(1),
    [more, next] = useState(false),
    [state, message] = useState(""),
    [pending, wait] = useState(false);
  async function find(p: number) {
    wait(true);
    set([]);
    message("Đang tìm…");
    try {
      const result = await request<{ items: Row[]; hasMore: boolean }>(
        (patients ? "patients" : "categories") + "/list",
        { search: term, page: p },
      );
      set(result.items);
      move(p);
      next(result.hasMore);
      message(result.items.length ? "" : "Không có kết quả.");
    } catch {
      message("Không thể tra cứu. Kiểm tra phiên đăng nhập.");
    } finally {
      wait(false);
    }
  }
  return (
    <div>
      <label>
        {patients ? "Tra cứu bệnh nhân" : "Tra cứu nhóm dịch vụ"}
        <input
          type="search"
          value={term}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (!pending) void find(1);
            }
          }}
        />
      </label>
      <button type="button" disabled={pending} onClick={() => void find(1)}>
        Tra cứu
      </button>
      {page > 1 && (
        <button
          disabled={pending}
          type="button"
          onClick={() => void find(page - 1)}
        >
          Trước
        </button>
      )}
      {more && (
        <button
          disabled={pending}
          type="button"
          onClick={() => void find(page + 1)}
        >
          Sau
        </button>
      )}
      <span role="status">{state}</span>
      <label>
        {patients ? "Chọn bệnh nhân" : "Chọn nhóm dịch vụ"}
        <Select
          required={!optional}
          name={patients ? "patientId" : "categoryId"}
          defaultValue={patients ? "" : String(row?.categoryId ?? "")}
        >
          <option value="">
            {optional ? "Tất cả nhóm" : "Chọn kết quả tra cứu"}
          </option>
          {!patients && row && (
            <option value={String(row.categoryId)}>
              {String(row.categoryName)}
            </option>
          )}
          {items
            .filter((r) => patients || r.id !== row?.categoryId)
            .map((r) => (
              <option key={r.id} value={r.id}>
                {patients
                  ? [r.patientCode, r.fullName, r.dateOfBirth, r.phoneNumber]
                      .filter(Boolean)
                      .join(" · ")
                  : r.name}
              </option>
            ))}
        </Select>
      </label>
    </div>
  );
}
export function Editor({
  area,
  row,
  save,
  mark,
}: FormProps & { area: Area; row?: Row }) {
  const [submissionId] = useState(() => crypto.randomUUID());
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data: Data = Object.fromEntries(new FormData(e.currentTarget));
    for (const [k, v] of Object.entries(data)) {
      if (v === "") data[k] = null;
      else if (k === "estimatedDurationMinutes" || k === "sortOrder")
        data[k] = Number(v);
    }
    if (row) data.version = row.version;
    if (!row && area === "services") data.submissionId = submissionId;
    if (area === "members" && !confirm("Thêm tài khoản này vào phòng khám?"))
      return;
    save(
      area +
        "/" +
        (row ? row.id + "/edit" : area === "members" ? "add" : "create"),
      data,
    );
  }
  function input(
    name: string,
    label: string,
    type = "text",
    maxLength = 150,
    required = false,
  ) {
    return (
      <label>
        {label}
        <input
          name={name}
          type={type}
          maxLength={maxLength}
          required={required}
          defaultValue={String(row?.[name] ?? "")}
        />
      </label>
    );
  }
  return (
    <form
      className="editor"
      autoComplete="off"
      onChange={() => mark(true)}
      onSubmit={submit}
    >
      <h2>{row ? "Chỉnh sửa" : "Tạo mới"}</h2>
      {area === "members" ? (
        input("userId", "UUID tài khoản đã xác minh", "text", 36, true)
      ) : area === "patients" ? (
        <>
          {input("fullName", "Họ và tên", "text", 150, true)}
          {input("dateOfBirth", "Ngày sinh", "date")}
          <label>
            Giới tính
            <Select name="gender" defaultValue={String(row?.gender ?? "")}>
              <option value="">Chưa cung cấp</option>
              <option value="MALE">Nam</option>
              <option value="FEMALE">Nữ</option>
              <option value="OTHER">Khác</option>
            </Select>
          </label>
          {input("phoneNumber", "Điện thoại", "tel", 30)}
          {input("email", "Email", "email", 254)}
          {input("address", "Địa chỉ", "text", 300)}
          {input("emergencyContactName", "Liên hệ khẩn cấp")}
          {input("emergencyContactPhone", "Điện thoại khẩn cấp", "tel", 30)}
          <label>
            Ghi chú hành chính
            <textarea
              name="administrativeNotes"
              maxLength={1000}
              defaultValue={String(row?.administrativeNotes ?? "")}
            />
          </label>
        </>
      ) : (
        <>
          {input(
            "name",
            area === "categories" ? "Tên nhóm" : "Tên dịch vụ",
            "text",
            150,
            true,
          )}
          <label>
            Mô tả
            <textarea
              name="description"
              maxLength={1000}
              defaultValue={String(row?.description ?? "")}
            />
          </label>
          {area === "categories" ? (
            <label>
              Thứ tự
              <input
                type="number"
                required
                name="sortOrder"
                min={0}
                max={999999}
                defaultValue={Number(row?.sortOrder ?? 0)}
              />
            </label>
          ) : (
            <>
              <Lookup row={row} />
              <label>
                Đơn giá (VND)
                <input
                  required
                  inputMode="numeric"
                  pattern="0|[1-9][0-9]{0,11}"
                  name="currentPrice"
                  defaultValue={String(row?.currentPrice ?? "")}
                />
              </label>
              <label>
                Thời lượng (phút)
                <input
                  type="number"
                  min={1}
                  max={1440}
                  name="estimatedDurationMinutes"
                  defaultValue={String(row?.estimatedDurationMinutes ?? "")}
                />
              </label>
            </>
          )}
        </>
      )}
      <button>Lưu</button>
    </form>
  );
}
export function Membership({ row, save }: { row: Row; save: Save }) {
  const prefix = "members/" + row.id + "/";
  if (row.status === "REVOKED") return <p>Đã thu hồi vĩnh viễn.</p>;
  return (
    <>
      {row.status === "ACTIVE" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const role = String(new FormData(e.currentTarget).get("role"));
            const revoke = row.roles?.includes(role);
            if (
              confirm(
                (revoke ? "Thu hồi" : "Cấp") +
                  " vai trò " +
                  translate(role) +
                  "?",
              )
            )
              save(prefix + (revoke ? "revoke" : "grant"), { role });
          }}
        >
          <label>
            Vai trò
            <Select name="role">
              {["ADMIN", "DOCTOR", "RECEPTIONIST", "ASSISTANT", "PATIENT"].map(
                (r) => (
                  <option key={r} value={r}>
                    {row.roles?.includes(r) ? "Thu hồi" : "Cấp"} ·{" "}
                    {translate(r)}
                  </option>
                ),
              )}
            </Select>
          </label>
          <button>Thay đổi vai trò</button>
        </form>
      )}
      {["REVOKED", row.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE"].map(
        (status) => (
          <button
            key={status}
            onClick={() => {
              if (
                confirm(
                  "Chuyển trạng thái thành viên sang " +
                    translate(status) +
                    (status === "REVOKED" ? " vĩnh viễn?" : "?"),
                )
              )
                save(prefix + "status", { status });
            }}
          >
            {status === "REVOKED"
              ? "Thu hồi vĩnh viễn"
              : status === "ACTIVE"
                ? "Kích hoạt lại"
                : "Tạm dừng"}
          </button>
        ),
      )}
    </>
  );
}
export function Revoke({ row, save }: { row: Row; save: Save }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm("Thu hồi quyền truy cập hồ sơ này?"))
          save(
            "access/" + row.id + "/revoke",
            Object.fromEntries(new FormData(e.currentTarget)),
          );
      }}
    >
      <label>
        Lý do thu hồi
        <Select name="reason" required>
          <option value="">Chọn lý do</option>
          <option value="CONSENT_WITHDRAWN">Rút lại đồng ý</option>
          <option value="AUTHORITY_ENDED">Hết thẩm quyền</option>
          <option value="CORRECTION">Đính chính</option>
        </Select>
      </label>
      <button>Thu hồi quyền</button>
    </form>
  );
}
const bases: Record<string, string> = {
  SELF: "IDENTITY",
  PARENT: "PARENTAL_AUTHORITY",
  LEGAL_GUARDIAN: "GUARDIANSHIP",
  SPOUSE: "CONSENT",
  OTHER_AUTHORIZED_PERSON: "CONSENT",
};
export function Review({ row, save, mark }: FormProps & { row: Row }) {
  const prefix = "access/" + row.id + "/",
    relationship = row.relationship!,
    basis = bases[relationship],
    consent = basis === "CONSENT",
    authority = ["PARENTAL_AUTHORITY", "GUARDIANSHIP"].includes(basis);
  function approve(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (
      confirm(
        "Cấp quyền đọc hồ sơ và các quyền lịch hẹn đã chọn cho tài khoản này?",
      )
    )
      save(prefix + "approve", {
        patientId: form.get("patientId"),
        relationship,
        basis,
        method: "IN_PERSON",
        identity: "VERIFIED",
        patientMatch: "VERIFIED",
        relationshipCheck: "VERIFIED",
        authority: authority ? "VERIFIED" : "NOT_APPLICABLE",
        consent: consent ? "VERIFIED" : "NOT_APPLICABLE",
        appointments: form.get("rights") !== "none",
        manageAppointments: form.get("rights") === "manage",
        cccd: form.get("cccd") ?? undefined,
      });
  }
  return (
    <>
      {row.status === "PENDING" && (
        <>
          <form
            autoComplete="off"
            onChange={() => mark(true)}
            onSubmit={approve}
          >
            <h2>Đối chiếu trực tiếp</h2>
            <Lookup patients row={row} />
            {row.requiresCccd && (
              <label>
                Số căn cước trên bản gốc
                <input
                  required
                  name="cccd"
                  inputMode="numeric"
                  pattern="[0-9]{12}"
                />
              </label>
            )}
            {[
              "Đã kiểm tra giấy tờ gốc trực tiếp",
              "Đã đối chiếu chính xác hồ sơ",
              "Đã xác minh quan hệ " + translate(relationship),
              ...(authority ? ["Đã xác minh thẩm quyền đại diện"] : []),
              ...(consent ? ["Đã xác minh sự đồng ý"] : []),
            ].map((t) => (
              <label key={t} className="check">
                <input required type="checkbox" />
                {t}
              </label>
            ))}
            <label>
              Quyền lịch hẹn
              <Select name="rights">
                <option value="none">Không cấp</option>
                <option value="read">Xem và đặt lịch</option>
                <option value="manage">Xem, đặt và quản lý lịch</option>
              </Select>
            </label>
            <button>Duyệt liên kết</button>
          </form>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const [action, reason] = String(
                new FormData(e.currentTarget).get("decision"),
              ).split("/");
              if (confirm("Xác nhận quyết định này?"))
                save(
                  prefix + action,
                  action === "reject" ? { reason } : { question: reason },
                );
            }}
          >
            <label>
              Quyết định khác
              <Select name="decision" required>
                <option value="">Chọn quyết định</option>
                <option value="question/IDENTITY">Bổ sung danh tính</option>
                <option value="question/AUTHORITY">Bổ sung thẩm quyền</option>
                <option value="reject/INSUFFICIENT_EVIDENCE">
                  Từ chối · Thiếu bằng chứng
                </option>
                <option value="reject/NO_AUTHORITY">
                  Từ chối · Không có thẩm quyền
                </option>
              </Select>
            </label>
            <button>Gửi quyết định</button>
          </form>
        </>
      )}
      <button
        onClick={() => {
          if (confirm("Kết thúc yêu cầu đã đủ 30 ngày?"))
            save(prefix + "expire", {});
        }}
      >
        Đánh dấu hết hạn
      </button>
    </>
  );
}
