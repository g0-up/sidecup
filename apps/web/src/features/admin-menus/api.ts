import { request } from "@/shared/api/http";

export interface MenuSummary {
  id: string;
  name: string;
  item_count: number;
  partner_count: number;
  created_at: string;
  updated_at: string;
}

// Giá riêng theo từng loại; null: loại đó bán theo giá ở Bảng giá. price là giá riêng của đồ ăn (loại "none").
export interface MenuItemInput {
  product_id: string;
  cold_price: number | null;
  hot_price: number | null;
  price: number | null;
}

export interface MenuDetail {
  id: string;
  name: string;
  items: MenuItemInput[];
  partners: { id: string; name: string }[];
  created_at: string;
  updated_at: string;
}

// Body POST/PUT đúng theo UpsertReq của API: lưu menu là gửi lại toàn bộ danh sách món.
export interface MenuInput {
  name: string;
  items: MenuItemInput[];
}

export const MENU_PRICE_MAX = 10_000_000;

export const menusKey = ["seller", "menus"] as const;
export const menuKey = (id: string) => ["seller", "menus", id] as const;

const menuPath = (id: string) => `/api/seller/menus/${encodeURIComponent(id)}`;

export async function listMenus(signal?: AbortSignal) {
  return (await request<{ menus: MenuSummary[] }>("/api/seller/menus", { signal })).menus;
}

export function getMenu(id: string, signal?: AbortSignal) {
  return request<MenuDetail>(menuPath(id), { signal });
}

export function createMenu(body: MenuInput) {
  return request<MenuDetail>("/api/seller/menus", { method: "POST", body });
}

export function updateMenu(id: string, body: MenuInput) {
  return request<MenuDetail>(menuPath(id), { method: "PUT", body });
}

export function deleteMenu(id: string) {
  return request<void>(menuPath(id), { method: "DELETE" });
}

// Tên gợi ý cho bản sao trong hộp nhân bản.
export const duplicateName = (name: string) => `${name} (bản sao)`;

// Nhân bản: bản sao có cùng món và giá riêng, không mang theo quán.
export function duplicateMenu(id: string, name: string) {
  return request<MenuDetail>(`${menuPath(id)}/duplicate`, { method: "POST", body: { name } });
}
