import type { MenuProduct } from "./api";

// MenuCard là một thẻ trên menu khách: một món đơn, hoặc một cặp lạnh/nóng cùng group_id.
export interface MenuCard {
  // group_id của cặp, hoặc id món khi đơn.
  key: string;
  // Món đứng trước trong menu: lấy tên và ảnh cho thẻ.
  lead: MenuProduct;
  // 1 hoặc 2 món, theo thứ tự menu.
  variants: MenuProduct[];
  // Chỉ có khi thẻ là cặp.
  cold?: MenuProduct;
  hot?: MenuProduct;
  // Gộp danh mục của các món, theo thứ tự gặp trước.
  categoryIds: string[];
}

function single(p: MenuProduct): MenuCard {
  return { key: p.id, lead: p, variants: [p], categoryIds: p.category_ids };
}

// groupProducts gộp hai món cùng group_id thành một thẻ, đặt ở vị trí món đứng trước.
// Nhóm chỉ còn một món trong menu, hoặc (phòng hờ, DB đã chặn) hai món cùng loại, thì thành thẻ đơn.
export function groupProducts(products: MenuProduct[]): MenuCard[] {
  const members = new Map<string, MenuProduct[]>();
  for (const p of products) {
    if (p.group_id) members.set(p.group_id, [...(members.get(p.group_id) ?? []), p]);
  }
  const cards: MenuCard[] = [];
  const done = new Set<string>();
  for (const p of products) {
    const group = p.group_id ? members.get(p.group_id)! : [p];
    const [a, b] = group;
    if (group.length !== 2 || a.temperature === b.temperature) {
      cards.push(single(p));
      continue;
    }
    if (done.has(p.group_id!)) continue;
    done.add(p.group_id!);
    cards.push({
      key: p.group_id!,
      lead: a,
      variants: group,
      cold: a.temperature === "cold" ? a : b,
      hot: a.temperature === "hot" ? a : b,
      categoryIds: [...new Set([...a.category_ids, ...b.category_ids])],
    });
  }
  return cards;
}

// cardPrice: giá thấp nhất trong các món còn bán; from khi các món còn bán khác giá. null = hết cả.
export function cardPrice(card: MenuCard): { price: number; from: boolean } | null {
  const prices = card.variants.filter((v) => v.available).map((v) => v.price);
  if (prices.length === 0) return null;
  return { price: Math.min(...prices), from: new Set(prices).size > 1 };
}

// defaultVariant: Lạnh nếu còn, không thì Nóng nếu còn, hết cả thì Lạnh.
export function defaultVariant(card: MenuCard): MenuProduct {
  if (!card.cold || !card.hot) return card.lead;
  if (card.cold.available) return card.cold;
  return card.hot.available ? card.hot : card.cold;
}

// isPaired: món có món ghép khác loại cũng đang có mặt trong menu này.
export function isPaired(product: MenuProduct, products: MenuProduct[]): boolean {
  return (
    product.group_id !== null &&
    products.some((p) => p.id !== product.id && p.group_id === product.group_id && p.temperature !== product.temperature)
  );
}
