import { formatVND } from "@/shared/lib/money";
import type { ItemGroup } from "./api";

// Catalog: món và danh mục để chọn nhóm món và đọc tên trong câu tóm tắt.
export interface Catalog {
  products: { id: string; name: string }[];
  categories: { id: string; name: string }[];
}

export type AdjustmentType = "free" | "percent" | "amount" | "fixed_price";
export interface Adjustment {
  type: AdjustmentType;
  value?: number;
}

// groupLabel: "món bất kỳ", "Trà sữa hoặc Cà phê", hoặc "(chưa chọn món)".
export function groupLabel(g: ItemGroup | undefined, cat: Catalog): string {
  if (!g) return "…";
  if (g.all) return "món bất kỳ";
  const names = g.product_ids
    ? g.product_ids.map((id) => cat.products.find((p) => p.id === id)?.name)
    : (g.category_ids ?? []).map((id) => cat.categories.find((c) => c.id === id)?.name);
  const list = names.filter(Boolean);
  return list.length ? list.join(" hoặc ") : "(chưa chọn món)";
}

// shortGroup: nhãn ngắn cho gợi ý tên, "món bất kỳ" rút còn "món".
export const shortGroup = (g: ItemGroup | undefined, cat: Catalog) => groupLabel(g, cat).toLowerCase().replace("món bất kỳ", "món");

export const adjText = (a: Adjustment) =>
  ({
    free: "miễn phí",
    percent: `giảm ${a.value ?? "…"}%`,
    amount: `giảm ${formatVND(a.value ?? 0)}`,
    fixed_price: `đồng giá ${formatVND(a.value ?? 0)}`,
  })[a.type];

// shortVND: 20000 → "20k" cho tên gợi ý; số lẻ giữ dạng đầy đủ.
export const shortVND = (n: number | undefined) => formatVND(n ?? 0).replace(/\.000đ$/, "k");

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// Kiểm tra chung, khoá lỗi theo đường dẫn field của API (vd. "config.buy.qty").
export type Errors = Record<string, string>;

export function intIn(v: number | undefined, min: number, max: number, path: string, msg: string, e: Errors) {
  if (!(v !== undefined && Number.isInteger(v) && v >= min && v <= max)) e[path] = msg;
}

export function groupOk(g: ItemGroup, path: string, e: Errors) {
  if (!g.all && !(g.product_ids ?? g.category_ids ?? []).length) e[path] = "Chọn ít nhất một món hoặc danh mục";
}

export function adjustmentOk(a: Adjustment, path: string, e: Errors) {
  if (a.type === "percent" && !(a.value !== undefined && a.value >= 1 && a.value <= 100)) e[`${path}.value`] = "Nhập từ 1 đến 100";
  if (a.type === "amount" && !(a.value !== undefined && a.value > 0)) e[`${path}.value`] = "Nhập số tiền giảm";
  if (a.type === "fixed_price" && a.value === undefined) e[`${path}.value`] = "Nhập giá mỗi món";
}
