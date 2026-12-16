import type { QueryClient } from "@tanstack/react-query";
import { productsKey } from "@/features/admin-products/api";
import { request } from "@/shared/api/http";

export interface Topping {
  id: string;
  name: string;
  price: number;
  image_url: string | null;
  // Tắt thì khách không thấy ở mọi món đang gắn; form món vẫn hiện để người bán gắn sẵn.
  active: boolean;
  sort: number;
  // Số món chưa xoá đang gắn topping này.
  product_count: number;
}

// Body POST/PUT đúng theo UpsertReq của API. PUT thiếu image_url thì ảnh bị bỏ, nên luôn gửi.
export interface ToppingInput {
  name: string;
  price: number;
  image_url: string | null;
  sort: number;
}

export const TOPPING_NAME_MAX = 100;
export const TOPPING_PRICE_MAX = 10_000_000;

export const toppingsKey = ["seller", "toppings"] as const;

const toppingPath = (id: string) => `/api/seller/toppings/${encodeURIComponent(id)}`;

export async function listToppings(signal?: AbortSignal) {
  return (await request<{ toppings: Topping[] }>("/api/seller/toppings", { signal })).toppings;
}

// Topping mới luôn đang bán.
export function createTopping(body: ToppingInput) {
  return request<Topping>("/api/seller/toppings", { method: "POST", body });
}

export function updateTopping(id: string, body: ToppingInput) {
  return request<Topping>(toppingPath(id), { method: "PUT", body });
}

export function setToppingActive(id: string, active: boolean) {
  return request<Topping>(`${toppingPath(id)}/active`, { method: "PATCH", body: { active } });
}

// Lưu trữ: topping rời mọi món và không khôi phục được; đơn cũ giữ nguyên tên và giá.
export function archiveTopping(id: string) {
  return request<void>(toppingPath(id), { method: "DELETE" });
}

// Sau mỗi lần ghi: danh sách topping đổi, và topping_ids của món đổi theo khi lưu trữ.
export function refreshToppings(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: toppingsKey });
  void qc.invalidateQueries({ queryKey: productsKey });
}
