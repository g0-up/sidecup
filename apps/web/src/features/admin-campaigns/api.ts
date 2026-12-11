import type { OpenWindow } from "@/features/admin-partners/open-hours";
import { request } from "@/shared/api/http";

export type CampaignStatus = "running" | "scheduled" | "expired" | "exhausted" | "off";

export const STATUS_LABEL: Record<CampaignStatus, string> = {
  running: "Đang chạy",
  scheduled: "Sắp chạy",
  exhausted: "Hết lượt",
  off: "Đang tắt",
  expired: "Đã hết hạn",
};

// Nhóm món như JSON của API: mọi món, hoặc danh sách món, hoặc danh sách danh mục.
export interface ItemGroup {
  all?: boolean;
  product_ids?: string[];
  category_ids?: string[];
}

export type Condition = { kind: "min_subtotal"; amount: number } | { kind: "min_items"; count: number };
export type Limit = { kind: "total" | "daily"; max: number };

// Campaign khớp View của API. config theo từng loại; form của loại tự đọc.
export interface Campaign {
  id: string;
  name: string;
  description: string;
  kind: string;
  status: CampaignStatus;
  active: boolean;
  config_version: number;
  config: unknown;
  conditions: Condition[];
  limits: Limit[];
  starts_at: string | null;
  ends_at: string | null;
  schedule: OpenWindow[];
  partner_ids: string[];
  usage: { total: number; today: number };
  created_at: string;
  updated_at: string;
}

// Body POST/PUT đúng theo UpsertReq của API.
export interface CampaignInput {
  name: string;
  description: string;
  active: boolean;
  kind: string;
  config: unknown;
  conditions: Condition[];
  limits: Limit[];
  starts_at: string | null;
  ends_at: string | null;
  schedule: OpenWindow[];
  partner_ids: string[];
}

export const campaignsKey = ["seller", "campaigns"] as const;
export const campaignKey = (id: string) => ["seller", "campaigns", id] as const;
export const campaignKindsKey = ["seller", "campaign-kinds"] as const;

const campaignPath = (id: string) => `/api/seller/campaigns/${encodeURIComponent(id)}`;

export async function listCampaigns(signal?: AbortSignal) {
  return (await request<{ campaigns: Campaign[] }>("/api/seller/campaigns", { signal })).campaigns;
}

export function getCampaign(id: string, signal?: AbortSignal) {
  return request<Campaign>(campaignPath(id), { signal });
}

export function createCampaign(body: CampaignInput) {
  return request<Campaign>("/api/seller/campaigns", { method: "POST", body });
}

export function updateCampaign(id: string, body: CampaignInput) {
  return request<Campaign>(campaignPath(id), { method: "PUT", body });
}

export function deleteCampaign(id: string) {
  return request<void>(campaignPath(id), { method: "DELETE" });
}

export function setCampaignActive(id: string, active: boolean) {
  return request<Campaign>(`${campaignPath(id)}/active`, { method: "PUT", body: { active } });
}

// Loại server hỗ trợ, theo thứ tự server trả.
export async function listCampaignKinds(signal?: AbortSignal) {
  return (await request<{ kinds: { kind: string; version: number }[] }>("/api/seller/campaign-kinds", { signal })).kinds;
}
