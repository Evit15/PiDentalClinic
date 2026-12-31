export const methods: Record<string, string> = {
  CASH: "Tiền mặt",
  BANK_TRANSFER: "Chuyển khoản",
  CARD: "Thẻ",
  OTHER: "Khác",
};
export const entries: Record<string, string> = {
  PAYMENT: "Thu tiền",
  DEPOSIT: "Nhận cọc",
  ALLOCATION: "Dùng tiền cọc",
  PAYMENT_REFUND: "Hoàn tiền thu",
  DEPOSIT_REFUND: "Hoàn cọc",
  PAYMENT_REVERSAL: "Đảo thu tiền",
  DEPOSIT_REVERSAL: "Đảo nhận cọc",
  ALLOCATION_REVERSAL: "Đảo phân bổ",
};
export const commands: Record<string, string> = {
  CREATE: "Tạo hóa đơn",
  REPLACE: "Tạo hóa đơn thay thế",
  MANUAL_SERVICE: "Thêm dịch vụ riêng",
  PROCEDURE: "Thêm thủ thuật",
  QUANTITY: "Đổi số lượng",
  REMOVE: "Bỏ dòng",
  DISCOUNT: "Giảm giá",
  REFRESH: "Lấy giá hiện tại",
  OVERRIDE: "Đặt đơn giá",
  ISSUE: "Phát hành",
  CANCEL: "Hủy hóa đơn",
  LINK: "Gắn kế hoạch",
  UNLINK: "Gỡ kế hoạch",
};
export const vnd = (s: string) => BigInt(s).toLocaleString("vi-VN") + " ₫";
export function validateAmount(value: string, limits: string[]) {
  return (
    /^[1-9][0-9]{0,17}$/.test(value) &&
    limits.every((x) => BigInt(value) <= BigInt(x))
  );
}
export function requiresReference(method: string) {
  return ["BANK_TRANSFER", "CARD"].includes(method);
}
