import { request } from "@/shared/api/http";
import type { PaymentPreference, PublicOrder } from "@/shared/api/orders";
import type { VietQR } from "@/shared/api/vietqr";

export type { PublicOrder } from "@/shared/api/orders";

export interface OrderResponse extends PublicOrder {
  server_time: string;
}

export function getOrder(id: string, signal?: AbortSignal) {
  return request<OrderResponse>(`/api/orders/${encodeURIComponent(id)}`, { signal });
}

export function cancelOrder(id: string) {
  return request<OrderResponse>(`/api/orders/${encodeURIComponent(id)}/cancel`, { method: "POST" });
}

// choosePayment ghi cách trả khách chọn; chỉ một lần và chỉ máy đã đặt đơn.
export function choosePayment(id: string, preference: PaymentPreference) {
  return request<OrderResponse>(`/api/orders/${encodeURIComponent(id)}/payment-preference`, {
    method: "POST",
    body: { preference },
  });
}

// getOrderVietQR trả mã chuyển khoản khi khách đã chọn chuyển khoản và quán đã nhận đơn.
export function getOrderVietQR(id: string, signal?: AbortSignal) {
  return request<VietQR>(`/api/orders/${encodeURIComponent(id)}/vietqr`, { signal });
}
