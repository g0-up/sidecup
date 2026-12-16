import type { CampaignSummary, CreateOrderLine, Quote, QuoteLine } from "./api";
import { toppingSignature } from "./cart";

// Mọi số tiền giảm đến từ báo giá của server; file này chỉ quyết định hiện gì và gửi gì.

export type QuoteState =
  | { status: "idle" }
  | { status: "loading"; cartKey: string }
  | { status: "ready"; cartKey: string; quote: Quote }
  | { status: "error"; cartKey: string };

// cartKey: chuỗi ổn định của các dòng gửi báo giá và danh sách ưu đãi; đổi khi giỏ hoặc ưu đãi của quán đổi.
export function cartKey(items: CreateOrderLine[], campaignIds: string[]): string {
  return JSON.stringify([items, campaignIds]);
}

// Báo giá hiện tại có khớp giỏ không; không khớp thì chưa được đặt đơn kèm ưu đãi.
export function isFresh(q: QuoteState, key: string): q is Extract<QuoteState, { status: "ready" }> {
  return q.status === "ready" && q.cartKey === key;
}

export interface OfferRow {
  id: string;
  name: string;
  description: string;
  state: "pending" | "eligible" | "ineligible";
  discount?: number;
  hint?: string;
}

const FALLBACK_HINT = "Giỏ hiện tại chưa đủ điều kiện";

// Ưu đãi để hiện: lấy từ báo giá nếu khớp giỏ, ngược lại lấy danh sách menu, chưa có số.
// Thứ tự: áp được (giảm nhiều trước), đang tính, chưa áp được.
export function offerRows(campaigns: CampaignSummary[], q: QuoteState, key: string): OfferRow[] {
  if (!isFresh(q, key)) return campaigns.map(({ id, name, description }) => ({ id, name, description, state: "pending" }));
  const rows: OfferRow[] = q.quote.offers.map((o) =>
    o.eligible
      ? { id: o.id, name: o.name, description: o.description, state: "eligible", discount: o.discount }
      : { id: o.id, name: o.name, description: o.description, state: "ineligible", hint: o.hint || FALLBACK_HINT },
  );
  const rank = (r: OfferRow) => (r.state === "eligible" ? 0 : r.state === "pending" ? 1 : 2);
  return rows.sort((a, b) => rank(a) - rank(b) || (b.discount ?? 0) - (a.discount ?? 0));
}

// bestOfferId: nhãn "Tiết kiệm nhất" chỉ có nghĩa khi có từ hai ưu đãi áp được; rows đã sắp theo offerRows.
export function bestOfferId(rows: OfferRow[]): string | null {
  const eligible = rows.filter((r) => r.state === "eligible");
  return eligible.length > 1 ? eligible[0].id : null;
}

// nudgeDiscount: số giảm lớn nhất để mời khách mở giỏ; chỉ khi chưa chọn ưu đãi nào.
export function nudgeDiscount(rows: OfferRow[], selected: string | null): number | null {
  if (selected) return null;
  const best = rows.find((r) => r.state === "eligible");
  return best?.discount ?? null;
}

// Chọn được khi eligible; ưu đãi đã chọn mà hết áp được hoặc biến mất thì tự bỏ chọn; pending giữ nguyên.
export function reconcileSelection(selected: string | null, rows: OfferRow[]): string | null {
  if (!selected) return null;
  const row = rows.find((r) => r.id === selected);
  return !row || row.state === "ineligible" ? null : selected;
}

export type Checkout =
  | { kind: "plain"; total: number }
  | {
      kind: "campaign";
      total: number;
      discount: number;
      campaign_id: string;
      expected_total: number;
      name: string;
      lines: QuoteLine[];
    }
  | { kind: "waiting" }; // đã chọn ưu đãi nhưng báo giá chưa khớp giỏ

// Tổng hiển thị và dữ liệu gửi kèm đơn.
export function checkout(subtotal: number, selected: string | null, q: QuoteState, key: string): Checkout {
  if (!selected) return { kind: "plain", total: subtotal };
  if (!isFresh(q, key)) return { kind: "waiting" };
  const o = q.quote.offers.find((x) => x.id === selected);
  if (!o || !o.eligible) return { kind: "plain", total: subtotal };
  return {
    kind: "campaign",
    total: o.total,
    discount: o.discount,
    campaign_id: o.id,
    expected_total: o.total,
    name: o.name,
    lines: o.lines,
  };
}

// lineDiscounts: phần giảm cho từng dòng giỏ. Server gộp dòng cùng (món, loại, ngọt, đá, bộ topping) theo lần
// xuất hiện đầu và trả index sau gộp; giỏ có thể giữ hai dòng giống hệt (vừa "Tách 1 món"), nên chia phần giảm
// của dòng gộp lần lượt cho các dòng giỏ cùng nhóm, mỗi dòng tối đa bằng `amounts` của nó.
// `amounts` là tiền món (giá món × số lượng), không gồm topping: ưu đãi không giảm vào tiền topping.
export function lineDiscounts(items: CreateOrderLine[], amounts: number[], lines: QuoteLine[]): number[] {
  const groupOf = new Map<string, number>();
  const group = items.map((l) => {
    const k = [l.product_id, l.temperature, l.sweet ?? "", l.ice ?? "", toppingSignature(l.toppings ?? [])].join("|");
    if (!groupOf.has(k)) groupOf.set(k, groupOf.size);
    return groupOf.get(k)!;
  });
  const left = new Map<number, number>();
  for (const l of lines) left.set(l.index, (left.get(l.index) ?? 0) + l.discount);
  return items.map((_, i) => {
    const rest = left.get(group[i]) ?? 0;
    const d = Math.min(rest, amounts[i]);
    left.set(group[i], rest - d);
    return d;
  });
}
