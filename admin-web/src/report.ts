export const views: Record<string, string> = {
  operations: "Vận hành",
  personal: "Cá nhân",
  management: "Quản lý",
  finance: "Tài chính",
  outstanding: "Công nợ",
  doctors: "Bác sĩ",
  services: "Dịch vụ",
};
export function permitted(roles: string[]) {
  return Object.keys(views).filter((k) =>
    k === "personal"
      ? roles.includes("DOCTOR")
      : roles.includes("ADMIN") ||
        (k === "operations" && roles.includes("RECEPTIONIST")),
  );
}
export type Row = Record<string, unknown>;
export type Report = Row & {
  view: string;
  clinicId: string;
  generatedAt: string;
  from: string;
  to: string;
  grouping: string;
  timeZone: string;
  more?: boolean;
  items?: Row[];
  trends?: { bucket: string; metric: string; count: number }[];
};
export type Query = {
  view: string;
  period: string;
  from?: string;
  to?: string;
  page?: string;
  doctorId?: string;
  serviceId?: string;
  grouping: string;
};
export const labels: Record<string, string> = {
  operations: "Vận hành",
  finance: "Tài chính",
  doctors: "Bác sĩ · tối đa 3 nhóm",
  services: "Dịch vụ · tối đa 3 nhóm",
  activity: "Hoạt động",
  appointments: "Lịch hẹn",
  tomorrow: "Ngày tiếp theo",
  arrivals: "Khách trực tiếp",
  statuses: "Theo trạng thái",
  scheduled: "Lịch hẹn",
  operational: "Lịch vận hành",
  arrivalCount: "Số lượt đến",
  signedAppointments: "Hồ sơ đã ký · đặt lịch",
  signedWalkIns: "Hồ sơ đã ký · trực tiếp",
  completedAppointments: "Khám xong · đặt lịch",
  completedWalkIns: "Khám xong · trực tiếp",
  newPatients: "Bệnh nhân mới",
  returningPatients: "Bệnh nhân quay lại",
  uniquePatients: "Bệnh nhân đã khám",
  procedures: "Thủ thuật hoàn tất",
  assigned: "Lịch được phân công",
  visits: "Lượt khám xong",
  served: "Bệnh nhân đã phục vụ",
  unbilled: "Chưa xuất hóa đơn",
  registrations: "Đăng ký",
  completedEvents: "Sự kiện hoàn tất",
  cancelledEvents: "Sự kiện hủy",
  PENDING: "Chờ duyệt",
  CONFIRMED: "Đã xác nhận",
  CHECKED_IN: "Đã đến",
  IN_PROGRESS: "Đang khám",
  COMPLETED: "Hoàn tất",
  CANCELLED: "Đã hủy",
  REJECTED: "Từ chối",
  NO_SHOW: "Vắng mặt",
  WAITING: "Đang chờ",
  ASSIGNED: "Đã phân công",
  VOIDED: "Đã hủy lượt",
  gross: "Giá trị gộp đã lập hóa đơn",
  issued: "Giá trị phát hành",
  cancelled: "Giá trị hủy",
  netInvoiced: "Phát hành ròng",
  receipts: "Tiền nhận gồm đặt cọc",
  refunds: "Tiền hoàn thực tế",
  correctionEffect: "Điều chỉnh do đảo giao dịch",
  corrections: "Tổng điều chỉnh thu",
  netReceipts: "Thu ròng sau điều chỉnh",
  outstanding: "Còn phải thu",
  available: "Cọc khả dụng",
  invoiceCount: "Số hóa đơn",
  cancellationCount: "Số hủy",
  debtPatients: "Bệnh nhân còn nợ",
  debtInvoices: "Hóa đơn còn nợ",
  methods: "Theo phương thức",
  calculatedAt: "Số dư hiện tại",
  quantity: "Số lượng",
  manual: "Số lượng riêng",
  lineGross: "Gộp theo dòng",
  lineNet: "Ròng theo dòng",
  manualGross: "Gộp dịch vụ riêng",
  amount: "Số tiền",
  items: "Chi tiết",
  name: "Tên",
  code: "Mã",
  kind: "Giao dịch",
  method: "Phương thức",
};
export const stamp = (s: string) =>
  new Date(s).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) +
  " ICT";
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export function destination(r: Report, q: Query) {
  const filter = q.doctorId || q.serviceId;
  const dates = [r.from, r.to],
    span = (Date.parse(r.to) - Date.parse(r.from)) / 86400000;
  if (
    !uuid.test(r.clinicId) ||
    !Object.hasOwn(views, r.view) ||
    q.view !== r.view ||
    r.timeZone !== "Asia/Ho_Chi_Minh" ||
    !["week", "day"].includes(r.grouping) ||
    !dates.every(
      (d) =>
        /^20\d\d-\d\d-\d\d$/.test(d) &&
        new Date(d).toISOString().slice(0, 10) === d,
    ) ||
    span < 0 ||
    span >= 366 ||
    (q.page &&
      (!/^[1-9]\d{0,5}$/.test(q.page) ||
        !["services", "doctors", "outstanding"].includes(q.view))) ||
    (filter && !uuid.test(filter)) ||
    (q.doctorId && q.view !== "doctors") ||
    (q.serviceId && q.view !== "services")
  )
    throw Error();
  return (
    (import.meta.env?.MODE === "production"
      ? "pidental://reports/open?version=2&clinic="
      : "pidental-dev://reports/open?version=1&clinic=") +
    r.clinicId +
    "&type=" +
    r.view +
    "&from=" +
    r.from +
    "&to=" +
    r.to +
    (r.grouping === "week" ? "&grouping=week" : "") +
    (filter ? "&filter=" + filter : "") +
    (Number(q.page) > 1 ? "&page=" + q.page : "")
  );
}
export function summary(r: Report, q: Query, clinic: string) {
  const link = destination(r, q);
  if (!clinic.trim() || clinic.length > 300) throw Error();
  const lines = [
    "PiDental · " + views[r.view],
    clinic,
    r.from + " – " + r.to + " · Giờ Việt Nam",
  ];
  function counts(obj: Row, keys: string[]) {
    for (const key of keys) {
      const n = obj[key];
      if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0)
        throw Error();
      lines.push(labels[key] + " · " + n);
    }
  }
  if (["personal", "management", "operations"].includes(r.view)) {
    const a = r.view === "management" ? (r.operations as Row) : r;
    counts(a.appointments as Row, ["scheduled"]);
    counts(a, [
      "completedAppointments",
      "completedWalkIns",
      ...(r.view === "personal"
        ? ["procedures"]
        : ["newPatients", "returningPatients"]),
    ]);
  }
  if (["management", "finance", "outstanding"].includes(r.view)) {
    const f = r.view === "management" ? (r.finance as Row) : r;
    const money = (key: string) => {
      const value = f[key];
      if (typeof value !== "string" || !/^[-]?\d{1,32}$/.test(value))
        throw Error();
      lines.push(
        labels[key] + " · " + BigInt(value).toLocaleString("vi-VN") + " ₫",
      );
    };
    if (r.view !== "outstanding")
      [
        "issued",
        "cancelled",
        "netInvoiced",
        "receipts",
        "refunds",
        "correctionEffect",
        "netReceipts",
      ].forEach(money);
    lines.push("Số dư hiện tại · " + stamp(String(f.calculatedAt)));
    money("outstanding");
    money("available");
  }
  if (["services", "doctors"].includes(r.view)) {
    const group = r.items?.[0];
    lines.push(
      (group ? "Nhóm đầu trang " : "Không có dữ liệu · Trang ") +
        (q.page || 1) +
        (q.serviceId || q.doctorId ? " sau lọc" : ""),
    );
    if (group)
      counts(group, [
        ...(r.view === "services"
          ? ["unbilled"]
          : ["assigned", "visits", "served"]),
        "procedures",
      ]);
  }
  lines.push(
    "Dữ liệu lúc " + stamp(r.generatedAt),
    "Tạo lúc " + stamp(new Date().toISOString()),
  );
  const caption = "Mở PiDental để xem theo quyền hiện tại\n" + link;
  return { lines, caption, text: lines.join("\n") + "\n" + caption };
}
