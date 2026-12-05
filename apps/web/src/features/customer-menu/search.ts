import { badgeText } from "@/shared/lib/product-badge";
import type { MenuCategory, MenuProduct } from "./api";

// fold: bỏ dấu, đ→d, chữ thường, bỏ khoảng trắng; "Cà phê" và "caphe" so khớp như nhau.
export function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\s+/g, "");
}

// matches: tìm trên tên món kèm loại món và dung tích, nên gõ "nóng" hay "360" cũng ra.
export function matches(p: MenuProduct, query: string): boolean {
  const q = fold(query);
  return q === "" || fold(`${p.name} ${badgeText(p.temperature, p.volume_ml)}`).includes(q);
}

export interface ProductGroup {
  id: string;
  // null: nhóm "all" khi người bán chưa có danh mục, không hiện tiêu đề.
  name: string | null;
  products: MenuProduct[];
}

export const OTHER_GROUP_ID = "other";

// groupByCategory: mỗi danh mục một nhóm theo thứ tự danh mục, món giữ thứ tự menu; một món có thể nằm ở nhiều nhóm.
// Món chưa thuộc danh mục nào vào nhóm "Khác" ở cuối. Nhóm rỗng bị bỏ.
export function groupByCategory(products: MenuProduct[], categories: MenuCategory[]): ProductGroup[] {
  if (categories.length === 0) return [{ id: "all", name: null, products }];
  const known = new Set(categories.map((c) => c.id));
  const groups: ProductGroup[] = categories.map((c) => ({
    id: c.id,
    name: c.name,
    products: products.filter((p) => p.category_ids.includes(c.id)),
  }));
  groups.push({
    id: OTHER_GROUP_ID,
    name: "Khác",
    products: products.filter((p) => !p.category_ids.some((id) => known.has(id))),
  });
  return groups.filter((g) => g.products.length > 0);
}
