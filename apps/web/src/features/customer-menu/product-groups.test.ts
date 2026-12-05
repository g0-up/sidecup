import { describe, expect, it } from "vitest";
import type { MenuProduct } from "./api";
import { cardPrice, defaultVariant, groupProducts, isPaired } from "./product-groups";
import { groupByCategory, matches } from "./search";

const product = (id: string, extra: Partial<MenuProduct> = {}): MenuProduct => ({
  id,
  name: id,
  price: 25000,
  image_url: null,
  has_sweet: true,
  has_ice: true,
  available: true,
  temperature: "cold",
  volume_ml: null,
  category_ids: [],
  group_id: null,
  ...extra,
});

const pair = (cold: Partial<MenuProduct> = {}, hot: Partial<MenuProduct> = {}) => [
  product("cacao-hot", { name: "Cacao bạc hà", temperature: "hot", has_ice: false, volume_ml: 360, group_id: "g1", ...hot }),
  product("cacao-cold", { name: "Cacao bạc hà", volume_ml: 500, group_id: "g1", ...cold }),
];

describe("groupProducts", () => {
  it("hai món cùng nhóm thành một thẻ ở vị trí món đứng trước, gộp danh mục", () => {
    const [hot, cold] = pair({ category_ids: ["c2", "c1"] }, { category_ids: ["c1"] });
    const cards = groupProducts([product("a"), hot, product("b"), cold]);
    expect(cards.map((c) => c.key)).toEqual(["a", "g1", "b"]);
    const c = cards[1];
    expect(c.lead).toBe(hot);
    expect(c.variants).toEqual([hot, cold]);
    expect(c.cold).toBe(cold);
    expect(c.hot).toBe(hot);
    expect(c.categoryIds).toEqual(["c1", "c2"]);
  });

  it("món không ghép, hoặc nhóm chỉ còn một món trong menu, là thẻ đơn", () => {
    const [hot] = pair();
    const cards = groupProducts([product("a"), hot]);
    expect(cards.map((c) => c.key)).toEqual(["a", "cacao-hot"]);
    expect(cards[1].variants).toEqual([hot]);
    expect(cards[1].cold).toBeUndefined();
  });

  it("hai món cùng loại trong một nhóm (dữ liệu hỏng) vẫn hiện hai thẻ đơn", () => {
    const cards = groupProducts([product("x", { group_id: "g" }), product("y", { group_id: "g" })]);
    expect(cards.map((c) => c.key)).toEqual(["x", "y"]);
  });
});

describe("defaultVariant và cardPrice", () => {
  it("mặc định Lạnh; Lạnh hết thì Nóng; hết cả thì Lạnh", () => {
    expect(defaultVariant(groupProducts(pair())[0]).id).toBe("cacao-cold");
    expect(defaultVariant(groupProducts(pair({ available: false }))[0]).id).toBe("cacao-hot");
    expect(defaultVariant(groupProducts(pair({ available: false }, { available: false }))[0]).id).toBe("cacao-cold");
    expect(defaultVariant(groupProducts([product("a")])[0]).id).toBe("a");
  });

  it("from chỉ khi các món còn bán khác giá; null khi hết cả", () => {
    expect(cardPrice(groupProducts(pair({ price: 30000 }))[0])).toEqual({ price: 25000, from: true });
    expect(cardPrice(groupProducts(pair())[0])).toEqual({ price: 25000, from: false });
    expect(cardPrice(groupProducts(pair({ price: 30000 }, { available: false }))[0])).toEqual({ price: 30000, from: false });
    expect(cardPrice(groupProducts(pair({ available: false }, { available: false }))[0])).toBeNull();
  });
});

describe("thẻ ghép trong danh mục và tìm kiếm", () => {
  it("thẻ ghép ở hai danh mục hiện một lần ở mỗi mục", () => {
    const [hot, cold] = pair({ category_ids: ["c2"] }, { category_ids: ["c1"] });
    const groups = groupByCategory(groupProducts([hot, cold, product("a", { category_ids: ["c1"] })]), [
      { id: "c1", name: "Bán chạy" },
      { id: "c2", name: "Cacao" },
    ]);
    expect(groups.map((g) => [g.id, g.cards.map((c) => c.key)])).toEqual([
      ["c1", ["g1", "a"]],
      ["c2", ["g1"]],
    ]);
  });

  it("tìm cacao ra một thẻ; tìm theo dung tích của món nào trong cặp cũng ra", () => {
    const cards = groupProducts([...pair(), product("Trà")]);
    expect(cards.filter((c) => matches(c, "cacao")).map((c) => c.key)).toEqual(["g1"]);
    expect(cards.filter((c) => matches(c, "500")).map((c) => c.key)).toEqual(["g1"]);
    expect(cards.filter((c) => matches(c, "nóng")).map((c) => c.key)).toEqual(["g1"]);
  });
});

describe("isPaired", () => {
  it("chỉ đúng khi món ghép có mặt trong menu", () => {
    const [hot, cold] = pair();
    expect(isPaired(hot, [hot, cold])).toBe(true);
    expect(isPaired(hot, [hot])).toBe(false);
    expect(isPaired(product("a"), [product("a"), hot])).toBe(false);
  });
});
