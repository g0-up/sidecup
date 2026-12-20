// soldPrice soi gương SoldPrice của API (menudiscounts/model.go), chỉ dùng cho bảng xem trước của người bán:
// giá sau khi giảm percent%, làm tròn LÊN bội số 500đ và không vượt giá gốc.
// Tính bằng số nguyên như API: ceil(list × (100 − p) / 50.000) × 500. Giá khách trả luôn lấy từ server.
export function soldPrice(list: number, percent: number): number {
  if (percent <= 0 || list <= 0) return list;
  const sold = Math.ceil((list * (100 - percent)) / 50_000) * 500;
  return Math.min(sold, list);
}
