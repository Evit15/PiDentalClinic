const messages = {
  booking: ['appointments', 'Có yêu cầu đặt lịch mới.'],
  confirmed: ['appointments', 'Lịch hẹn đã được xác nhận.'],
  moved: ['appointments', 'Lịch hẹn đã thay đổi.'],
  cancelled: ['appointments', 'Lịch hẹn đã bị hủy.'],
  reminder: [
    'reminders',
    'Bạn có lịch hẹn sắp tới. Mở PiDental để xem chi tiết.',
  ],
  checkin: ['queue', 'Có cập nhật mới trong hàng đợi.'],
  assigned: ['queue', 'Có cập nhật mới trong hàng đợi.'],
  review: ['access', 'Có yêu cầu truy cập cần xem xét.'],
  approved: ['access', 'Yêu cầu truy cập đã được duyệt.'],
  rejected: ['access', 'Yêu cầu truy cập đã bị từ chối.'],
} as const;
export function content(kind: string) {
  if (!Object.hasOwn(messages, kind)) throw new Error('Unknown notification');
  const [category, body] = messages[kind as keyof typeof messages];
  return { category, title: 'PiDental', body };
}
