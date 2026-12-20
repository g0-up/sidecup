import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { request } from "@/shared/api/http";

export type MenuDiscountStatus = "running" | "scheduled" | "off" | "expired";

export const STATUS_LABEL: Record<MenuDiscountStatus, string> = {
  running: "Đang chạy",
  scheduled: "Sắp tới",
  off: "Đã tắt",
  expired: "Hết hạn",
};

// MenuDiscount khớp View của API: một mức % cho mọi món của các quán được chọn, trong [starts_at, ends_at).
export interface MenuDiscount {
  id: string;
  name: string;
  percent: number;
  starts_at: string;
  ends_at: string;
  active: boolean;
  status: MenuDiscountStatus;
  partner_ids: string[];
  created_at: string;
  updated_at: string;
}

// Body POST/PUT đúng theo UpsertReq của API.
export interface MenuDiscountInput {
  name: string;
  percent: number;
  starts_at: string;
  ends_at: string;
  active: boolean;
  partner_ids: string[];
}

export const menuDiscountsKey = ["seller", "menu-discounts"] as const;
export const menuDiscountKey = (id: string) => ["seller", "menu-discounts", id] as const;

const BASE = "/api/seller/menu-discounts";
const menuDiscountPath = (id: string) => `${BASE}/${encodeURIComponent(id)}`;

export async function listMenuDiscounts(signal?: AbortSignal) {
  return (await request<{ menu_discounts: MenuDiscount[] }>(BASE, { signal })).menu_discounts;
}

export function getMenuDiscount(id: string, signal?: AbortSignal) {
  return request<MenuDiscount>(menuDiscountPath(id), { signal });
}

export function createMenuDiscount(body: MenuDiscountInput) {
  return request<MenuDiscount>(BASE, { method: "POST", body });
}

export function updateMenuDiscount(id: string, body: MenuDiscountInput) {
  return request<MenuDiscount>(menuDiscountPath(id), { method: "PUT", body });
}

export function deleteMenuDiscount(id: string) {
  return request<void>(menuDiscountPath(id), { method: "DELETE" });
}

export function setMenuDiscountActive(id: string, active: boolean) {
  return request<MenuDiscount>(`${menuDiscountPath(id)}/active`, { method: "PUT", body: { active } });
}

// Danh sách đã sắp theo trạng thái (đang chạy, sắp tới, tắt, hết hạn) từ server.
export function useMenuDiscounts() {
  return useQuery({ queryKey: menuDiscountsKey, queryFn: ({ signal }) => listMenuDiscounts(signal) });
}

export function useMenuDiscount(id: string | undefined) {
  return useQuery({
    queryKey: menuDiscountKey(id ?? ""),
    queryFn: ({ signal }) => getMenuDiscount(id!, signal),
    enabled: id !== undefined,
    // Không giữ cache khi rời trang: bật/tắt ở danh sách không tải lại bản chi tiết,
    // nên mở lại form phải đọc bản mới, kẻo lưu gửi lại trạng thái bật cũ.
    gcTime: 0,
  });
}

// Mọi mutation xong đều làm mới danh sách; không chờ tải lại để nút phản hồi ngay.
function useInvalidateList() {
  const qc = useQueryClient();
  return () => void qc.invalidateQueries({ queryKey: menuDiscountsKey });
}

// useSaveMenuDiscount: id null thì tạo mới, có id thì sửa toàn bộ.
export function useSaveMenuDiscount(id: string | null) {
  const onSuccess = useInvalidateList();
  return useMutation({
    mutationFn: (body: MenuDiscountInput) => (id ? updateMenuDiscount(id, body) : createMenuDiscount(body)),
    onSuccess,
  });
}

export function useDeleteMenuDiscount() {
  const onSuccess = useInvalidateList();
  return useMutation({ mutationFn: (id: string) => deleteMenuDiscount(id), onSuccess });
}

export function useSetMenuDiscountActive() {
  const onSuccess = useInvalidateList();
  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => setMenuDiscountActive(id, active),
    onSuccess,
  });
}
