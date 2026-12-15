import type { OrderStatus } from "@/shared/lib/order-status";
import { badgeText, type Temperature } from "@/shared/lib/product-badge";

export interface OrderItem {
  product_id: string;
  name: string;
  unit_price: number;
  qty: number;
  sweet: string | null;
  ice: string | null;
  // Dòng đồ ăn, và đơn đặt trước khi có loại món/dung tích, không có hai trường này.
  temperature?: Temperature | null;
  volume_ml?: number;
  line_total: number;
  // Phần giảm của dòng khi đơn có ưu đãi; line_total vẫn là giá gốc.
  discount?: number;
}

export type PaymentPreference = "cod" | "transfer";

// OrderBase là phần đơn khách và người bán đều thấy: không SĐT, không client_id.
interface OrderBase {
  id: string;
  code: string;
  status: OrderStatus;
  items: OrderItem[];
  note: string | null;
  // total là số khách trả = subtotal − discount_total.
  total: number;
  subtotal: number;
  discount_total: number;
  campaign_name: string | null;
  partner_name: string;
  table_label: string;
  cancel_reason: string | null;
  payment_method: "cash" | "transfer" | null;
  // Cách trả khách chọn trên trang đơn; null là chưa chọn. Cách trả thật vẫn là payment_method khi thu tiền.
  payment_preference: PaymentPreference | null;
  created_at: string;
  accepted_at: string | null;
  delivering_at: string | null;
  paid_at: string | null;
  closed_at: string | null;
  updated_at: string;
  // Đường tương đối về menu của bàn ("/t/<token>") cho nút gọi thêm.
  menu_path: string;
}

// PublicOrder là view của khách: thêm thời gian pha dự kiến, việc khách có nhận tin Zalo không
// và việc quán đã cài tài khoản ngân hàng để khách chọn chuyển khoản hay chưa.
export interface PublicOrder extends OrderBase {
  eta_minutes: number;
  notify_zalo: boolean;
  transfer_available: boolean;
}

// SellerOrder thêm SĐT, tên, địa chỉ của khách và hoa hồng; chỉ có sau khi người bán đăng nhập.
export interface SellerOrder extends OrderBase {
  partner_id: string;
  qr_token: string;
  customer_phone: string | null;
  customer_name: string | null;
  customer_address: string | null;
  commission_rate: number | null;
  commission_amount: number | null;
}

export const SWEET_TEXT: Record<string, string> = { less: "Ít ngọt", medium: "Ngọt vừa", sweet: "Ngọt" };
export const ICE_TEXT: Record<string, string> = { none: "Không đá", less: "Ít đá", normal: "Đá bình thường" };

export function itemOptions(it: Pick<OrderItem, "sweet" | "ice" | "temperature" | "volume_ml">): string {
  return [badgeText(it.temperature, it.volume_ml), it.sweet && SWEET_TEXT[it.sweet], it.ice && ICE_TEXT[it.ice]]
    .filter(Boolean)
    .join(" · ");
}
