import type { PayoutPeriod } from "@/features/admin-partners/api";
import { request } from "@/shared/api/http";

// Quán đang gán cho sale, kèm % của sale tại quán đó (0..1).
export interface SalePartner {
  id: string;
  name: string;
  active: boolean;
  sale_commission_rate: number;
}

export interface Sale {
  id: string;
  name: string;
  payout_period: PayoutPeriod;
  active: boolean;
  partners: SalePartner[];
  created_at: string;
  updated_at: string;
}

// Body POST/PUT đúng theo UpsertReq của API. Sale không có route xoá: thôi làm thì tắt.
export interface SaleInput {
  name: string;
  payout_period: PayoutPeriod;
  active: boolean;
}

export const salesKey = ["seller", "sales"] as const;

const salePath = (id: string) => `/api/seller/sales/${encodeURIComponent(id)}`;

// API trả sale đang hoạt động trước, rồi theo tên.
export async function listSales(signal?: AbortSignal) {
  return (await request<{ sales: Sale[] }>("/api/seller/sales", { signal })).sales;
}

export function createSale(body: SaleInput) {
  return request<Sale>("/api/seller/sales", { method: "POST", body });
}

export function updateSale(id: string, body: SaleInput) {
  return request<Sale>(salePath(id), { method: "PUT", body });
}
