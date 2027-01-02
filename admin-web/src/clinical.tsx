import { Select } from "./select";
import { Feedback } from "./brand";
import { useState, useRef } from "react";
import { request } from "./api";
import type { Data } from "./domain";
import { arches, faces, kinds, surfaces, type Target } from "./dental";
import { Targets, fields, states, when, type Service } from "./dental-controls";
import { Plans } from "./plans";
const notes = {
  conditions: "Bệnh nền",
  history: "Tiền sử",
  medication: "Thuốc đang dùng",
  precautions: "Lưu ý an toàn",
  historyNotes: "Ghi chú tiền sử",
  complaint: "Lý do khám",
  illness: "Bệnh sử",
  extraoral: "Ngoài miệng",
  intraoral: "Trong miệng",
  dental: "Khám răng",
  periodontal: "Nha chu",
  assessment: "Nhận định",
  recommendations: "Khuyến nghị",
  followUp: "Tái khám",
  notes: "Ghi chú",
};
type Finding = {
  tooth: number;
  kind: string;
  surface?: string;
  notes?: string;
  grade?: string;
};
type Diagnosis = {
  position?: number;
  description: string;
  uncertain: boolean;
  tooth?: number;
  code?: string;
  notes?: string;
};
type Allergy = { substance: string; reaction?: string };
type Procedure = {
  id: string;
  version: number;
  status: string;
  serviceName: string;
  serviceId: string;
  clinicalNotes?: string;
  outcomeNotes?: string;
  teeth: Target[];
  diagnosisIds: string[];
  startedAt?: string;
  completedAt?: string;
  cancellationReason?: string;
  explanation?: string;
  events: { action: string; createdAt: string; changes: string[] }[];
};
export type RecordView = Partial<Record<keyof typeof notes, string>> & {
  id: string;
  version: number;
  status: string;
  performingDoctor: string;
  dentition: string;
  allergyStatus?: string;
  allergyConfirmed: boolean;
  allergies: Allergy[];
  findings: Finding[];
  diagnoses: Diagnosis[];
  procedures: Procedure[];
  signedAt?: string;
  addenda: {
    sequence: number;
    reason: string;
    content: string;
    createdAt: string;
  }[];
};
type History = {
  visits: number;
  completed: number;
  next?: string;
  entries: {
    domain: string;
    source: string;
    key: string;
    at: string;
    kind: string;
    description: string;
    status: string;
    targets: string;
    encounter?: string;
    relatedPlans: string[];
    snapshot?: RecordView;
  }[];
};
type Props = {
  initial: RecordView;
  services: Service[];
  patient: string;
  back: () => void;
  run: (fn: () => Promise<void>) => void;
  dirtyChange: (b: boolean) => void;
};
const allergyLabels: Record<string, string> = {
  KNOWN: "Có dị ứng",
  NONE: "Không dị ứng",
  UNKNOWN: "Chưa rõ",
};
const actions: Record<string, string> = {
  CREATE: "Thêm thủ thuật",
  RECORD: "Ghi nhận đã làm",
  EDIT: "Sửa thủ thuật",
  START: "Bắt đầu thủ thuật",
  COMPLETE: "Hoàn tất thủ thuật",
  CANCEL: "Hủy thủ thuật",
};
export function Clinical({
  initial,
  services,
  patient,
  back,
  run,
  dirtyChange,
}: Props) {
  const [v, set] = useState(initial),
    [tab, show] = useState("Khám"),
    [dirty, mark] = useState(false),
    [message, say] = useState("");
  const [tooth, pick] = useState(0),
    [zoom, scale] = useState(1),
    [procedure, edit] = useState<Procedure>(),
    [op, operate] = useState(""),
    [targets, target] = useState<Target[]>([]);
  const [history, display] = useState<History>(),
    [query, filter] = useState<Data>({}),
    [planId, focus] = useState<string>();
  const [type, dentition] = useState(v.dentition),
    [findings, chart] = useState(v.findings),
    [diagnoses, diagnose] = useState(v.diagnoses),
    [allergies, list] = useState(v.allergies),
    [allergy, status] = useState(v.allergyStatus || "");
  const intent = useRef({ key: "", id: "" });
  const signed = v.status === "SIGNED",
    root = "clinical/" + v.id + "/";
  function change(b = true) {
    mark(b);
    dirtyChange(b);
    if (b) say("");
  }
  function leave() {
    if (dirty && !confirm("Bỏ nội dung chưa lưu?")) return false;
    change(false);
    return true;
  }
  function sync(r: RecordView) {
    set(r);
    chart(r.findings);
    diagnose(r.diagnoses);
    list(r.allergies);
    status(r.allergyStatus || "");
    dentition(r.dentition);
    pick(0);
    operate("");
    change(false);
  }
  function write(route: string, data: Data) {
    run(async () => {
      const result = await request<RecordView>(root + route, data);
      sync(result);
      say(route === "sign" ? "Đã ký hồ sơ" : "Đã lưu hồ sơ");
    });
  }
  function timeline(data: Data) {
    run(async () => {
      const result = await request<History>(root + "history", data);
      display(result);
      filter(data);
    });
  }
  function choose(k: string, p?: Procedure) {
    if (!leave()) return;
    operate(k);
    edit(p);
    target(p?.teeth || []);
  }
  function procedureSave(form: HTMLFormElement) {
    const data = fields(form),
      writing = ["CREATE", "RECORD", "EDIT"].includes(op);
    const payload = {
      action: op,
      encounterVersion: v.version,
      procedureId: procedure?.id,
      version: procedure?.version,
      ...data,
      ...(writing
        ? {
            teeth: targets,
            diagnosisIds: new FormData(form).getAll("diagnosisIds"),
          }
        : {}),
    };
    for (const k of ["startedAt", "completedAt"] as const)
      if (data[k])
        Object.assign(payload, {
          [k]: new Date(data[k] + ":00+07:00").toISOString(),
        });
    const key = JSON.stringify(payload);
    if (key !== intent.current.key)
      intent.current = { key, id: crypto.randomUUID() };
    if (confirm(actions[op] + "?"))
      write("procedures", { ...payload, submissionId: intent.current.id });
  }
  const values = arches(type).flat();
  return (
    <section className="record-view">
      <h2>Hồ sơ khám</h2>
      <p>
        {patient} · {v.performingDoctor} · {states[v.status]} · v{v.version}{" "}
        {when(v.signedAt)}
      </p>
      <div className="inline">
        <button
          onClick={() => {
            if (leave()) back();
          }}
        >
          Về lượt khám
        </button>
        {["Khám", "Thủ thuật", "Kế hoạch", "Dòng thời gian"].map((k) => (
          <button
            key={k}
            aria-pressed={k === tab}
            onClick={() => {
              if (k === tab || !leave()) return;
              sync(v);
              focus(undefined);
              show(k);
              say("");
              if (k === "Dòng thời gian") timeline({});
            }}
          >
            {k}
          </button>
        ))}
      </div>
      <Feedback>{message}</Feedback>
      {tab === "Khám" && (
        <>
          <form
            key={v.id + v.version}
            onChange={() => change()}
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              write("draft", {
                ...fields(form),
                version: v.version,
                dentition: type,
                findings,
                diagnoses,
                allergies,
                allergyStatus: allergy || undefined,
                allergyConfirmed: new FormData(form).has("allergyConfirmed"),
              });
            }}
          >
            <fieldset disabled={signed}>
              <legend>Tiền sử và khám</legend>
              <p>
                Đối chiếu tiền sử được lấy từ lần ký gần nhất với bệnh nhân
                trước khi xác nhận.
              </p>
              <div className="visits">
                {(Object.keys(notes) as (keyof typeof notes)[]).map((k) => (
                  <label key={k}>
                    {notes[k]}
                    <textarea name={k} maxLength={1500} defaultValue={v[k]} />
                  </label>
                ))}
              </div>
              <label>
                Dị ứng
                <Select
                  aria-label="Dị ứng"
                  value={allergy}
                  onChange={(e) => {
                    if (allergies.length && e.target.value !== "KNOWN") {
                      if (!confirm("Xóa danh sách dị ứng?")) return;
                      list([]);
                    }
                    status(e.target.value);
                  }}
                >
                  <option value="">Chưa chọn</option>
                  {Object.entries(allergyLabels).map(([k, x]) => (
                    <option key={k} value={k}>
                      {x}
                    </option>
                  ))}
                </Select>
              </label>
              {allergies.map((a, i) => (
                <div key={i} className="inline">
                  {(["substance", "reaction"] as const).map((k) => (
                    <label key={k}>
                      {k === "substance" ? "Dị nguyên" : "Phản ứng"}
                      <input
                        required={k === "substance"}
                        value={a[k] || ""}
                        onChange={(e) =>
                          list(
                            allergies.map((x) =>
                              x === a ? { ...x, [k]: e.target.value } : x,
                            ),
                          )
                        }
                      />
                    </label>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      list(allergies.filter((x) => x !== a));
                      change();
                    }}
                  >
                    Bỏ dị nguyên
                  </button>
                </div>
              ))}
              {allergy === "KNOWN" && (
                <button
                  type="button"
                  disabled={allergies.length >= 12}
                  onClick={() => {
                    list([...allergies, { substance: "" }]);
                    change();
                  }}
                >
                  Thêm dị nguyên
                </button>
              )}
              <label>
                <input
                  type="checkbox"
                  name="allergyConfirmed"
                  defaultChecked={v.allergyConfirmed}
                />
                Đã đối chiếu tiền sử và dị ứng
              </label>
              <label>
                Bộ răng
                <Select
                  aria-label="Bộ răng"
                  value={type}
                  onChange={(e) => {
                    dentition(e.target.value);
                    pick(0);
                  }}
                >
                  <option value="PERMANENT">Vĩnh viễn</option>
                  <option value="PRIMARY">Răng sữa</option>
                  <option value="MIXED">Hỗn hợp</option>
                </Select>
              </label>
              <p>
                Bên phải bệnh nhân ở bên trái sơ đồ. Dấu • thể hiện răng đã ghi
                nhận.
              </p>
              <label>
                Thu phóng
                <input
                  type="range"
                  min="1"
                  max="2"
                  step=".25"
                  value={zoom}
                  onChange={(e) => scale(Number(e.target.value))}
                />
              </label>
              <div className="arches" tabIndex={0}>
                {arches(type).map((row) => (
                  <div key={row[0]}>
                    {row.map((n) => (
                      <button
                        key={n}
                        style={{ width: 48 * zoom, height: 48 * zoom }}
                        type="button"
                        aria-pressed={tooth === n}
                        onClick={() => pick(n)}
                      >
                        {n}
                        {findings.some((f) => f.tooth === n) && "•"}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
              <label>
                Răng FDI
                <Select
                  aria-label="Răng FDI"
                  value={tooth}
                  onChange={(e) => pick(Number(e.target.value))}
                >
                  <option value={0}>Chọn răng</option>
                  {values.map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </Select>
              </label>
              {tooth > 0 && (
                <label>
                  Thêm ghi nhận
                  <Select
                    aria-label="Thêm ghi nhận"
                    value=""
                    onChange={(e) => {
                      const kind = e.target.value;
                      if (kind) chart([...findings, { tooth, kind }]);
                    }}
                  >
                    <option value="">Chọn tình trạng</option>
                    {Object.entries(kinds).map(([k, x]) => (
                      <option key={k} value={k}>
                        {x}
                      </option>
                    ))}
                  </Select>
                </label>
              )}
              {findings.map((f, i) => {
                const update = (data: Partial<Finding>) =>
                  chart(findings.map((x) => (x === f ? { ...x, ...data } : x)));
                return (
                  <article key={i}>
                    <strong>
                      {f.tooth} · {kinds[f.kind]}
                    </strong>
                    {!["SOUND", "NOT_ASSESSED", "MISSING"].includes(f.kind) && (
                      <label>
                        Mặt răng
                        <Select
                          aria-label="Mặt răng"
                          value={f.surface || ""}
                          onChange={(e) =>
                            update({ surface: e.target.value || undefined })
                          }
                        >
                          <option value="">Toàn răng</option>
                          {faces(f.tooth).map((k) => (
                            <option key={k} value={k}>
                              {surfaces[k]}
                            </option>
                          ))}
                        </Select>
                      </label>
                    )}
                    <label>
                      Mức độ
                      <input
                        value={f.grade || ""}
                        onChange={(e) => update({ grade: e.target.value })}
                      />
                    </label>
                    <label>
                      Ghi chú răng
                      <input
                        value={f.notes || ""}
                        onChange={(e) => update({ notes: e.target.value })}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        chart(findings.filter((x) => x !== f));
                        change();
                      }}
                    >
                      Bỏ ghi nhận
                    </button>
                  </article>
                );
              })}
              {diagnoses.map((d, i) => {
                const update = (data: Partial<Diagnosis>) =>
                  diagnose(
                    diagnoses.map((x) => (x === d ? { ...x, ...data } : x)),
                  );
                return (
                  <article key={i}>
                    <label>
                      Mô tả chẩn đoán
                      <input
                        required
                        value={d.description}
                        onChange={(e) =>
                          update({ description: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Răng chẩn đoán
                      <Select
                        aria-label="Răng chẩn đoán"
                        value={d.tooth || ""}
                        onChange={(e) =>
                          update({ tooth: Number(e.target.value) || undefined })
                        }
                      >
                        <option value="">Không chỉ định</option>
                        {values.map((n) => (
                          <option key={n}>{n}</option>
                        ))}
                      </Select>
                    </label>
                    <label>
                      Mã chẩn đoán
                      <input
                        value={d.code || ""}
                        onChange={(e) => update({ code: e.target.value })}
                      />
                    </label>
                    <label>
                      Ghi chú chẩn đoán
                      <input
                        value={d.notes || ""}
                        onChange={(e) => update({ notes: e.target.value })}
                      />
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={d.uncertain}
                        onChange={(e) =>
                          update({ uncertain: e.target.checked })
                        }
                      />
                      Chưa chắc chắn
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        diagnose(diagnoses.filter((x) => x !== d));
                        change();
                      }}
                    >
                      Bỏ chẩn đoán
                    </button>
                  </article>
                );
              })}
              <button
                type="button"
                disabled={diagnoses.length >= 16}
                onClick={() => {
                  diagnose([
                    ...diagnoses,
                    { description: "", uncertain: false },
                  ]);
                  change();
                }}
              >
                Thêm chẩn đoán
              </button>
            </fieldset>
            {!signed && <button>Lưu nháp khám</button>}
          </form>
          {!signed && (
            <>
              <p>
                Lưu lý do khám, nhận định, chẩn đoán, xác nhận dị ứng và xử lý
                hết thủ thuật trước khi ký.
              </p>
              <button
                disabled={dirty}
                onClick={() => {
                  if (
                    confirm(
                      "Đã kiểm tra hồ sơ và dị ứng? Sau khi ký chỉ được bổ sung.",
                    )
                  )
                    write("sign", { version: v.version, confirm: true });
                }}
              >
                Ký hồ sơ
              </button>
            </>
          )}
          {v.addenda.map((x) => (
            <article key={x.sequence}>
              {x.sequence} · {when(x.createdAt)} · {x.reason}
              <p>{x.content}</p>
            </article>
          ))}
          {signed && (
            <form
              key={v.addenda.length}
              onChange={() => change()}
              onSubmit={(e) => {
                e.preventDefault();
                if (confirm("Ký bổ sung?"))
                  write("addenda", {
                    ...fields(e.currentTarget),
                    confirm: true,
                    version: v.version,
                    sequence: v.addenda.length + 1,
                  });
              }}
            >
              <label>
                Thủ thuật cần đính chính
                <Select
                  aria-label="Thủ thuật cần đính chính"
                  name="procedureId"
                >
                  <option value="">Hồ sơ chung</option>
                  {v.procedures.map((p, i) => (
                    <option key={p.id} value={p.id}>
                      {i + 1} · {p.serviceName}
                    </option>
                  ))}
                </Select>
              </label>
              <label>
                Lý do bổ sung
                <input name="reason" required maxLength={300} />
              </label>
              <label>
                Nội dung bổ sung
                <textarea name="content" required />
              </label>
              <button>Ký bổ sung</button>
            </form>
          )}
        </>
      )}
      {tab === "Thủ thuật" && (
        <>
          {!signed &&
            ["CREATE", "RECORD"].map((k) => (
              <button key={k} onClick={() => choose(k)}>
                {actions[k]}
              </button>
            ))}
          {v.procedures.map((p) => (
            <article key={p.id}>
              <h3>
                {p.serviceName} · {states[p.status]}
              </h3>
              <p>
                {when(p.startedAt)} – {when(p.completedAt)} {p.clinicalNotes}{" "}
                {p.outcomeNotes} {p.cancellationReason} {p.explanation}
              </p>
              <p>
                {p.teeth
                  .map(
                    (t) =>
                      t.tooth +
                      " " +
                      t.surfaces.map((s) => surfaces[s]).join(", "),
                  )
                  .join(" · ")}
              </p>
              {v.diagnoses
                .filter((d) => p.diagnosisIds.includes(v.id + ":" + d.position))
                .map((d) => (
                  <p key={d.position}>{d.description}</p>
                ))}
              <details>
                <summary>Nhật ký thủ thuật</summary>
                {p.events.map((x, i) => (
                  <p key={i}>
                    {when(x.createdAt)} · {actions[x.action] || x.action} ·{" "}
                    {x.changes.join(", ")}
                  </p>
                ))}
              </details>
              {!signed &&
                p.status !== "CANCELLED" &&
                [
                  "EDIT",
                  ...(p.status === "DRAFT" ? ["START"] : []),
                  ...(p.status === "COMPLETED" ? [] : ["COMPLETE", "CANCEL"]),
                ].map((k) => (
                  <button key={k} onClick={() => choose(k, p)}>
                    {actions[k]}
                  </button>
                ))}
            </article>
          ))}
          {op && (
            <form
              key={op + procedure?.id}
              onChange={() => change()}
              onSubmit={(e) => {
                e.preventDefault();
                procedureSave(e.currentTarget);
              }}
            >
              <h3>
                {actions[op]} {procedure?.serviceName}
              </h3>
              {["CREATE", "EDIT", "RECORD"].includes(op) && (
                <>
                  <label>
                    Dịch vụ thực hiện
                    <Select
                      aria-label="Dịch vụ thực hiện"
                      required
                      name="serviceId"
                      defaultValue={procedure?.serviceId || ""}
                    >
                      <option value="">Chọn dịch vụ</option>
                      {procedure &&
                        !services.some((s) => s.id === procedure.serviceId) && (
                          <option value={procedure.serviceId}>
                            {procedure.serviceName}
                          </option>
                        )}
                      {services
                        .filter(
                          (s) =>
                            !procedure ||
                            procedure.status === "DRAFT" ||
                            s.id === procedure.serviceId,
                        )
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                    </Select>
                  </label>
                  <Targets
                    type={type}
                    value={targets}
                    change={(t) => {
                      target(t);
                      change();
                    }}
                  />
                  {v.diagnoses.map((d) => {
                    const id = v.id + ":" + d.position;
                    return (
                      <label key={id}>
                        <input
                          name="diagnosisIds"
                          type="checkbox"
                          value={id}
                          defaultChecked={procedure?.diagnosisIds.includes(id)}
                        />
                        {d.description}
                      </label>
                    );
                  })}
                  <label>
                    Ghi chú thực hiện
                    <textarea
                      name="clinicalNotes"
                      defaultValue={procedure?.clinicalNotes}
                    />
                  </label>
                  <label>
                    Kết quả
                    <textarea
                      name="outcomeNotes"
                      defaultValue={procedure?.outcomeNotes}
                    />
                  </label>
                </>
              )}
              {op === "CANCEL" ? (
                <>
                  <label>
                    Lý do hủy
                    <Select
                      aria-label="Lý do hủy"
                      name="cancellationReason"
                      required
                    >
                      <option value="">Chọn</option>
                      <option value="PATIENT_DECLINED">
                        Bệnh nhân từ chối
                      </option>
                      <option value="CLINICAL_DECISION">
                        Quyết định chuyên môn
                      </option>
                      <option value="DOCUMENTATION_ERROR">Lỗi ghi nhận</option>
                      <option value="OTHER">Khác</option>
                    </Select>
                  </label>
                  <label>
                    Giải thích
                    <textarea name="explanation" />
                  </label>
                </>
              ) : (
                op !== "CREATE" &&
                !(op === "EDIT" && procedure?.status === "DRAFT") && (
                  <>
                    <label>
                      Bắt đầu (giờ Việt Nam)
                      <input type="datetime-local" name="startedAt" />
                    </label>
                    {(op === "RECORD" ||
                      op === "COMPLETE" ||
                      procedure?.status === "COMPLETED") && (
                      <label>
                        Kết thúc (giờ Việt Nam)
                        <input type="datetime-local" name="completedAt" />
                      </label>
                    )}
                  </>
                )
              )}
              <button>Lưu thủ thuật</button>
            </form>
          )}
        </>
      )}
      {tab === "Kế hoạch" && (
        <Plans
          root={root + "plans/"}
          run={run}
          services={services}
          change={change}
          initial={planId}
          leave={leave}
        />
      )}
      {tab === "Dòng thời gian" && (
        <>
          <form
            className="inline"
            onSubmit={(e) => {
              e.preventDefault();
              const data = fields(e.currentTarget);
              if (data.kind === "VISIT") data.snapshots = "medical";
              timeline(data);
            }}
          >
            <label>
              Từ ngày
              <input type="date" name="from" />
            </label>
            <label>
              Đến hết
              <input type="date" name="through" />
            </label>
            <label>
              Tìm nội dung
              <input name="search" maxLength={80} />
            </label>
            <label>
              Răng
              <input name="tooth" inputMode="numeric" pattern="[1-8][1-8]" />
            </label>
            <label>
              Mặt
              <Select aria-label="Mặt" name="surface">
                <option value="">Tất cả</option>
                {Object.entries(surfaces).map(([k, x]) => (
                  <option key={k} value={k}>
                    {x}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Dịch vụ
              <Select aria-label="Dịch vụ" name="service">
                <option value="">Tất cả</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </label>
            {Object.entries({
              kind: "VISIT SIGNED ADDENDUM DIAGNOSIS FINDING PROCEDURE PLAN REVISION PROPOSE ACCEPT DECLINE PROGRESS COMPLETE CANCEL WITHDRAW",
              encounter: "DRAFT SIGNED",
              procedure: "DRAFT IN_PROGRESS COMPLETED CANCELLED",
              plan: "DRAFT PROPOSED ACCEPTED DECLINED IN_PROGRESS COMPLETED CANCELLED",
            }).map(([k, options], i) => (
              <label key={k}>
                {["Sự kiện", "Hồ sơ", "Thủ thuật", "Kế hoạch"][i]}
                <Select name={k}>
                  <option value="">Tất cả</option>
                  {options.split(" ").map((x) => (
                    <option key={x} value={x}>
                      {states[x] || x}
                    </option>
                  ))}
                </Select>
              </label>
            ))}
            <button>Lọc lịch sử</button>
          </form>
          {history && (
            <>
              <p>
                {history.visits} lượt · {history.completed} hoàn tất
              </p>
              {history.entries.map((x) => (
                <article key={x.key}>
                  <strong>
                    {when(x.at)} · {x.kind}
                  </strong>
                  <p>
                    {x.description} · {states[x.status] || x.status} {x.targets}
                  </p>
                  {x.snapshot && (
                    <p>
                      {[
                        x.snapshot.conditions,
                        x.snapshot.history,
                        x.snapshot.medication,
                        x.snapshot.precautions,
                        x.snapshot.historyNotes,
                        allergyLabels[x.snapshot.allergyStatus || ""],
                        ...x.snapshot.allergies.map(
                          (a) => a.substance + " " + (a.reaction || ""),
                        ),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}
                  {x.domain !== "plan" && (
                    <button
                      onClick={() =>
                        run(async () => {
                          sync(
                            await request<RecordView>(
                              "clinical/" + x.source + "/detail",
                            ),
                          );
                          show("Khám");
                        })
                      }
                    >
                      Xem lần khám
                    </button>
                  )}
                  {(x.domain === "plan" ? [x.source] : x.relatedPlans).map(
                    (id, i) => (
                      <button
                        key={id}
                        onClick={() => {
                          focus(id);
                          show("Kế hoạch");
                        }}
                      >
                        Xem kế hoạch {i + 1}
                      </button>
                    ),
                  )}
                </article>
              ))}
              {history.next && (
                <button
                  onClick={() => timeline({ ...query, cursor: history.next })}
                >
                  Trang tiếp
                </button>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
