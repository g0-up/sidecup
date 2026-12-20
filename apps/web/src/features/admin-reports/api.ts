import { query, request } from "@/shared/api/http";
import type { ReportParams } from "./period";

export interface CommissionLine {
  partner_id: string;
  partner_name: string;
  commission_rate: number;
  payout_period: "week" | "month";
  from: string;
  to: string;
  paid_count: number;
  revenue: number;
  // Tổng giảm toàn menu của các đơn đã thu (đã trừ sẵn trong doanh thu) và số đơn được giảm.
  menu_discount_total: number;
  menu_discount_count: number;
  failed_count: number;
  commission: number;
  adjustments_total: number;
  adjustments_count: number;
  net: number;
}

export interface CommissionTotal {
  paid_count: number;
  revenue: number;
  menu_discount_total: number;
  menu_discount_count: number;
  failed_count: number;
  commission: number;
  adjustments_total: number;
  net: number;
}

export interface CommissionReport {
  rows: CommissionLine[];
  total: CommissionTotal;
}

// Phần của một quán trong hoa hồng của sale. current_rate chỉ có khi quán còn gán cho sale này;
// quán đã chuyển sang sale khác (hoặc bỏ sale) có assigned=false.
export interface SaleCommissionPartner {
  partner_id: string;
  partner_name: string;
  current_rate: number | null;
  assigned: boolean;
  paid_count: number;
  revenue: number;
  commission: number;
}

export interface SaleCommissionLine {
  sale_id: string;
  sale_name: string;
  payout_period: "week" | "month";
  active: boolean;
  from: string;
  to: string;
  paid_count: number;
  revenue: number;
  commission: number;
  adjustments_total: number;
  adjustments_count: number;
  net: number;
  partners: SaleCommissionPartner[];
}

export interface SaleCommissionReport {
  rows: SaleCommissionLine[];
  total: Omit<CommissionTotal, "failed_count" | "menu_discount_total" | "menu_discount_count">;
}

export interface FunnelLine {
  partner_id: string;
  partner_name: string;
  day: string;
  views: number;
  orders: number;
  paid: number;
}

export interface FunnelReport {
  from: string;
  to: string;
  rows: FunnelLine[];
}

// Điều chỉnh thuộc đúng một quán hoặc một sale; phía còn lại null.
export interface Adjustment {
  id: string;
  partner_id: string | null;
  partner_name: string | null;
  sale_id: string | null;
  sale_name: string | null;
  order_id: string | null;
  order_code: string | null;
  amount: number;
  reason: string;
  created_by: string;
  created_at: string;
}

export interface AdjustmentInput {
  partner_id?: string;
  sale_id?: string;
  amount: number;
  reason: string;
  order_code?: string;
}

export const reportsKey = ["seller", "reports"] as const;
export const commissionKey = (p: ReportParams) => [...reportsKey, "commission", p] as const;
export const saleCommissionKey = (p: ReportParams) => [...reportsKey, "sale-commission", p] as const;
export const funnelKey = (p: ReportParams) => [...reportsKey, "funnel", p] as const;
export const adjustmentsKey = (p: ReportParams) => [...reportsKey, "adjustments", p] as const;

export function getCommission(p: ReportParams, signal?: AbortSignal) {
  return request<CommissionReport>(`/api/seller/reports/commission${query(p)}`, { signal });
}

export function getSaleCommission(p: ReportParams, signal?: AbortSignal) {
  return request<SaleCommissionReport>(`/api/seller/reports/sale-commission${query(p)}`, { signal });
}

// Bản tóm tắt text do server soạn (không có SĐT khách); client không ghép thêm dữ liệu đơn.
export function exportCommission(p: ReportParams) {
  return request<string>(`/api/seller/reports/commission/export${query(p)}`, { headers: { Accept: "text/plain, application/json" } });
}

export function getFunnel(p: ReportParams, signal?: AbortSignal) {
  return request<FunnelReport>(`/api/seller/reports/funnel${query(p)}`, { signal });
}

export async function listAdjustments(p: ReportParams, signal?: AbortSignal) {
  return (await request<{ adjustments: Adjustment[] }>(`/api/seller/adjustments${query(p)}`, { signal })).adjustments;
}

export function createAdjustment(body: AdjustmentInput) {
  return request<Adjustment>("/api/seller/adjustments", { method: "POST", body });
}
