import { request } from "@/shared/api/http";
import type { Temperature } from "@/shared/lib/product-badge";

export interface Product {
  id: string;
  name: string;
  price: number;
  image_url: string | null;
  has_sweet: boolean;
  has_ice: boolean;
  available: boolean;
  sort: number;
  temperature: Temperature;
  volume_ml: number | null;
  menu_ids: string[];
  category_ids: string[];
  // Món khác loại (nóng ↔ lạnh) mà khách thấy chung một thẻ; null: không ghép.
  paired_product_id: string | null;
  created_at: string;
  updated_at: string;
}

// Body POST/PUT đúng theo UpsertReq của API (API từ chối field lạ).
export interface ProductInput {
  name: string;
  price: number;
  image_url: string | null;
  has_sweet: boolean;
  has_ice: boolean;
  sort: number;
  // Món nóng luôn được lưu không có đá.
  temperature: Temperature;
  // null: không ghi dung tích.
  volume_ml: number | null;
  available?: boolean;
  // Có thì đặt đúng tập menu chứa món; bỏ qua thì giữ nguyên.
  menu_ids?: string[];
  // Có thì đặt đúng tập danh mục của món; bỏ qua thì giữ nguyên.
  category_ids?: string[];
  // Form luôn gửi: id là ghép (bỏ ghép cũ), null là bỏ ghép cả hai món. API giữ nguyên cặp khi thiếu field.
  paired_product_id: string | null;
}

export const productsKey = ["seller", "products"] as const;

export async function listProducts(signal?: AbortSignal) {
  return (await request<{ products: Product[] }>("/api/seller/products", { signal })).products;
}

export function createProduct(body: ProductInput) {
  return request<Product>("/api/seller/products", { method: "POST", body });
}

export function updateProduct(id: string, body: ProductInput) {
  return request<Product>(`/api/seller/products/${encodeURIComponent(id)}`, { method: "PUT", body });
}

export function setProductAvailability(id: string, available: boolean) {
  return request<Product>(`/api/seller/products/${encodeURIComponent(id)}/availability`, {
    method: "PATCH",
    body: { available },
  });
}

// uploadProductImage gửi ảnh (đã thu nhỏ) lên kho ảnh và trả URL công khai để gán vào image_url.
export async function uploadProductImage(file: Blob) {
  const body = new FormData();
  body.append("file", file, "image");
  return (await request<{ url: string }>("/api/seller/products/images", { method: "POST", body })).url;
}
