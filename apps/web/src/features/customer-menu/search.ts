import { badgeText } from "@/shared/lib/product-badge";
import type { MenuCategory } from "./api";
import type { MenuCard } from "./product-groups";

// fold: bỏ dấu, đ→d, chữ thường, bỏ khoảng trắng; "Cà phê" và "caphe" so khớp như nhau.
export function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\s+/g, "");
}

// matches: tìm trên tên món kèm loại món và dung tích của mọi món trong thẻ, nên gõ "nóng" hay "360" cũng ra.
export function matches(card: MenuCard, query: string): boolean {
  const q = fold(query);
  return q === "" || card.variants.some((p) => fold(`${p.name} ${badgeText(p.temperature, p.volume_ml)}`).includes(q));
}

export interface ProductGroup {
  id: string;
  // null: nhóm "all" khi người bán chưa có danh mục, không hiện tiêu đề.
  name: string | null;
  cards: MenuCard[];
}

export const OTHER_GROUP_ID = "other";

// groupByCategory: mỗi danh mục một nhóm theo thứ tự danh mục, thẻ giữ thứ tự menu; một thẻ có thể nằm ở nhiều nhóm
// nhưng mỗi nhóm chỉ một lần. Thẻ chưa thuộc danh mục nào vào nhóm "Khác" ở cuối. Nhóm rỗng bị bỏ.
export function groupByCategory(cards: MenuCard[], categories: MenuCategory[]): ProductGroup[] {
  if (categories.length === 0) return [{ id: "all", name: null, cards }];
  const known = new Set(categories.map((c) => c.id));
  const groups: ProductGroup[] = categories.map((c) => ({
    id: c.id,
    name: c.name,
    cards: cards.filter((card) => card.categoryIds.includes(c.id)),
  }));
  groups.push({
    id: OTHER_GROUP_ID,
    name: "Khác",
    cards: cards.filter((card) => !card.categoryIds.some((id) => known.has(id))),
  });
  return groups.filter((g) => g.cards.length > 0);
}
