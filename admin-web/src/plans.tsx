import { Select } from "./select";
import { useEffect, useState } from "react";
import { request } from "./api";
import { compatible, type Target } from "./dental";
import { Targets, fields, when, states, type Service } from "./dental-controls";
type Props = {
  root: string;
  initial?: string;
  services: Service[];
  run: (job: () => Promise<void>) => void;
  leave: () => boolean;
  change: (b: boolean) => void;
};
type Visit = {
  id: string;
  createdAt: string;
  diagnoses: { description: string; position: number }[];
  procedures: {
    id: string;
    completedAt: string;
    serviceId: string;
    serviceName: string;
    teeth: Target[];
  }[];
};
type Item = {
  logicalId?: string;
  serviceId: string;
  quantity: number;
  priority: string;
  targetDate?: string;
  teeth: Target[];
  diagnoses: { encounterId: string; position: number }[];
  rationale: string;
};
type Phase = {
  name: string;
  description?: string;
  instructions?: string;
  items: Item[];
};
type Draft = { title: string; rationale: string; phases: Phase[] };
type Work = Item & {
  serviceName: string;
  logicalId: string;
  execution: {
    status: string;
    links: {
      procedureId: string;
      units: number;
      procedure: { serviceName: string; completedAt: string };
    }[];
  };
};
type Revision = {
  id: string;
  number: number;
  status: string;
  title: string;
  rationale: string;
  reason?: string;
  decision?: { method: string; note?: string; reason?: string };
  phases: (Omit<Phase, "items"> & { items: Work[] })[];
};
type Plan = {
  id: string;
  version: number;
  status: string;
  revisions: Revision[];
  events: { action: string; createdAt: string; changes: { reason?: string } }[];
  progress: {
    canComplete: boolean;
    completedQuantity: number;
    plannedQuantity: number;
  };
};
type List = {
  ongoing: boolean;
  more: boolean;
  plans: { id: string; title: string; status: string; pending?: string }[];
};
function copy(r: Revision): Draft {
  return {
    title: r.title,
    rationale: r.rationale,
    phases: r.phases.map((f) => ({
      name: f.name,
      description: f.description || undefined,
      instructions: f.instructions || undefined,
      items: f.items.map((i) => ({
        logicalId: i.logicalId,
        serviceId: i.serviceId,
        quantity: i.quantity,
        rationale: i.rationale,
        priority: i.priority,
        targetDate: i.targetDate?.slice(0, 10),
        teeth: i.teeth,
        diagnoses: i.diagnoses,
      })),
    })),
  };
}
const verbs: Record<string, string> = {
  SAVE: "Lưu",
  CREATE: "Tạo",
  PROPOSE: "Đề xuất",
  REVISE: "Tạo phiên bản mới",
  WITHDRAW: "Rút phiên bản",
  ACCEPT: "Chấp nhận",
  DECLINE: "Từ chối",
  START: "Bắt đầu hạng mục",
  DEFER: "Tạm hoãn",
  RESUME: "Tiếp tục",
  CANCEL_ITEM: "Hủy hạng mục",
  LINK: "Gắn thủ thuật",
  UNLINK: "Gỡ thủ thuật",
  COMPLETE_ITEM: "Hoàn tất hạng mục",
  COMPLETE: "Hoàn tất kế hoạch",
  CANCEL: "Hủy kế hoạch",
};
function move<T>(a: T[], i: number) {
  const b = a.slice();
  b.splice(i - 1, 0, ...b.splice(i, 1));
  return b;
}
export function Plans({ root, initial, services, run, leave, change }: Props) {
  const [list, setList] = useState<List>(),
    [page, setPage] = useState(0),
    [p, set] = useState<Plan>(),
    [visits, options] = useState<Visit[]>([]),
    [draft, edit] = useState<Draft>(),
    [cmd, choose] = useState<{ action: string; r: Revision; item?: Work }>();
  const [requestId, newId] = useState("");
  async function refresh() {
    options(
      (await request<{ encounters: Visit[] }>(root + "options")).encounters,
    );
  }
  async function browse(n: number) {
    setList(await request<List>(root + "list", { page: n }));
    setPage(n);
    set(undefined);
    choose(undefined);
    edit(undefined);
  }
  async function read(id: string) {
    const plan = await request<Plan>(root + id + "/detail");
    await refresh();
    set(plan);
    choose(undefined);
    edit(undefined);
  }
  useEffect(() => {
    run(async () => {
      if (initial) await read(initial);
      else await browse(0);
    });
  }, []);
  const active = p?.revisions.find((r) => r.status === "ACCEPTED"),
    pending = p?.revisions.find((r) =>
      ["DRAFT", "PROPOSED"].includes(r.status),
    );
  const live = p && !["CANCELLED", "DECLINED", "COMPLETED"].includes(p.status);
  function button(action: string, r: Revision, item?: Work) {
    return (
      <button
        key={action}
        onClick={() => {
          if (!leave()) return;
          choose({ action, r, item });
          edit(action === "SAVE" ? copy(r) : undefined);
        }}
      >
        {verbs[action]}
      </button>
    );
  }
  function save(form: HTMLFormElement) {
    const data = fields(form);
    if (!confirm((cmd ? verbs[cmd.action] : "Tạo kế hoạch") + "?")) return;
    run(async () => {
      const result =
        cmd && p
          ? await request<Plan>(root + p.id + "/change", {
              ...data,
              action: cmd.action,
              version: p.version,
              revisionId: cmd.r.id,
              logicalId: cmd.item?.logicalId,
              units: data.units ? Number(data.units) : undefined,
              draft,
            })
          : await request<Plan>(root + "create", {
              ...draft,
              ...data,
              requestId,
            });
      set(result);
      edit(undefined);
      choose(undefined);
      change(false);
      await refresh();
    });
  }
  function update(part: Partial<Draft>) {
    edit({ ...draft!, ...part });
    change(true);
  }
  const item = cmd?.item;
  return (
    <section>
      <h3>Kế hoạch điều trị</h3>
      {(p || draft) && (
        <button
          onClick={() => {
            if (leave()) run(() => browse(page));
          }}
        >
          Danh sách kế hoạch
        </button>
      )}
      {!p && !draft && list && (
        <>
          {list.ongoing && (
            <button
              onClick={() =>
                run(async () => {
                  await refresh();
                  newId(crypto.randomUUID());
                  edit({ title: "", rationale: "", phases: [] });
                })
              }
            >
              Tạo kế hoạch
            </button>
          )}
          {list.plans.map((x) => (
            <article key={x.id}>
              <button onClick={() => run(() => read(x.id))}>
                {x.title} · {states[x.status]} {x.pending && states[x.pending]}
              </button>
            </article>
          ))}
          <button disabled={!page} onClick={() => run(() => browse(page - 1))}>
            Trước
          </button>
          <button
            disabled={!list.more}
            onClick={() => run(() => browse(page + 1))}
          >
            Sau
          </button>
        </>
      )}
      {p && !cmd && (
        <>
          <details>
            <summary>Mã liên kết kế hoạch</summary>
            <code>{p.id}</code>
          </details>
          <p>
            {states[p.status]} · {p.progress.completedQuantity}/
            {p.progress.plannedQuantity} đơn vị
          </p>
          {p.revisions.map((r) => (
            <article key={r.id}>
              <h3>
                {r.title} · Phiên bản #{r.number} · {states[r.status]}
              </h3>
              <p>
                {r.rationale} {r.reason}
              </p>
              {r.decision && (
                <p>
                  {r.decision.method === "PHONE" ? "Điện thoại" : "Trực tiếp"} ·{" "}
                  {r.decision.reason} {r.decision.note}
                </p>
              )}
              {live && (
                <div className="inline">
                  {r === pending &&
                    (r.status === "DRAFT"
                      ? ["SAVE", "PROPOSE"]
                      : ["ACCEPT", "DECLINE"]
                    ).map((k) => button(k, r))}
                  {r === pending && active && button("WITHDRAW", r)}
                  {r === (active ?? pending) && (
                    <>
                      {(!pending || pending.status === "PROPOSED") &&
                        button("REVISE", r)}
                      {button("CANCEL", r)}
                    </>
                  )}
                  {r === active &&
                    !pending &&
                    p.progress.canComplete &&
                    p.status === "IN_PROGRESS" &&
                    button("COMPLETE", r)}
                </div>
              )}
              {r.phases.map((f, i) => (
                <section key={i}>
                  <h4>{f.name}</h4>
                  <p>
                    {f.description} {f.instructions}
                  </p>
                  {f.items.map((w) => {
                    const state = w.execution.status,
                      units = w.execution.links.reduce(
                        (n, l) => n + l.units,
                        0,
                      );
                    return (
                      <article key={w.logicalId}>
                        <strong>
                          {w.serviceName} · {units}/{w.quantity} ·{" "}
                          {states[state]}
                        </strong>
                        <p>
                          {w.rationale} · {w.priority}{" "}
                          {w.targetDate?.slice(0, 10)}
                        </p>
                        <p>
                          {w.teeth
                            .map((t) => t.tooth + " " + t.surfaces.join(", "))
                            .join(" · ")}
                        </p>
                        {w.diagnoses.map((d) => (
                          <p key={d.encounterId + d.position}>
                            {
                              visits
                                .find((x) => x.id === d.encounterId)
                                ?.diagnoses.find(
                                  (x) => x.position === d.position,
                                )?.description
                            }
                          </p>
                        ))}
                        {w.execution.links.map((l) => (
                          <p key={l.procedureId}>
                            {when(l.procedure.completedAt)} ·{" "}
                            {l.procedure.serviceName} × {l.units}
                          </p>
                        ))}
                        {r === active && live && (
                          <div className="inline">
                            {(state === "PLANNED"
                              ? ["START", "DEFER", "CANCEL_ITEM"]
                              : state === "DEFERRED"
                                ? ["RESUME", "CANCEL_ITEM"]
                                : state === "IN_PROGRESS"
                                  ? [
                                      "LINK",
                                      ...(w.execution.links.length
                                        ? ["UNLINK"]
                                        : []),
                                      "DEFER",
                                      "CANCEL_ITEM",
                                      ...(units === w.quantity
                                        ? ["COMPLETE_ITEM"]
                                        : []),
                                    ]
                                  : []
                            ).map((k) => button(k, r, w))}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </section>
              ))}
            </article>
          ))}
          <details>
            <summary>Nhật ký kế hoạch</summary>
            {p.events.map((e, i) => (
              <p key={i}>
                {when(e.createdAt)} · {verbs[e.action]} {e.changes?.reason}
              </p>
            ))}
          </details>
        </>
      )}
      {(draft || cmd) && (
        <form
          onChange={() => change(true)}
          onSubmit={(e) => {
            e.preventDefault();
            save(e.currentTarget);
          }}
        >
          {draft && (
            <>
              {!p && (
                <label>
                  Lần khám gốc
                  <Select aria-label="Lần khám gốc" name="originId">
                    <option value="">Không chọn</option>
                    {visits.map((x) => (
                      <option key={x.id} value={x.id}>
                        {when(x.createdAt)}
                      </option>
                    ))}
                  </Select>
                </label>
              )}
              <label>
                Tên kế hoạch
                <input
                  required
                  value={draft.title}
                  onChange={(e) => update({ title: e.target.value })}
                />
              </label>
              <label>
                Căn cứ kế hoạch
                <textarea
                  required
                  value={draft.rationale}
                  onChange={(e) => update({ rationale: e.target.value })}
                />
              </label>
              {draft.phases.map((f, i) => {
                const phase = (part: Partial<Phase>) =>
                  update({
                    phases: draft.phases.map((x) =>
                      x === f ? { ...f, ...part } : x,
                    ),
                  });
                return (
                  <fieldset key={i}>
                    <legend>Giai đoạn {i + 1}</legend>
                    <label>
                      Tên giai đoạn
                      <input
                        required
                        value={f.name}
                        onChange={(e) => phase({ name: e.target.value })}
                      />
                    </label>
                    <label>
                      Mô tả
                      <input
                        value={f.description || ""}
                        onChange={(e) =>
                          phase({ description: e.target.value || undefined })
                        }
                      />
                    </label>
                    <label>
                      Hướng dẫn
                      <input
                        value={f.instructions || ""}
                        onChange={(e) =>
                          phase({ instructions: e.target.value || undefined })
                        }
                      />
                    </label>
                    <button
                      type="button"
                      disabled={!i}
                      onClick={() => update({ phases: move(draft.phases, i) })}
                    >
                      Đưa giai đoạn lên
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        update({ phases: draft.phases.filter((x) => x !== f) })
                      }
                    >
                      Bỏ giai đoạn
                    </button>
                    {f.items.map((w, j) => {
                      const changeItem = (part: Partial<Item>) =>
                        phase({
                          items: f.items.map((x) =>
                            x === w ? { ...w, ...part } : x,
                          ),
                        });
                      return (
                        <article key={j}>
                          <label>
                            Dịch vụ kế hoạch
                            <Select
                              aria-label="Dịch vụ kế hoạch"
                              required
                              value={w.serviceId}
                              onChange={(e) =>
                                changeItem({ serviceId: e.target.value })
                              }
                            >
                              <option value="">Chọn</option>
                              {w.serviceId &&
                                !services.some((s) => s.id === w.serviceId) && (
                                  <option value={w.serviceId}>
                                    Dịch vụ cũ
                                  </option>
                                )}
                              {services.map((s) => (
                                <option value={s.id} key={s.id}>
                                  {s.name}
                                </option>
                              ))}
                            </Select>
                          </label>
                          <label>
                            Số lượng
                            <input
                              type="number"
                              min={1}
                              max={999}
                              required
                              value={w.quantity || ""}
                              onChange={(e) =>
                                changeItem({ quantity: Number(e.target.value) })
                              }
                            />
                          </label>
                          <label>
                            Ưu tiên
                            <Select
                              aria-label="Ưu tiên"
                              value={w.priority}
                              onChange={(e) =>
                                changeItem({ priority: e.target.value })
                              }
                            >
                              <option value="LOW">Thấp</option>
                              <option value="NORMAL">Thường</option>
                              <option value="HIGH">Cao</option>
                            </Select>
                          </label>
                          <label>
                            Ngày dự kiến
                            <input
                              type="date"
                              value={w.targetDate || ""}
                              onChange={(e) =>
                                changeItem({
                                  targetDate: e.target.value || undefined,
                                })
                              }
                            />
                          </label>
                          <label>
                            Chỉ định
                            <input
                              required
                              value={w.rationale}
                              onChange={(e) =>
                                changeItem({ rationale: e.target.value })
                              }
                            />
                          </label>
                          <Targets
                            value={w.teeth}
                            change={(teeth) => changeItem({ teeth })}
                          />
                          {visits.map((x) =>
                            x.diagnoses.map((d) => {
                              const ref = w.diagnoses.find(
                                (a) =>
                                  a.encounterId === x.id &&
                                  a.position === d.position,
                              );
                              return (
                                <label key={x.id + d.position}>
                                  <input
                                    type="checkbox"
                                    checked={!!ref}
                                    onChange={() =>
                                      changeItem({
                                        diagnoses: ref
                                          ? w.diagnoses.filter((a) => a !== ref)
                                          : [
                                              ...w.diagnoses,
                                              {
                                                encounterId: x.id,
                                                position: d.position,
                                              },
                                            ],
                                      })
                                    }
                                  />
                                  {when(x.createdAt)} · {d.description}
                                </label>
                              );
                            }),
                          )}
                          <button
                            type="button"
                            disabled={!j}
                            onClick={() => phase({ items: move(f.items, j) })}
                          >
                            Đưa lên
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              phase({ items: f.items.filter((x) => x !== w) })
                            }
                          >
                            Bỏ hạng mục
                          </button>
                        </article>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() =>
                        phase({
                          items: [
                            ...f.items,
                            {
                              quantity: 1,
                              serviceId: "",
                              priority: "NORMAL",
                              rationale: "",
                              teeth: [],
                              diagnoses: [],
                            },
                          ],
                        })
                      }
                    >
                      Thêm hạng mục
                    </button>
                  </fieldset>
                );
              })}
              <button
                type="button"
                onClick={() =>
                  update({ phases: [...draft.phases, { name: "", items: [] }] })
                }
              >
                Thêm giai đoạn
              </button>
            </>
          )}
          {cmd && (
            <>
              <h4>
                {verbs[cmd.action]} · {cmd.r.title} #{cmd.r.number}{" "}
                {item?.serviceName}
              </h4>
              {[
                "REVISE",
                "DECLINE",
                "DEFER",
                "CANCEL_ITEM",
                "CANCEL",
                "UNLINK",
                "WITHDRAW",
                "ACCEPT",
              ].includes(cmd.action) && (
                <label>
                  Lý do
                  <input
                    name="reason"
                    maxLength={300}
                    required={cmd.action !== "ACCEPT"}
                  />
                </label>
              )}
              {["ACCEPT", "DECLINE"].includes(cmd.action) && (
                <>
                  <label>
                    Hình thức
                    <Select aria-label="Hình thức" required name="method">
                      <option value="">Chọn</option>
                      <option value="IN_PERSON">Trực tiếp</option>
                      <option value="PHONE">Điện thoại</option>
                    </Select>
                  </label>
                  <label>
                    Ghi chú quyết định
                    <textarea name="note" />
                  </label>
                </>
              )}
              {item && cmd.action === "LINK" && (
                <>
                  <label>
                    Thủ thuật phù hợp
                    <Select
                      aria-label="Thủ thuật phù hợp"
                      required
                      name="procedureId"
                    >
                      <option value="">Chọn</option>
                      {visits.flatMap((x) =>
                        x.procedures
                          .filter(
                            (t) =>
                              t.serviceId === item.serviceId &&
                              compatible(t.teeth, item.teeth),
                          )
                          .map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.serviceName} · {when(t.completedAt)}
                            </option>
                          )),
                      )}
                    </Select>
                  </label>
                  <label>
                    Đơn vị thực hiện
                    <input
                      name="units"
                      type="number"
                      required
                      min={0}
                      max={
                        item.quantity -
                        item.execution.links.reduce((n, l) => n + l.units, 0)
                      }
                    />
                  </label>
                </>
              )}
              {item && cmd.action === "UNLINK" && (
                <label>
                  Đã gắn
                  <Select aria-label="Đã gắn" name="procedureId" required>
                    <option value="">Chọn</option>
                    {item.execution.links.map((l) => (
                      <option key={l.procedureId} value={l.procedureId}>
                        {when(l.procedure.completedAt)} × {l.units}
                      </option>
                    ))}
                  </Select>
                </label>
              )}
            </>
          )}
          <button>Lưu kế hoạch</button>
          <button
            type="button"
            onClick={() => {
              if (leave()) {
                edit(undefined);
                choose(undefined);
              }
            }}
          >
            Đóng biểu mẫu
          </button>
        </form>
      )}
    </section>
  );
}
