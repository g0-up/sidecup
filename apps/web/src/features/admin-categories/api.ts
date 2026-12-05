import { request } from "@/shared/api/http";

export interface Category {
  id: string;
  name: string;
  sort: number;
  product_count: number;
  created_at: string;
  updated_at: string;
}

// Body POST/PUT đúng theo UpsertReq của API.
export interface CategoryInput {
  name: string;
  sort: number;
}

export const CATEGORY_NAME_MAX = 50;

export const categoriesKey = ["seller", "categories"] as const;

const categoryPath = (id: string) => `/api/seller/categories/${encodeURIComponent(id)}`;

export async function listCategories(signal?: AbortSignal) {
  return (await request<{ categories: Category[] }>("/api/seller/categories", { signal })).categories;
}

export function createCategory(body: CategoryInput) {
  return request<Category>("/api/seller/categories", { method: "POST", body });
}

export function updateCategory(id: string, body: CategoryInput) {
  return request<Category>(categoryPath(id), { method: "PUT", body });
}

export function deleteCategory(id: string) {
  return request<void>(categoryPath(id), { method: "DELETE" });
}
