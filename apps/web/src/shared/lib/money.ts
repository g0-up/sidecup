// 1035000 → "1.035.000đ"; VND không có phần lẻ.
export function formatVND(amount: number): string {
  const sign = amount < 0 ? "-" : "";
  const digits = Math.abs(Math.round(amount)).toString();
  return `${sign}${digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}đ`;
}

// Số tiền giảm: dấu trừ U+2212, ví dụ 15000 → "−15.000đ".
export function formatDiscount(amount: number): string {
  return `−${formatVND(amount)}`;
}
