export const sections = {
  reports: "Báo cáo",
  inbox: "Thông báo",
  schedule: "Lịch bác sĩ",
  appointments: "Lịch hẹn",
  billing: "Thu ngân",
  patients: "Bệnh nhân",
  access: "Liên kết hồ sơ",
  services: "Dịch vụ",
  categories: "Nhóm dịch vụ",
  members: "Thành viên",
};
export type Area = keyof typeof sections;
export function visibleSections(roles: string[]): Area[] {
  if (!roles?.some((r) => ["ADMIN", "DOCTOR", "RECEPTIONIST"].includes(r)))
    return [];
  return (Object.keys(sections) as Area[]).filter((k) =>
    k === "members"
      ? roles.includes("ADMIN")
      : (k !== "access" && k !== "billing") ||
        roles.some((r) => ["ADMIN", "RECEPTIONIST"].includes(r)),
  );
}
export type Row = {
  id: string;
  name?: string;
  fullName?: string;
  version?: number;
  status: string;
  relationship?: string;
  requiresCccd?: boolean;
  roles?: string[];
  user?: { email: string; displayName: string };
  [key: string]: unknown;
};
export type Data = Record<string, unknown>;
export type Save = (path: string, data: Data) => void;
const terms: Record<string, string> = {
  ACTIVE: "Đang hoạt động",
  ARCHIVED: "Đã lưu trữ",
  SUSPENDED: "Tạm dừng",
  REVOKED: "Đã thu hồi",
  PENDING: "Chờ duyệt",
  NEEDS_INFO: "Cần bổ sung",
  APPROVED: "Đã duyệt",
  REJECTED: "Đã từ chối",
  CANCELLED: "Đã hủy",
  EXPIRED: "Hết hạn",
  SELF: "Bản thân",
  PARENT: "Cha mẹ",
  LEGAL_GUARDIAN: "Giám hộ hợp pháp",
  SPOUSE: "Vợ/chồng",
  OTHER_AUTHORIZED_PERSON: "Người được ủy quyền",
  MALE: "Nam",
  FEMALE: "Nữ",
  OTHER: "Khác",
  ADMIN: "Quản trị viên",
  DOCTOR: "Bác sĩ",
  RECEPTIONIST: "Lễ tân",
  PATIENT: "Bệnh nhân",
  ASSISTANT: "Trợ lý",
  IDENTITY: "Danh tính",
  AUTHORITY: "Thẩm quyền",
  WILL_PRESENT: "Sẽ xuất trình",
  UNAVAILABLE: "Không có",
  SHARED_PHONE: "Dùng chung điện thoại",
  NO_CHILD_ID: "Trẻ chưa có căn cước",
};
export const translate = (v: string) =>
  Object.hasOwn(terms, v) ? terms[v] : v;
