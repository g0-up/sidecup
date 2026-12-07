import { badgeText } from "@/shared/lib/product-badge";
import type { MenuCategory, MenuProduct } from "./api";

// fold: bỏ dấu, đ→d, chữ thường, bỏ khoảng trắng và dấu "·"; "Cà phê" và "caphe", "lạnh 500" và "Lạnh · 500ml" so khớp như nhau.
export function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[\s·]+/g, "");
}

// matches: tìm trên tên món kèm loại và dung tích của từng loại món có, nên gõ "nóng", "360" hay "nóng 360" cũng ra.
export function matches(product: MenuProduct, query: string): boolean {
  const q = fold(query);
  return (
    q === "" || product.variants.some((v) => fold(`${product.name} ${badgeText(v.temperature, v.volume_ml)}`).includes(q))
  );
}

export interface ProductGroup {
  id: string;
  name: string;
  products: MenuProduct[];
}

export const OTHER_GROUP_ID = "other";

// sectionId: id DOM của tiêu đề mục trên menu, để nút Danh mục cuộn tới và theo dõi mục đang xem.
export function sectionId(groupId: string): string {
  return `sec-${groupId}`;
}

// groupByCategory: mỗi danh mục một nhóm theo thứ tự danh mục, món giữ thứ tự menu; một món có thể nằm ở nhiều nhóm.
// Món chưa thuộc danh mục nào vào nhóm "Khác" ở cuối. Nhóm rỗng bị bỏ.
export function groupByCategory(products: MenuProduct[], categories: MenuCategory[]): ProductGroup[] {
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

// activeSectionIndex: mục đang xem là tiêu đề cuối cùng đã lên tới vạch (đáy hàng dính); chưa tiêu đề nào chạm vạch thì mục đầu.
// tops theo thứ tự mục trên trang.
export function activeSectionIndex(tops: number[], offset: number): number {
  let active = 0;
  tops.forEach((top, i) => {
    if (top <= offset) active = i;
  });
  return active;
}
