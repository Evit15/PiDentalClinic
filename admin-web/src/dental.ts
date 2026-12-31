export const surfaces: Record<string, string> = {
  MESIAL: "Gần",
  DISTAL: "Xa",
  OCCLUSAL: "Nhai",
  INCISAL: "Cắn",
  BUCCAL: "Má",
  LINGUAL: "Lưỡi",
};
export const kinds: Record<string, string> = {
  NOT_ASSESSED: "Chưa đánh giá",
  SOUND: "Lành mạnh",
  CARIES: "Sâu",
  MISSING: "Mất răng",
  RESTORATION_PRESENT: "Đã phục hồi",
  CROWN_PRESENT: "Có mão",
  ROOT_CANAL_TREATED: "Đã điều trị tủy",
  IMPLANT_PRESENT: "Có implant",
  FRACTURE: "Gãy",
  MOBILITY: "Lung lay",
  IMPACTED: "Mọc ngầm",
  OTHER: "Khác",
};
export function arches(type: string) {
  const quadrant = (q: number) =>
    Array.from({ length: q > 4 ? 5 : 8 }, (_, i) => q * 10 + i + 1);
  return (
    type === "PRIMARY" ? [5, 8] : type === "PERMANENT" ? [1, 4] : [1, 5, 8, 4]
  ).map((q) => [
    ...quadrant(q).reverse(),
    ...quadrant(q % 4 === 0 ? q - 1 : q + 1),
  ]);
}
export const faces = (n: number) =>
  Object.keys(surfaces).filter(
    (x) => x !== (n % 10 <= 3 ? "OCCLUSAL" : "INCISAL"),
  );
export type Target = { tooth: number; surfaces: string[] };
export function compatible(a: Target[], b: Target[]) {
  return (
    a.length === b.length &&
    a.every((t) =>
      b.some(
        (u) =>
          t.tooth === u.tooth &&
          t.surfaces.length === u.surfaces.length &&
          t.surfaces.every((s) => u.surfaces.includes(s)),
      ),
    )
  );
}
