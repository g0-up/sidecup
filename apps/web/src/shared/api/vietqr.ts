// VietQR là mã chuyển khoản của một đơn. Người bán và khách nhận cùng một view, nên mã hai bên thấy trùng nhau.
export interface VietQR {
  payload: string;
  amount: number;
  purpose: string;
  bank_bin: string;
  bank_account: string;
  bank_account_name: string;
}
