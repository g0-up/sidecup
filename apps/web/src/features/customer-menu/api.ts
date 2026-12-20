import { request, requestWithStatus } from "@/shared/api/http";
import type { VariantKey } from "@/shared/lib/product-badge";

export type Sweet = "less" | "medium" | "sweet";
export type Ice = "none" | "less" | "normal";
export type OrderingReason = "paused" | "closed" | "inactive";

// Một loại của món (lạnh, nóng, hoặc "none" của đồ ăn: không ml, không đá); giá đã tính theo menu của quán.
// Thứ tự: lạnh, nóng, "none".
export interface MenuVariant {
  temperature: VariantKey;
  volume_ml: number | null;
  price: number;
  // Giá gốc khi đợt giảm toàn menu làm đổi giá loại này; price lúc đó là giá bán sau giảm.
  list_price?: number;
  available: boolean;
  has_ice: boolean;
}

// Đợt giảm toàn menu đang chạy của quán.
export interface MenuDiscount {
  name: string;
  percent: number;
  ends_at: string;
}

export interface MenuProduct {
  id: string;
  name: string;
  image_url: string | null;
  has_sweet: boolean;
  // Danh mục món thuộc về, theo thứ tự danh mục; rỗng thì món nằm trong nhóm "Khác".
  category_ids: string[];
  // Topping khách chọn được cho món (đang bật), chi tiết nằm ở Menu.toppings; rỗng thì bấm + là vào giỏ ngay.
  topping_ids: string[];
  variants: MenuVariant[];
}

// Topping đang bật của ít nhất một món trên menu; thứ tự trong Menu.toppings là thứ tự hiện cho khách.
export interface MenuTopping {
  id: string;
  name: string;
  price: number;
  image_url: string | null;
}

export interface MenuCategory {
  id: string;
  name: string;
}

export interface Ordering {
  enabled: boolean;
  reason: OrderingReason | null;
  hours_today: string[];
}

export interface MyOrder {
  id: string;
  code: string;
  status: string;
}

// Ưu đãi đang chạy của quán; khách chọn trong giỏ, số tiền giảm lấy từ báo giá.
export interface CampaignSummary {
  id: string;
  name: string;
  description: string;
}

export interface Menu {
  partner: { name: string };
  table_label: string;
  eta_minutes: number;
  ordering: Ordering;
  products: MenuProduct[];
  // Chỉ những danh mục có món trong menu này, theo thứ tự người bán đặt.
  categories: MenuCategory[];
  toppings: MenuTopping[];
  my_orders: MyOrder[];
  campaigns: CampaignSummary[];
  menu_discount: MenuDiscount | null;
  // Mốc sớm nhất giá menu đổi (đợt giảm bắt đầu hoặc hết); trang tự tải lại lúc đó.
  price_changes_at: string | null;
  server_time: string;
}

// Data của message menu.updated; `revoked` chỉ có khi mã vừa bị thu hồi.
export interface MenuUpdate {
  products?: MenuProduct[];
  categories?: MenuCategory[];
  toppings?: MenuTopping[];
  ordering?: Ordering;
  campaigns?: CampaignSummary[];
  menu_discount?: MenuDiscount | null;
  price_changes_at?: string | null;
  revoked?: boolean;
}

export interface CreateOrderLine {
  product_id: string;
  // Luôn gửi: món có cả lạnh và nóng thì API bắt buộc chọn loại; đồ ăn gửi "none".
  temperature: VariantKey;
  qty: number;
  sweet?: Sweet;
  ice?: Ice;
  // Số lượng tính cho một món của dòng; server tự tra tên và giá. Dòng không topping thì bỏ khoá này.
  toppings?: { id: string; qty: number }[];
}

export interface CreateOrderBody {
  items: CreateOrderLine[];
  note?: string;
  // Bắt buộc: quán gọi khách khi giao và gửi tin trạng thái đơn qua Zalo.
  phone: string;
  // Không bắt buộc; chỉ người bán thấy.
  name?: string;
  address?: string;
  // Tổng khách đang thấy, luôn gửi: server tính lại, lệch thì trả 409 CAMPAIGN_UNAVAILABLE (reason total_changed).
  // Bắt buộc khi có campaign_id.
  campaign_id?: string;
  expected_total?: number;
}

// Phần giảm của một dòng; index là vị trí dòng sau khi server gộp các dòng cùng món, loại, ngọt, đá, bộ topping.
export interface QuoteLine {
  index: number;
  discount: number;
}

// Kết quả một ưu đãi trên giỏ; reason và hint chỉ có khi chưa áp được.
export interface QuoteOffer {
  id: string;
  name: string;
  description: string;
  eligible: boolean;
  reason?: string;
  hint?: string;
  discount: number;
  total: number;
  lines: QuoteLine[];
}

export interface Quote {
  // subtotal theo giá bán; list_subtotal theo giá gốc, chênh nhau đúng menu_discount.amount.
  subtotal: number;
  list_subtotal: number;
  menu_discount?: { name: string; percent: number; amount: number };
  offers: QuoteOffer[];
}

export interface CreatedOrder {
  id: string;
  code: string;
  status: string;
}

export function getMenu(token: string, signal?: AbortSignal) {
  return request<Menu>(`/api/t/${encodeURIComponent(token)}`, { signal });
}

export function createOrder(token: string, body: CreateOrderBody, idempotencyKey: string) {
  return requestWithStatus<CreatedOrder>(`/api/t/${encodeURIComponent(token)}/orders`, {
    method: "POST",
    body,
    headers: { "Idempotency-Key": idempotencyKey },
  });
}

// getQuote: báo giá mọi ưu đãi của quán trên giỏ hiện tại; không ghi gì, không giữ lượt.
export function getQuote(token: string, items: CreateOrderLine[], signal: AbortSignal) {
  return request<Quote>(`/api/t/${encodeURIComponent(token)}/quote`, { method: "POST", body: { items }, signal });
}
