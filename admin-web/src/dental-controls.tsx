import { Select } from "./select";
import { useState } from "react";
import { arches, faces, surfaces, type Target } from "./dental";
export function Targets({
  value,
  change,
  type = "MIXED",
}: {
  value: Target[];
  change: (v: Target[]) => void;
  type?: string;
}) {
  const [tooth, set] = useState("");
  return (
    <fieldset>
      <legend>Răng và mặt răng</legend>
      {value.map((t) => (
        <div className="inline" key={t.tooth}>
          <strong>{t.tooth}</strong>
          {faces(t.tooth).map((f) => (
            <label key={f}>
              <input
                type="checkbox"
                checked={t.surfaces.includes(f)}
                onChange={(e) =>
                  change(
                    value.map((v) =>
                      v === t
                        ? {
                            ...t,
                            surfaces: e.target.checked
                              ? [...t.surfaces, f]
                              : t.surfaces.filter((x) => x !== f),
                          }
                        : v,
                    ),
                  )
                }
              />
              {surfaces[f]}
            </label>
          ))}
          <button
            type="button"
            onClick={() => change(value.filter((x) => x !== t))}
          >
            Bỏ răng {t.tooth}
          </button>
        </div>
      ))}
      <label>
        Số FDI
        <Select value={tooth} onChange={(e) => set(e.target.value)}>
          <option value="">Chọn răng</option>
          {arches(type)
            .flat()
            .filter((n) => !value.some((t) => t.tooth === n))
            .map((n) => (
              <option key={n}>{n}</option>
            ))}
        </Select>
      </label>
      <button
        type="button"
        disabled={!tooth}
        onClick={() => {
          change([...value, { tooth: Number(tooth), surfaces: [] }]);
          set("");
        }}
      >
        Thêm răng
      </button>
    </fieldset>
  );
}
export type Service = { id: string; name: string; serviceCode: string };
export const when = (s?: string) =>
  s
    ? new Date(s).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })
    : "";
export function fields(form: HTMLFormElement) {
  return Object.fromEntries(
    [...new FormData(form)]
      .map(([k, v]) => [k, String(v).trim()])
      .filter(([, v]) => v),
  );
}
export const states: Record<string, string> = {
  DRAFT: "Nháp",
  SIGNED: "Đã ký",
  IN_PROGRESS: "Đang thực hiện",
  COMPLETED: "Hoàn tất",
  CANCELLED: "Đã hủy",
  PROPOSED: "Đã đề xuất",
  ACCEPTED: "Đã chấp nhận",
  DECLINED: "Đã từ chối",
  SUPERSEDED: "Đã thay thế",
  DEFERRED: "Tạm hoãn",
  PLANNED: "Đã lên kế hoạch",
};
