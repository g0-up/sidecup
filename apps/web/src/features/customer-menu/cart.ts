import { badgeText, type VariantKey } from "@/shared/lib/product-badge";
import type { Ice, MenuProduct, MenuVariant, Sweet } from "./api";

// Cùng số với API: tổng số món (đồ uống và đồ ăn) của một đơn.
export const MAX_ITEMS_PER_ORDER = 50;
export const DEFAULT_SWEET: Sweet = "medium";
export const DEFAULT_ICE: Ice = "normal";

export interface CartLine {
  productId: string;
  // "none": đồ ăn, không có loại lạnh/nóng.
  temperature: VariantKey;
  name: string;
  volumeMl: number | null;
  unitPrice: number;
  qty: number;
  sweet: Sweet | null; // null: món không có tuỳ chọn ngọt
  ice: Ice | null; // null: loại này không có đá
}

export type CartState = CartLine[];

// Một loại của một món trong giỏ: dùng cho lỗi PRODUCT_UNAVAILABLE và dòng đã hết.
export interface VariantRef {
  productId: string;
  temperature: VariantKey;
}

export type CartAction =
  | { type: "add"; line: CartLine }
  | { type: "setQty"; index: number; qty: number }
  | { type: "remove"; index: number }
  | { type: "setOptions"; index: number; sweet: Sweet | null; ice: Ice | null }
  | { type: "split"; index: number }
  | { type: "decrementVariant"; productId: string; temperature: VariantKey }
  | { type: "removeVariants"; items: VariantRef[] }
  | { type: "replace"; state: CartState }
  | { type: "clear" };

const sameVariant = (a: VariantRef, b: VariantRef) => a.productId === b.productId && a.temperature === b.temperature;
const sameKey = (a: CartLine, b: CartLine) => sameVariant(a, b) && a.sweet === b.sweet && a.ice === b.ice;
const atLeastOne = (n: number) => Math.max(1, Math.floor(n));

export const variantKey = (r: VariantRef) => `${r.productId}:${r.temperature}`;

// maxQtyAt: số món tối đa dòng `index` được có mà tổng cả giỏ vẫn ≤ 50.
export function maxQtyAt(state: CartState, index: number): number {
  const line = state[index];
  return Math.max(1, MAX_ITEMS_PER_ORDER - cartCount(state) + (line?.qty ?? 0));
}

// lineFor: dòng giỏ cho một lần bấm + trên dòng loại, với độ ngọt và đá mặc định.
export function lineFor(product: MenuProduct, variant: MenuVariant, qty = 1): CartLine {
  return {
    productId: product.id,
    temperature: variant.temperature,
    name: product.name,
    volumeMl: variant.volume_ml,
    unitPrice: variant.price,
    qty,
    sweet: product.has_sweet ? DEFAULT_SWEET : null,
    ice: variant.has_ice ? DEFAULT_ICE : null,
  };
}

// withOptions: đổi ngọt/đá của dòng `index`; trùng hẳn một dòng khác thì gộp vào dòng đó (tổng giỏ không đổi).
// Trả kèm vị trí của dòng còn lại sau khi gộp để giỏ đưa focus về đúng chỗ.
export function withOptions(
  state: CartState,
  index: number,
  sweet: Sweet | null,
  ice: Ice | null,
): { state: CartState; index: number } {
  const line = state[index];
  if (!line) return { state, index };
  const changed = { ...line, sweet, ice };
  const into = state.findIndex((l, j) => j !== index && sameKey(l, changed));
  if (into === -1) return { state: state.map((l, j) => (j === index ? changed : l)), index };
  const rest = state.filter((_, j) => j !== index);
  const at = into > index ? into - 1 : into;
  return { state: rest.map((l, j) => (j === at ? { ...l, qty: l.qty + line.qty } : l)), index: at };
}

// Gộp dòng cùng (món, loại, ngọt, đá) giống API; tổng cả giỏ tối đa 50 món.
// Riêng "Tách 1 món" được để hai dòng giống nhau cho tới khi khách đổi tuỳ chọn của bản tách.
export function cartReducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case "add": {
      const room = MAX_ITEMS_PER_ORDER - cartCount(state);
      if (room <= 0) return state;
      const add = Math.min(room, atLeastOne(action.line.qty));
      const i = state.findIndex((l) => sameKey(l, action.line));
      if (i === -1) return [...state, { ...action.line, qty: add }];
      return state.map((l, j) => (j === i ? { ...l, qty: l.qty + add } : l));
    }
    case "setQty": {
      // Chỉ kẹp khi tăng, và không kẹp xuống dưới số đang có: giỏ cũ khôi phục quá 50 món vẫn bớt từng món một.
      const next = atLeastOne(action.qty);
      return state.map((l, j) =>
        j === action.index
          ? { ...l, qty: next > l.qty ? Math.max(l.qty, Math.min(maxQtyAt(state, j), next)) : next }
          : l,
      );
    }
    case "remove":
      return state.filter((_, j) => j !== action.index);
    case "setOptions":
      return withOptions(state, action.index, action.sweet, action.ice).state;
    case "split": {
      const line = state[action.index];
      if (!line || line.qty < 2) return state;
      return [
        ...state.slice(0, action.index),
        { ...line, qty: line.qty - 1 },
        { ...line, qty: 1 },
        ...state.slice(action.index + 1),
      ];
    }
    case "decrementVariant": {
      let i = state.length - 1;
      while (i >= 0 && !sameVariant(state[i], action)) i--;
      if (i === -1) return state;
      return state[i].qty > 1
        ? state.map((l, j) => (j === i ? { ...l, qty: l.qty - 1 } : l))
        : state.filter((_, j) => j !== i);
    }
    case "removeVariants":
      return state.filter((l) => !action.items.some((r) => sameVariant(l, r)));
    case "replace":
      return action.state;
    case "clear":
      return [];
  }
}

export function cartTotal(state: CartState): number {
  return state.reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
}

export function cartCount(state: CartState): number {
  return state.reduce((sum, l) => sum + l.qty, 0);
}

// qtyOf: tổng số món của một loại, cộng mọi dòng khác ngọt/đá; số hiện trên nút +/− của dòng loại.
export function qtyOf(state: CartState, productId: string, temperature: VariantKey): number {
  return state.reduce((n, l) => (sameVariant(l, { productId, temperature }) ? n + l.qty : n), 0);
}

// canAdd: giỏ còn chỗ cho thêm một món (chưa đủ 50 món).
export function canAdd(state: CartState): boolean {
  return cartCount(state) < MAX_ITEMS_PER_ORDER;
}

// orderVerb: chữ trên nút đặt; giỏ có đồ ăn thì "Đặt món", chỉ đồ uống thì "Đặt nước".
export function orderVerb(state: CartState): string {
  return state.some((l) => l.temperature === "none") ? "Đặt món" : "Đặt nước";
}

const findVariant = (products: MenuProduct[], r: VariantRef) => {
  const product = products.find((p) => p.id === r.productId);
  return { product, variant: product?.variants.find((v) => v.temperature === r.temperature) };
};

// unavailableVariants: loại trong giỏ đã hết, bị bỏ hoặc món không còn trên menu → khoá nút đặt tới khi bỏ dòng.
export function unavailableVariants(state: CartState, products: MenuProduct[]): VariantRef[] {
  const out: VariantRef[] = [];
  for (const l of state) {
    if (findVariant(products, l).variant?.available === true) continue;
    if (!out.some((r) => sameVariant(r, l))) out.push({ productId: l.productId, temperature: l.temperature });
  }
  return out;
}

// refreshPrices: giá, tên, ml theo menu mới nhất; số tiền server trả về sau khi đặt mới là chân lý.
// Tuỳ chọn ngọt/đá theo món hiện tại (người bán vừa tắt đá của loại thì dòng bỏ đá), để API không từ chối đơn.
// Dòng vì thế trùng hẳn một dòng khác thì gộp vào dòng đó (tổng giỏ không đổi), như khi khách tự đổi tuỳ chọn.
export function refreshPrices(state: CartState, products: MenuProduct[]): CartState {
  let changed = false;
  const optionsChanged: boolean[] = [];
  const next = state.map((l, i) => {
    const { product, variant } = findVariant(products, l);
    optionsChanged[i] = false;
    if (!product || !variant) return l;
    const sweet = product.has_sweet ? (l.sweet ?? DEFAULT_SWEET) : null;
    const ice = variant.has_ice ? (l.ice ?? DEFAULT_ICE) : null;
    if (
      variant.price === l.unitPrice &&
      product.name === l.name &&
      variant.volume_ml === l.volumeMl &&
      sweet === l.sweet &&
      ice === l.ice
    ) {
      return l;
    }
    changed = true;
    optionsChanged[i] = sweet !== l.sweet || ice !== l.ice;
    return { ...l, unitPrice: variant.price, name: product.name, volumeMl: variant.volume_ml, sweet, ice };
  });
  if (!changed) return state;
  const out: CartState = [];
  next.forEach((l, i) => {
    const into = optionsChanged[i] ? out.findIndex((o) => sameKey(o, l)) : -1;
    if (into === -1) out.push(l);
    else out[into] = { ...out[into], qty: out[into].qty + l.qty };
  });
  return out;
}

// restoreCart: giỏ đọc lại từ sessionStorage. Dòng thiếu loại (lưu bởi bản trước khi món có loại) bị bỏ,
// vì không biết khách đã chọn lạnh hay nóng. Giỏ cũ quá 50 món giữ nguyên; API báo khi đặt và nút + bị khoá.
export function restoreCart(raw: unknown): CartState {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (l): l is CartLine =>
      typeof l === "object" &&
      l !== null &&
      typeof (l as CartLine).productId === "string" &&
      isVariantKey((l as CartLine).temperature) &&
      typeof (l as CartLine).unitPrice === "number" &&
      typeof (l as CartLine).qty === "number",
  ).map((l) => ({ ...l, volumeMl: l.volumeMl ?? null, sweet: l.sweet ?? null, ice: l.ice ?? null }));
}

const isVariantKey = (t: unknown): t is VariantKey => t === "cold" || t === "hot" || t === "none";

// lineBadge: "Lạnh · 500ml" của một dòng giỏ; dòng đồ ăn là chuỗi rỗng.
export const lineBadge = (l: Pick<CartLine, "temperature" | "volumeMl">) => badgeText(l.temperature, l.volumeMl);

export const SWEET_LABEL: Record<Sweet, string> = { less: "Ít ngọt", medium: "Vừa", sweet: "Ngọt" };
export const ICE_LABEL: Record<Ice, string> = { none: "Không đá", less: "Ít đá", normal: "Đá bình thường" };

export function optionsLabel(sweet: Sweet | null, ice: Ice | null): string {
  const parts: string[] = [];
  if (sweet) parts.push(sweet === "medium" ? "Ngọt vừa" : SWEET_LABEL[sweet]);
  if (ice) parts.push(ICE_LABEL[ice]);
  return parts.join(" · ");
}

// rejectedVariants: loại bị API từ chối trong lỗi PRODUCT_UNAVAILABLE. Đọc `items` (món + loại); dòng không ghi loại,
// hoặc bản API chỉ trả `product_ids`, nghĩa là mọi loại của món đó đang có trong giỏ.
export function rejectedVariants(details: Record<string, unknown> | undefined, cart: CartState): VariantRef[] {
  const out: VariantRef[] = [];
  const push = (r: VariantRef) => {
    if (!out.some((x) => sameVariant(x, r))) out.push(r);
  };
  const wholeProduct = (id: string) => {
    for (const l of cart) if (l.productId === id) push({ productId: id, temperature: l.temperature });
  };
  const items = details?.items;
  if (Array.isArray(items) && items.length > 0) {
    for (const it of items as { product_id?: unknown; temperature?: unknown }[]) {
      if (typeof it?.product_id !== "string") continue;
      if (isVariantKey(it.temperature)) push({ productId: it.product_id, temperature: it.temperature });
      else wholeProduct(it.product_id);
    }
    return out;
  }
  const ids = details?.product_ids;
  if (Array.isArray(ids)) for (const id of ids) if (typeof id === "string") wholeProduct(id);
  return out;
}
