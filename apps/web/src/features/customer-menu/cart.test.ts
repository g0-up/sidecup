import { describe, expect, it } from "vitest";
import type { MenuProduct, MenuVariant } from "./api";
import {
  canAdd,
  maxQtyAt,
  cartCount,
  cartReducer,
  cartTotal,
  lineFor,
  orderVerb,
  qtyOf,
  refreshPrices,
  rejectedVariants,
  restoreCart,
  unavailableVariants,
  withOptions,
  type CartLine,
} from "./cart";

const variant = (temperature: "cold" | "hot", extra: Partial<MenuVariant> = {}): MenuVariant => ({
  temperature,
  volume_ml: temperature === "cold" ? 500 : 360,
  price: temperature === "cold" ? 25000 : 22000,
  available: true,
  has_ice: temperature === "cold",
  ...extra,
});

const product = (id: string, variants: MenuVariant[], extra: Partial<MenuProduct> = {}): MenuProduct => ({
  id,
  name: id,
  image_url: null,
  has_sweet: true,
  category_ids: [],
  variants,
  ...extra,
});

const cfs = product("cfs", [variant("cold"), variant("hot")], { name: "Cà phê sữa" });
const water = product("water", [variant("cold", { volume_ml: null, price: 10000, has_ice: false })], {
  name: "Nước suối",
  has_sweet: false,
});
const banhMi = product("banhmi", [{ temperature: "none", volume_ml: null, price: 30000, available: true, has_ice: false }], {
  name: "Bánh mì",
  has_sweet: false,
});
const cold = lineFor(cfs, cfs.variants[0]);
const hot = lineFor(cfs, cfs.variants[1]);
const food = lineFor(banhMi, banhMi.variants[0]);

describe("lineFor", () => {
  it("dòng mặc định: ngọt Vừa khi món có độ ngọt, đá bình thường khi loại có đá", () => {
    expect(cold).toEqual({
      productId: "cfs",
      temperature: "cold",
      name: "Cà phê sữa",
      volumeMl: 500,
      unitPrice: 25000,
      qty: 1,
      sweet: "medium",
      ice: "normal",
    });
    expect(hot).toMatchObject({ temperature: "hot", volumeMl: 360, unitPrice: 22000, sweet: "medium", ice: null });
    expect(lineFor(water, water.variants[0])).toMatchObject({ sweet: null, ice: null, volumeMl: null });
  });
});

describe("lineFor đồ ăn", () => {
  it("dòng đồ ăn: loại none, không ml, không ngọt, không đá", () => {
    expect(food).toEqual({
      productId: "banhmi",
      temperature: "none",
      name: "Bánh mì",
      volumeMl: null,
      unitPrice: 30000,
      qty: 1,
      sweet: null,
      ice: null,
    });
  });
});

describe("orderVerb", () => {
  it("giỏ có đồ ăn ghi Đặt món, chỉ đồ uống ghi Đặt nước", () => {
    expect(orderVerb([cold, hot])).toBe("Đặt nước");
    expect(orderVerb([cold, food])).toBe("Đặt món");
    expect(orderVerb([])).toBe("Đặt nước");
  });
});

describe("cartReducer", () => {
  it("cùng món khác loại là hai dòng; cùng loại và tuỳ chọn thì gộp", () => {
    let s = cartReducer([], { type: "add", line: cold });
    s = cartReducer(s, { type: "add", line: hot });
    s = cartReducer(s, { type: "add", line: cold });
    s = cartReducer(s, { type: "add", line: { ...cold, sweet: "less" } });
    expect(s.map((l) => [l.temperature, l.sweet, l.qty])).toEqual([
      ["cold", "medium", 2],
      ["hot", "medium", 1],
      ["cold", "less", 1],
    ]);
    expect(cartCount(s)).toBe(4);
    expect(cartTotal(s)).toBe(3 * 25000 + 22000);
    expect(qtyOf(s, "cfs", "cold")).toBe(3);
    expect(qtyOf(s, "cfs", "hot")).toBe(1);
  });

  it("một dòng được quá 20 món; tổng giỏ tối đa 50 món, tính cả đồ ăn", () => {
    let s = cartReducer([], { type: "add", line: { ...food, qty: 15 } });
    s = cartReducer(s, { type: "add", line: { ...food, qty: 10 } });
    expect(s[0].qty).toBe(25);
    expect(canAdd(s)).toBe(true);
    s = cartReducer(s, { type: "add", line: { ...cold, qty: 30 } });
    expect(s.map((l) => l.qty)).toEqual([25, 25]);
    expect(canAdd(s)).toBe(false);
    expect(cartReducer(s, { type: "add", line: hot })).toBe(s);
    expect(maxQtyAt(s, 0)).toBe(25);
    expect(cartReducer(s, { type: "setQty", index: 0, qty: 40 }).map((l) => l.qty)).toEqual([25, 25]);
    s = cartReducer(s, { type: "setQty", index: 0, qty: 0 });
    expect(s[0].qty).toBe(1);
    expect(canAdd(s)).toBe(true);
    expect(maxQtyAt(s, 0)).toBe(25);
  });

  it("setOptions trùng dòng khác thì gộp vào dòng đó và trả vị trí dòng còn lại", () => {
    const s: CartLine[] = [{ ...cold, sweet: "less", qty: 2 }, hot, { ...cold, qty: 19 }];
    const r = withOptions(s, 2, "less", "normal");
    expect(r.state).toEqual([{ ...cold, sweet: "less", qty: 21 }, hot]);
    expect(r.index).toBe(0);
    // Dòng bị đổi nằm trước dòng gộp vào: vị trí dòng còn lại lùi một.
    const r2 = withOptions(s, 0, "medium", "normal");
    expect(r2.state).toEqual([hot, { ...cold, qty: 21 }]);
    expect(r2.index).toBe(1);
    expect(cartReducer(s, { type: "setOptions", index: 2, sweet: "less", ice: "normal" })).toEqual(r.state);
  });

  it("setOptions không trùng dòng nào thì chỉ đổi dòng đó", () => {
    const r = withOptions([cold, hot], 0, "sweet", "less");
    expect(r.state).toEqual([{ ...cold, sweet: "sweet", ice: "less" }, hot]);
    expect(r.index).toBe(0);
  });

  it("split tách 1 món ngay sau dòng; đổi tuỳ chọn bản tách thành dòng riêng", () => {
    let s = cartReducer([{ ...cold, qty: 3 }, hot], { type: "split", index: 0 });
    expect(s.map((l) => [l.temperature, l.qty])).toEqual([
      ["cold", 2],
      ["cold", 1],
      ["hot", 1],
    ]);
    s = cartReducer(s, { type: "setOptions", index: 1, sweet: "less", ice: "none" });
    expect(s).toEqual([{ ...cold, qty: 2 }, { ...cold, sweet: "less", ice: "none" }, hot]);
    // Dòng 1 ly không tách được.
    expect(cartReducer(s, { type: "split", index: 1 })).toBe(s);
  });

  it("giỏ đủ 50 món sau khi tách: không thêm được, dòng nào cũng chỉ tăng khi dòng khác giảm", () => {
    const s = cartReducer([{ ...cold, qty: 50 }], { type: "split", index: 0 });
    expect(s.map((l) => l.qty)).toEqual([49, 1]);
    expect(canAdd(s)).toBe(false);
    expect(cartReducer(s, { type: "add", line: cold })).toBe(s);
    expect(maxQtyAt(s, 1)).toBe(1);
    expect(cartReducer(s, { type: "setQty", index: 1, qty: 5 }).map((l) => l.qty)).toEqual([49, 1]);
    const lower = cartReducer(s, { type: "setQty", index: 0, qty: 10 });
    expect(cartReducer(lower, { type: "setQty", index: 1, qty: 45 }).map((l) => l.qty)).toEqual([10, 40]);
  });

  it("giỏ cũ quá 50 món: bớt từng món một, không tăng được", () => {
    const s: CartLine[] = [{ ...cold, qty: 20 }, { ...hot, qty: 40 }];
    expect(cartReducer(s, { type: "setQty", index: 1, qty: 39 }).map((l) => l.qty)).toEqual([20, 39]);
    expect(cartReducer(s, { type: "setQty", index: 0, qty: 21 }).map((l) => l.qty)).toEqual([20, 40]);
  });

  it("decrementVariant bớt dòng cuối của loại đó, bỏ dòng khi còn 1 món", () => {
    const s: CartLine[] = [{ ...cold, qty: 2 }, hot, { ...cold, sweet: "less" }];
    const a = cartReducer(s, { type: "decrementVariant", productId: "cfs", temperature: "cold" });
    expect(a).toEqual([{ ...cold, qty: 2 }, hot]);
    const b = cartReducer(a, { type: "decrementVariant", productId: "cfs", temperature: "cold" });
    expect(b).toEqual([cold, hot]);
    expect(cartReducer(b, { type: "decrementVariant", productId: "x", temperature: "cold" })).toBe(b);
  });

  it("removeVariants bỏ mọi dòng của loại đó, giữ loại kia của món", () => {
    const s = cartReducer([cold, { ...cold, sweet: "less" }, hot], {
      type: "removeVariants",
      items: [{ productId: "cfs", temperature: "cold" }],
    });
    expect(s).toEqual([hot]);
    expect(cartReducer(s, { type: "clear" })).toEqual([]);
  });
});

describe("unavailableVariants", () => {
  it("đánh dấu loại hết, loại bị bỏ và món biến khỏi menu", () => {
    const soldCold = { ...cfs, variants: [variant("cold", { available: false }), variant("hot")] };
    expect(unavailableVariants([cold, { ...cold, ice: "none" }, hot], [soldCold])).toEqual([
      { productId: "cfs", temperature: "cold" },
    ]);
    expect(unavailableVariants([cold, hot], [{ ...cfs, variants: [variant("cold")] }])).toEqual([
      { productId: "cfs", temperature: "hot" },
    ]);
    expect(unavailableVariants([cold], [water])).toEqual([{ productId: "cfs", temperature: "cold" }]);
    expect(unavailableVariants([cold, hot], [cfs])).toEqual([]);
  });
});

describe("refreshPrices", () => {
  it("người bán tắt đá: các dòng thành giống hệt thì gộp, tổng giỏ không đổi", () => {
    const s: CartLine[] = [{ ...cold, ice: "less", qty: 12 }, hot, { ...cold, qty: 10 }];
    const next = refreshPrices(s, [{ ...cfs, variants: [variant("cold", { has_ice: false }), variant("hot")] }]);
    expect(next).toEqual([{ ...cold, ice: null, qty: 22 }, hot]);
  });

  it("cập nhật giá, tên và ml theo loại; giữ nguyên tham chiếu khi không đổi", () => {
    const s = [cold, hot];
    expect(refreshPrices(s, [cfs])).toBe(s);
    const next = refreshPrices(s, [{ ...cfs, name: "Cà phê", variants: [variant("cold", { price: 27000 }), variant("hot")] }]);
    expect(next.map((l) => [l.name, l.unitPrice])).toEqual([
      ["Cà phê", 27000],
      ["Cà phê", 22000],
    ]);
  });

  it("loại vừa tắt đá thì dòng bỏ đá; món vừa tắt độ ngọt thì dòng bỏ ngọt", () => {
    const next = refreshPrices([cold], [{ ...cfs, has_sweet: false, variants: [variant("cold", { has_ice: false })] }]);
    expect(next[0]).toMatchObject({ sweet: null, ice: null });
  });
});

describe("restoreCart", () => {
  it("bỏ dòng thiếu loại do bản cũ lưu; giữ dòng mới", () => {
    const old = { productId: "cfs", name: "Cà phê sữa", unitPrice: 25000, qty: 1, sweet: "medium", ice: "normal" };
    expect(restoreCart([old, cold, null, "x", food])).toEqual([cold, food]);
    expect(restoreCart({ not: "array" })).toEqual([]);
  });
});

describe("rejectedVariants", () => {
  const cart = [cold, hot, lineFor(water, water.variants[0])];

  it("đọc items theo loại; dòng không ghi loại nghĩa là mọi loại của món trong giỏ", () => {
    expect(rejectedVariants({ items: [{ product_id: "cfs", temperature: "hot" }] }, cart)).toEqual([
      { productId: "cfs", temperature: "hot" },
    ]);
    expect(rejectedVariants({ items: [{ product_id: "cfs", temperature: null }] }, cart)).toEqual([
      { productId: "cfs", temperature: "cold" },
      { productId: "cfs", temperature: "hot" },
    ]);
  });

  it("chỉ có product_ids thì bỏ mọi loại của món đó", () => {
    expect(rejectedVariants({ product_ids: ["water"] }, cart)).toEqual([{ productId: "water", temperature: "cold" }]);
    expect(rejectedVariants(undefined, cart)).toEqual([]);
  });
});
