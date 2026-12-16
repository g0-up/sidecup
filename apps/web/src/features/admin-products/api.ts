import type { QueryClient } from "@tanstack/react-query";
import { request } from "@/shared/api/http";
import type { Temperature, VariantKey } from "@/shared/lib/product-badge";

// Một loại phục vụ của món (Lạnh, Nóng, hoặc "none" của đồ ăn): dung tích, giá, còn/hết và khách có chọn đá không.
export interface Variant {
  temperature: VariantKey;
  // Loại "none" luôn null; ở đồ uống null chỉ có ở loại chuyển từ dữ liệu cũ chưa ghi dung tích.
  volume_ml: number | null;
  price: number;
  available: boolean;
  // Loại nóng và loại "none" luôn false.
  has_ice: boolean;
}

export type ProductKind = "drink" | "food";
export const KIND_TEXT: Record<ProductKind, string> = { drink: "Đồ uống", food: "Đồ ăn" };

export interface Product {
  id: string;
  name: string;
  // Đồ uống có loại lạnh/nóng; đồ ăn có đúng một loại "none" và không có độ ngọt.
  kind: ProductKind;
  image_url: string | null;
  has_sweet: boolean;
  sort: number;
  menu_ids: string[];
  category_ids: string[];
  // Topping đang gắn với món, kể cả topping đang tắt; không gồm topping đã lưu trữ.
  topping_ids: string[];
  // Lạnh, nóng rồi "none"; rỗng khi món chưa có loại nào (khách chưa thấy món).
  variants: Variant[];
}

// Body POST/PUT đúng theo UpsertReq của API (API từ chối field lạ). Giá và dung tích nằm ở từng loại.
export interface ProductInput {
  name: string;
  // POST thiếu thì là đồ uống; PUT thiếu thì giữ nguyên. Chỉ đổi được khi món chưa có loại nào.
  kind?: ProductKind;
  image_url: string | null;
  has_sweet: boolean;
  sort: number;
  // Có thì đặt đúng tập menu chứa món; bỏ qua thì giữ nguyên.
  menu_ids?: string[];
  // Có thì đặt đúng tập danh mục của món; bỏ qua thì giữ nguyên.
  category_ids?: string[];
  // Có thì đặt đúng tập topping gắn với món ([] là bỏ hết); bỏ qua thì giữ nguyên.
  topping_ids?: string[];
}

// Body PUT một loại. Thiếu available thì loại mới đang bán, loại cũ giữ trạng thái.
export interface VariantInput {
  // Bắt buộc với đồ uống; loại "none" không gửi (API bỏ qua).
  volume_ml?: number;
  price: number;
  has_ice?: boolean;
  available?: boolean;
}

export const TEMPERATURES: readonly Temperature[] = ["cold", "hot"];
// Các ô của một dòng Bảng giá: đồ uống có ô lạnh và nóng, đồ ăn một ô giá.
export const variantKeysOf = (p: Pick<Product, "kind">): readonly VariantKey[] =>
  p.kind === "food" ? ["none"] : TEMPERATURES;

export const productsKey = ["seller", "products"] as const;

const productPath = (id: string) => `/api/seller/products/${encodeURIComponent(id)}`;
const variantPath = (id: string, t: VariantKey) => `${productPath(id)}/variants/${t}`;

export async function listProducts(signal?: AbortSignal) {
  return (await request<{ products: Product[] }>("/api/seller/products", { signal })).products;
}

export function createProduct(body: ProductInput) {
  return request<Product>("/api/seller/products", { method: "POST", body });
}

export function updateProduct(id: string, body: ProductInput) {
  return request<Product>(productPath(id), { method: "PUT", body });
}

// Xoá món khỏi Bảng giá và mọi menu; khách không đặt được nữa, đơn cũ giữ nguyên tên và giá.
export function deleteProduct(id: string) {
  return request<void>(productPath(id), { method: "DELETE" });
}

// Thêm loại (201) hoặc sửa loại đã có (200); cả hai trả lại món.
export function putVariant(id: string, temperature: VariantKey, body: VariantInput) {
  return request<Product>(variantPath(id, temperature), { method: "PUT", body });
}

export function setVariantAvailability(id: string, temperature: VariantKey, available: boolean) {
  return request<Product>(`${variantPath(id, temperature)}/availability`, { method: "PATCH", body: { available } });
}

// Bỏ loại khỏi món; giá menu riêng của loại đó cũng bị xoá.
export function deleteVariant(id: string, temperature: VariantKey) {
  return request<Product>(variantPath(id, temperature), { method: "DELETE" });
}

export const variantOf = (p: Pick<Product, "variants">, t: VariantKey) => p.variants.find((v) => v.temperature === t);

export const byProductOrder = (a: Product, b: Product) => a.sort - b.sort || a.name.localeCompare(b.name, "vi");

// Ghi món API vừa trả vào cache danh sách để ô trên bảng giá đổi ngay, không cần tải lại.
export function cacheProduct(qc: QueryClient, saved: Product) {
  qc.setQueryData<Product[]>(productsKey, (list) => {
    if (!list) return list;
    return list.some((p) => p.id === saved.id) ? list.map((p) => (p.id === saved.id ? saved : p)) : [...list, saved];
  });
}

// uploadProductImage gửi ảnh (đã thu nhỏ) lên kho ảnh và trả URL công khai để gán vào image_url.
export async function uploadProductImage(file: Blob) {
  const body = new FormData();
  body.append("file", file, "image");
  return (await request<{ url: string }>("/api/seller/products/images", { method: "POST", body })).url;
}
