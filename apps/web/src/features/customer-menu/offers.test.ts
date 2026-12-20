import { describe, expect, it } from "vitest";
import type { CampaignSummary, CreateOrderLine, QuoteOffer } from "./api";
import {
  bestOfferId,
  cartKey,
  checkout,
  isFresh,
  lineDiscounts,
  nudgeDiscount,
  offerRows,
  reconcileSelection,
  type QuoteState,
} from "./offers";

const tea: CreateOrderLine = { product_id: "tea", temperature: "cold", qty: 2, sweet: "medium", ice: "normal" };
const cake: CreateOrderLine = { product_id: "cake", temperature: "none", qty: 1 };
const items = [tea, cake];
const camps: CampaignSummary[] = [
  { id: "a", name: "Giảm 15k", description: "Đơn từ 50k" },
  { id: "b", name: "Trà thứ hai 0đ", description: "" },
];
const ids = camps.map((c) => c.id);
const key = cartKey(items, ids);

function offer(id: string, o: Partial<QuoteOffer>): QuoteOffer {
  return { id, name: id, description: "", eligible: true, discount: 0, total: 60000, lines: [], ...o };
}
const ready = (offers: QuoteOffer[], k = key): QuoteState => ({
  status: "ready",
  cartKey: k,
  quote: { subtotal: 60000, list_subtotal: 60000, offers },
});

describe("lựa chọn ưu đãi", () => {
  it("chưa có báo giá: mọi hàng đang tính, chưa chọn thì đặt giá gốc", () => {
    const q: QuoteState = { status: "loading", cartKey: key };
    expect(offerRows(camps, q, key).map((r) => r.state)).toEqual(["pending", "pending"]);
    expect(checkout(60000, null, q, key)).toEqual({ kind: "plain", total: 60000 });
  });

  it("báo giá khớp giỏ, chọn ưu đãi áp được: gửi expected_total bằng total của offer", () => {
    const q = ready([offer("a", { discount: 15000, total: 45000 })]);
    expect(checkout(60000, "a", q, key)).toMatchObject({
      kind: "campaign",
      campaign_id: "a",
      discount: 15000,
      total: 45000,
      expected_total: 45000,
    });
  });

  it("giỏ đổi sau báo giá: đã chọn thì phải chờ báo giá mới", () => {
    const q = ready([offer("a", { discount: 15000, total: 45000 })]);
    const changed = cartKey([{ ...tea, qty: 3 }, cake], ids);
    expect(isFresh(q, changed)).toBe(false);
    expect(checkout(75000, "a", q, changed)).toEqual({ kind: "waiting" });
  });

  it("danh sách ưu đãi đổi cũng làm báo giá cũ hết khớp", () => {
    expect(cartKey(items, ["a"])).not.toBe(cartKey(items, ["a", "b"]));
  });

  it("ưu đãi đã chọn bị gỡ khỏi menu thì bỏ chọn", () => {
    const rows = offerRows([camps[1]], { status: "idle" }, key);
    expect(reconcileSelection("a", rows)).toBeNull();
    expect(reconcileSelection("b", rows)).toBe("b");
  });

  it("ưu đãi đã chọn thành chưa áp được sau báo giá mới thì bỏ chọn", () => {
    const rows = offerRows(camps, ready([offer("a", { eligible: false, reason: "not_eligible", hint: "Thêm 10.000đ" })]), key);
    expect(rows[0]).toMatchObject({ state: "ineligible", hint: "Thêm 10.000đ" });
    expect(reconcileSelection("a", rows)).toBeNull();
  });

  it("báo giá lỗi: mọi hàng đang tính, đã chọn thì chờ", () => {
    const q: QuoteState = { status: "error", cartKey: key };
    expect(offerRows(camps, q, key).every((r) => r.state === "pending")).toBe(true);
    expect(checkout(60000, "a", q, key)).toEqual({ kind: "waiting" });
  });

  it("thiếu hint thì dùng câu dự phòng", () => {
    const rows = offerRows(camps, ready([offer("a", { eligible: false })]), key);
    expect(rows[0].hint).toBeTruthy();
  });

  it("sắp xếp: áp được giảm nhiều trước, rồi chưa áp được; nhãn tốt nhất chỉ khi có từ hai ưu đãi áp được", () => {
    const rows = offerRows(
      camps,
      ready([
        offer("x", { eligible: false, hint: "h" }),
        offer("a", { discount: 5000 }),
        offer("b", { discount: 15000 }),
      ]),
      key,
    );
    expect(rows.map((r) => r.id)).toEqual(["b", "a", "x"]);
    expect(bestOfferId(rows)).toBe("b");
    expect(bestOfferId(rows.filter((r) => r.id !== "a"))).toBeNull();
  });

  it("lời mời mở giỏ: số giảm lớn nhất khi chưa chọn, không có khi đã chọn hoặc chưa có số", () => {
    const rows = offerRows(camps, ready([offer("a", { discount: 5000 }), offer("b", { discount: 15000 })]), key);
    expect(nudgeDiscount(rows, null)).toBe(15000);
    expect(nudgeDiscount(rows, "a")).toBeNull();
    expect(nudgeDiscount(offerRows(camps, { status: "idle" }, key), null)).toBeNull();
  });
});

describe("lineDiscounts", () => {
  it("dòng không gộp: phần giảm theo đúng index", () => {
    expect(lineDiscounts(items, [40000, 20000], [{ index: 1, discount: 20000 }])).toEqual([0, 20000]);
  });

  it("hai dòng giống hệt sau khi tách: chia phần giảm của dòng gộp, tổng giữ nguyên, không dòng nào âm", () => {
    const split = [cake, { ...tea, qty: 1 }, { ...tea, qty: 1 }];
    const d = lineDiscounts(split, [20000, 20000, 20000], [{ index: 1, discount: 30000 }]);
    expect(d).toEqual([0, 20000, 10000]);
    expect(d.reduce((a, b) => a + b, 0)).toBe(30000);
  });

  it("giảm cả đơn không có dòng: không gạch dòng nào", () => {
    expect(lineDiscounts(items, [40000, 20000], [])).toEqual([0, 0]);
  });
});

// Các ca gộp dòng có ca cùng tên trong TestMergeLinesToppingMergeKey ở
// apps/api/internal/features/orders/pricing_test.go: index trong báo giá là vị trí dòng sau khi API gộp,
// nên lineDiscounts phải gom dòng giỏ theo đúng khoá đó.
describe("lineDiscounts với topping", () => {
  const pearl = "t-c-pearl";
  const aloe = "t-a-aloe";
  const withTops = (qty: number, ...toppings: { id: string; qty: number }[]): CreateOrderLine => ({
    ...tea,
    qty,
    ...(toppings.length > 0 ? { toppings } : {}),
  });
  const top = (id: string, qty: number) => ({ id, qty });
  // Nhóm của từng dòng giỏ: cho mỗi dòng gộp một phần giảm riêng rồi xem dòng giỏ nào nhận.
  const groups = (lines: CreateOrderLine[]) => {
    const n = lines.length;
    const quote = Array.from({ length: n }, (_, index) => ({ index, discount: 10 ** index }));
    return lineDiscounts(lines, lines.map(() => 10 ** n), quote);
  };

  it("cùng bộ topping thì gộp", () => {
    expect(groups([withTops(1, top(pearl, 2)), withTops(2, top(pearl, 2))])).toEqual([1, 0]);
  });
  it("khác số lượng topping thì tách", () => {
    expect(groups([withTops(1, top(pearl, 2)), withTops(1, top(pearl, 1))])).toEqual([1, 10]);
  });
  it("khác topping thì tách", () => {
    expect(groups([withTops(1, top(pearl, 1)), withTops(1, top(aloe, 1))])).toEqual([1, 10]);
  });
  it("có topping và không topping thì tách", () => {
    expect(groups([withTops(1), withTops(1, top(pearl, 1)), withTops(2)])).toEqual([1, 10, 0]);
  });
  it("thứ tự gửi khác nhau vẫn gộp", () => {
    expect(groups([withTops(1, top(pearl, 2), top(aloe, 1)), withTops(1, top(aloe, 1), top(pearl, 2))])).toEqual([1, 0]);
  });
  it("toppings rỗng như không gửi", () => {
    expect(groups([{ ...tea, qty: 1, toppings: [] }, withTops(1)])).toEqual([1, 0]);
  });
  it("khác ngọt đá thì tách dù cùng topping", () => {
    expect(groups([{ ...withTops(1, top(pearl, 1)), sweet: "less" }, withTops(1, top(pearl, 1))])).toEqual([1, 10]);
  });

  it("hai dòng cùng món khác topping: phần giảm rơi đúng dòng theo index của báo giá", () => {
    const lines = [withTops(2, top(pearl, 2), top(aloe, 1)), withTops(1, top(pearl, 1))];
    // Tiền món của từng dòng (giá món × số lượng), không gồm topping.
    expect(lineDiscounts(lines, [50000, 25000], [{ index: 1, discount: 25000 }])).toEqual([0, 25000]);
    expect(lineDiscounts(lines, [50000, 25000], [{ index: 0, discount: 50000 }])).toEqual([50000, 0]);
  });

  it("phần giảm của dòng không vượt tiền món, dù dòng có topping", () => {
    const lines = [withTops(2, top(pearl, 2), top(aloe, 1))];
    expect(lineDiscounts(lines, [50000], [{ index: 0, discount: 88000 }])).toEqual([50000]);
  });

  it("cartKey đổi khi số lượng topping đổi, nên báo giá cũ hết khớp", () => {
    const a = cartKey([withTops(1, top(pearl, 1))], ids);
    expect(cartKey([withTops(1, top(pearl, 2))], ids)).not.toBe(a);
    expect(cartKey([withTops(1)], ids)).not.toBe(a);
    expect(cartKey([withTops(1, top(pearl, 1))], ids)).toBe(a);
  });
});
