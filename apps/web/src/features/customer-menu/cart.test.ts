import { describe, expect, it } from "vitest";
import type { MenuProduct, MenuTopping, MenuVariant } from "./api";
import {
  canAdd,
  maxQtyAt,
  cartCount,
  cartReducer,
  cartTotal,
  dropToppings,
  lineFor,
  lineUnit,
  orderVerb,
  qtyOf,
  refreshPrices,
  rejectedVariants,
  removedToppingNames,
  restoreCart,
  toppingSignature,
  toppingsFor,
  unavailableVariants,
  withOptions,
  type CartLine,
  type CartTopping,
} from "./cart";
import { orderItems } from "./submit";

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
  topping_ids: [],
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
      toppings: [],
    });
    expect(hot).toMatchObject({ temperature: "hot", volumeMl: 360, unitPrice: 22000, sweet: "medium", ice: null });
    expect(lineFor(water, water.variants[0])).toMatchObject({ sweet: null, ice: null, volumeMl: null });
  });

  it("lấy độ ngọt và đá khách chọn ở bảng chọn; món hoặc loại không có tuỳ chọn đó thì vẫn null", () => {
    const choice = { sweet: "less", ice: "none", toppings: [] } as const;
    expect(lineFor(cfs, cfs.variants[0], { ...choice, toppings: [] })).toMatchObject({ sweet: "less", ice: "none" });
    expect(lineFor(cfs, cfs.variants[1], { ...choice, toppings: [] })).toMatchObject({ sweet: "less", ice: null });
    expect(lineFor(water, water.variants[0], { ...choice, toppings: [] })).toMatchObject({ sweet: null, ice: null });
    // Bảng chọn trả null cho nhóm nó không hiện: dòng giỏ vẫn theo menu, không mất mức mặc định.
    expect(lineFor(cfs, cfs.variants[0], { sweet: null, ice: null, toppings: [] })).toMatchObject({
      sweet: "medium",
      ice: "normal",
    });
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
      toppings: [],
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
    const next = refreshPrices(s, [{ ...cfs, variants: [variant("cold", { has_ice: false }), variant("hot")] }], []);
    expect(next).toEqual([{ ...cold, ice: null, qty: 22 }, hot]);
  });

  it("cập nhật giá, tên và ml theo loại; giữ nguyên tham chiếu khi không đổi", () => {
    const s = [cold, hot];
    expect(refreshPrices(s, [cfs], [])).toBe(s);
    const next = refreshPrices(s, [{ ...cfs, name: "Cà phê", variants: [variant("cold", { price: 27000 }), variant("hot")] }], []);
    expect(next.map((l) => [l.name, l.unitPrice])).toEqual([
      ["Cà phê", 27000],
      ["Cà phê", 22000],
    ]);
  });

  it("loại vừa tắt đá thì dòng bỏ đá; món vừa tắt độ ngọt thì dòng bỏ ngọt", () => {
    const next = refreshPrices([cold], [{ ...cfs, has_sweet: false, variants: [variant("cold", { has_ice: false })] }], []);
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

describe("giỏ có topping", () => {
  // Mã cố ý không theo thứ tự menu: khoá gộp sắp theo mã, còn dòng giỏ hiện theo thứ tự menu.
  const pearl: MenuTopping = { id: "t-c-pearl", name: "Trân châu đen", price: 7000, image_url: null };
  const aloe: MenuTopping = { id: "t-a-aloe", name: "Nha đam", price: 5000, image_url: null };
  const rice: MenuTopping = { id: "t-b-rice", name: "Cơm", price: 0, image_url: null };
  const menuToppings = [pearl, aloe, rice];
  const milkTea = product("milktea", [variant("cold")], { name: "Trà sữa", topping_ids: [pearl.id, aloe.id] });
  const cup = milkTea.variants[0];
  const top = (t: MenuTopping, qty: number): CartTopping => ({ id: t.id, name: t.name, price: t.price, qty });
  const line = (qty: number, ...tops: CartTopping[]): CartLine => ({ ...lineFor(milkTea, cup, { toppings: tops }), qty });
  const add = (state: CartLine[], l: CartLine) => cartReducer(state, { type: "add", line: l });

  it("ví dụ nghiệm thu: Trà sữa 25.000đ + Trân châu đen ×2 + Nha đam, 2 ly là 88.000đ", () => {
    const l = line(2, top(pearl, 2), top(aloe, 1));
    expect(lineUnit(l)).toBe(44000);
    expect(cartTotal([l])).toBe(88000);
    // Giá món không đổi: ưu đãi chỉ tính trên phần này.
    expect(l.unitPrice).toBe(25000);
    expect(cartCount([l])).toBe(2);
  });

  it("topping 0đ không đổi tiền dòng; topping không tính vào 50 món", () => {
    const l = line(50, top(rice, 10));
    expect(cartTotal([l])).toBe(25000 * 50);
    expect(canAdd([line(49, top(pearl, 10))])).toBe(true);
    expect(canAdd([l])).toBe(false);
  });

  it("toppingsFor: chỉ topping gắn với món, theo thứ tự menu", () => {
    expect(toppingsFor(milkTea, menuToppings)).toEqual([pearl, aloe]);
    expect(toppingsFor(milkTea, [aloe, rice, pearl])).toEqual([aloe, pearl]);
    expect(toppingsFor(cfs, menuToppings)).toEqual([]);
  });

  // Các ca dưới đây có ca cùng tên trong TestMergeLinesToppingMergeKey ở
  // apps/api/internal/features/orders/pricing_test.go: giỏ và API phải gộp, tách dòng giống nhau.
  describe("khoá gộp dòng", () => {
    const qtys = (lines: CartLine[]) => lines.reduce(add, [] as CartLine[]).map((l) => l.qty);

    it("cùng bộ topping thì gộp", () => {
      expect(qtys([line(1, top(pearl, 2)), line(2, top(pearl, 2))])).toEqual([3]);
    });
    it("khác số lượng topping thì tách", () => {
      expect(qtys([line(1, top(pearl, 2)), line(1, top(pearl, 1))])).toEqual([1, 1]);
    });
    it("khác topping thì tách", () => {
      expect(qtys([line(1, top(pearl, 1)), line(1, top(aloe, 1))])).toEqual([1, 1]);
    });
    it("có topping và không topping thì tách", () => {
      expect(qtys([line(1), line(1, top(pearl, 1)), line(2)])).toEqual([3, 1]);
    });
    it("thứ tự gửi khác nhau vẫn gộp", () => {
      expect(qtys([line(1, top(pearl, 2), top(aloe, 1)), line(1, top(aloe, 1), top(pearl, 2))])).toEqual([2]);
    });
    it("mã trùng trong một dòng được cộng rồi mới so", () => {
      // API cộng mã trùng; giỏ không bao giờ gửi mã trùng trong một dòng: bảng chọn mỗi topping một ô,
      // và giỏ khôi phục từ sessionStorage bỏ mã lặp lại.
      const saved = restoreCart([{ ...line(1), toppings: [top(pearl, 1), top(pearl, 1)] }]);
      expect(orderItems(saved)[0].toppings).toEqual([{ id: pearl.id, qty: 1 }]);
    });
    it("toppings rỗng như không gửi", () => {
      expect(qtys([lineFor(milkTea, cup, { toppings: [] }), lineFor(milkTea, cup)])).toEqual([2]);
      expect(orderItems([lineFor(milkTea, cup, { toppings: [] })])[0]).not.toHaveProperty("toppings");
    });
    it("khác ngọt đá thì tách dù cùng topping", () => {
      expect(qtys([{ ...line(1, top(pearl, 1)), sweet: "less" }, line(1, top(pearl, 1))])).toEqual([1, 1]);
    });
  });

  it("toppingSignature: sắp theo mã topping, không theo thứ tự menu hay thứ tự chọn", () => {
    const want = "t-a-aloe:1,t-c-pearl:2";
    expect(toppingSignature([top(pearl, 2), top(aloe, 1)])).toBe(want);
    expect(toppingSignature([top(aloe, 1), top(pearl, 2)])).toBe(want);
    expect(toppingSignature([])).toBe("");
    expect(toppingSignature([top(pearl, 1), top(aloe, 2)])).not.toBe(want);
  });

  it("đổi ngọt đá chỉ gộp vào dòng cùng bộ topping", () => {
    const s = [{ ...line(1, top(pearl, 1)), sweet: "less" as const }, { ...line(1), sweet: "less" as const }, line(1, top(pearl, 1))];
    const next = withOptions(s, 2, "less", "normal");
    expect(next.state.map((l) => [l.qty, l.toppings.length])).toEqual([
      [2, 1],
      [1, 0],
    ]);
    expect(next.index).toBe(0);
  });

  describe("refreshPrices", () => {
    it("topping vừa tắt bị bỏ khỏi dòng, tổng tính lại, món vẫn ở giỏ", () => {
      const s = [line(2, top(pearl, 2), top(aloe, 1))];
      const next = refreshPrices(s, [{ ...milkTea, topping_ids: [pearl.id] }], [pearl]);
      expect(next).toEqual([line(2, top(pearl, 2))]);
      expect(cartTotal(next)).toBe(78000);
    });

    it("topping bị gỡ khỏi món nhưng còn ở món khác: chỉ dòng của món đó mất topping", () => {
      const other = product("other", [variant("cold")], { topping_ids: [pearl.id] });
      const otherLine = lineFor(other, other.variants[0], { toppings: [top(pearl, 1)] });
      const next = refreshPrices([line(1, top(pearl, 1)), otherLine], [{ ...milkTea, topping_ids: [aloe.id] }, other], menuToppings);
      expect(next).toEqual([line(1), otherLine]);
    });

    it("bỏ topping xong trùng dòng khác thì gộp, tổng số món không đổi", () => {
      const s = [line(1), line(2, top(aloe, 1))];
      const next = refreshPrices(s, [{ ...milkTea, topping_ids: [pearl.id] }], [pearl]);
      expect(next).toEqual([line(3)]);
    });

    it("dòng bỏ topping đứng trước dòng trùng vẫn gộp; hai dòng vừa tách không đổi khoá thì giữ nguyên", () => {
      const other = product("other", [variant("cold")], { topping_ids: [pearl.id] });
      const otherLine = lineFor(other, other.variants[0], { toppings: [top(pearl, 1)] });
      const s = [line(2, top(aloe, 1)), otherLine, line(1)];
      const next = refreshPrices(s, [{ ...milkTea, topping_ids: [pearl.id] }, other], [pearl]);
      expect(next).toEqual([line(3), otherLine]);

      const split = [line(1), line(1), { ...otherLine, name: "Tên cũ" }];
      expect(refreshPrices(split, [milkTea, other], menuToppings)).toEqual([line(1), line(1), otherLine]);
    });

    it("giá và tên topping đổi thì dòng theo giá mới; thứ tự topping theo menu mới", () => {
      const s = [line(1, top(pearl, 2), top(aloe, 1))];
      const dearer = { ...pearl, name: "Trân châu", price: 8000 };
      const next = refreshPrices(s, [milkTea], [aloe, dearer]);
      expect(next[0].toppings).toEqual([top(aloe, 1), { ...top(dearer, 2) }]);
      expect(cartTotal(next)).toBe(25000 + 16000 + 5000);
    });

    it("không có gì đổi thì trả lại đúng mảng cũ", () => {
      const s = [line(2, top(pearl, 2), top(aloe, 1)), line(1)];
      expect(refreshPrices(s, [milkTea], menuToppings)).toBe(s);
    });

    it("dòng mà món đã mất khỏi menu giữ nguyên topping (dòng đó đã báo hết riêng)", () => {
      const s = [line(1, top(pearl, 1))];
      expect(refreshPrices(s, [], [])).toBe(s);
      expect(removedToppingNames(s, [], [])).toEqual([]);
    });
  });

  it("removedToppingNames: mỗi tên một lần, theo thứ tự trong giỏ; không mất gì thì rỗng", () => {
    const s = [line(1, top(pearl, 1), top(aloe, 1)), line(2, top(aloe, 2))];
    expect(removedToppingNames(s, [milkTea], menuToppings)).toEqual([]);
    expect(removedToppingNames(s, [{ ...milkTea, topping_ids: [pearl.id] }], [pearl])).toEqual(["Nha đam"]);
    expect(removedToppingNames(s, [{ ...milkTea, topping_ids: [] }], [])).toEqual(["Trân châu đen", "Nha đam"]);
  });

  describe("dropToppings", () => {
    const other = product("other", [variant("cold"), variant("hot")], { topping_ids: [pearl.id] });
    const otherCold = lineFor(other, other.variants[0], { toppings: [top(pearl, 1)] });
    const otherHot = lineFor(other, other.variants[1], { toppings: [top(pearl, 1)] });

    it("chỉ bỏ topping ở đúng món và loại bị từ chối; topping đó ở món khác giữ nguyên", () => {
      const s = [line(1, top(pearl, 2), top(aloe, 1)), otherCold, otherHot];
      const next = dropToppings(s, {
        topping_ids: [pearl.id],
        items: [{ product_id: "other", temperature: "cold", topping_id: pearl.id }],
      });
      expect(next).toEqual([s[0], { ...otherCold, toppings: [] }, otherHot]);
    });

    it("dòng lỗi không ghi loại thì áp cho mọi loại của món", () => {
      const next = dropToppings([otherCold, otherHot], { items: [{ product_id: "other", temperature: null, topping_id: pearl.id }] });
      expect(next.map((l) => l.toppings)).toEqual([[], []]);
    });

    it("bản API chỉ trả topping_ids: bỏ topping đó ở mọi dòng, dòng trùng thì gộp", () => {
      const s = [line(1), line(2, top(pearl, 1)), otherCold];
      const next = dropToppings(s, { topping_ids: [pearl.id] });
      expect(next).toEqual([line(3), { ...otherCold, toppings: [] }]);
    });

    it("không có gì để bỏ thì trả lại đúng mảng cũ", () => {
      const s = [line(1, top(pearl, 1))];
      expect(dropToppings(s, { topping_ids: [aloe.id] })).toBe(s);
      expect(dropToppings(s, undefined)).toBe(s);
      expect(dropToppings(s, { items: "x", topping_ids: "y" })).toBe(s);
    });
  });

  describe("restoreCart", () => {
    it("giỏ lưu trước khi có topping: dòng giữ nguyên, toppings rỗng", () => {
      const { toppings: _t, ...old } = line(2);
      expect(restoreCart([old])).toEqual([line(2)]);
    });

    it("phần tử topping hỏng bị bỏ, dòng vẫn giữ", () => {
      const saved = {
        ...line(1),
        toppings: [
          top(pearl, 2),
          { id: aloe.id, name: "Nha đam", price: 5000, qty: 11 },
          { id: rice.id, name: "Cơm", price: 0, qty: 0 },
          { id: "t-x", name: "Thiếu giá", qty: 1 },
          { name: "Thiếu mã", price: 1000, qty: 1 },
          { id: "t-y", name: "Lẻ", price: 1000, qty: 1.5 },
          null,
          "x",
        ],
      };
      expect(restoreCart([saved])).toEqual([line(1, top(pearl, 2))]);
      expect(restoreCart([{ ...line(1), toppings: "hỏng" }])).toEqual([line(1)]);
    });
  });
});
