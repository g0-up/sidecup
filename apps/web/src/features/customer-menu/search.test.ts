import { describe, expect, it } from "vitest";
import type { MenuProduct } from "./api";
import { groupProducts, type MenuCard } from "./product-groups";
import { fold, groupByCategory, matches } from "./search";

const product = (id: string, category_ids: string[] = [], extra: Partial<MenuProduct> = {}): MenuProduct => ({
  id,
  name: id,
  price: 10000,
  image_url: null,
  has_sweet: true,
  has_ice: true,
  available: true,
  temperature: "cold",
  volume_ml: null,
  category_ids,
  group_id: null,
  ...extra,
});

const card = (p: MenuProduct): MenuCard => groupProducts([p])[0];
const ids = (cards: MenuCard[]) => cards.map((c) => c.key);

describe("fold và matches", () => {
  it("bỏ dấu, hoa thường và khoảng trắng", () => {
    const cfs = card(product("x", [], { name: "Cà phê sữa đá" }));
    for (const q of ["ca phe", "CA PHE", "caphe", "sua da", "Cà Phê"]) expect(matches(cfs, q)).toBe(true);
    expect(matches(card(product("x", [], { name: "Cacao bạc hà" })), "ca cao")).toBe(true);
    expect(fold("Đường đen")).toBe("duongden");
    expect(matches(cfs, "trà")).toBe(false);
  });

  it("tìm được theo loại món và dung tích; ô trống khớp mọi món", () => {
    const hot = card(product("Cacao", [], { temperature: "hot", volume_ml: 360 }));
    expect(matches(hot, "nóng")).toBe(true);
    expect(matches(hot, "360")).toBe(true);
    expect(matches(card(product("Trà")), "nong")).toBe(false);
    expect(matches(card(product("Trà")), "  ")).toBe(true);
  });
});

describe("groupByCategory", () => {
  const cats = [
    { id: "c1", name: "Bán chạy" },
    { id: "c2", name: "Cà phê" },
    { id: "c3", name: "Trống" },
  ];

  it("món ở nhiều danh mục hiện ở mỗi nhóm; món chưa có danh mục vào Khác; bỏ nhóm rỗng", () => {
    const a = product("a", ["c1", "c2"]);
    const b = product("b", ["c2"]);
    const c = product("c");
    const gone = product("d", ["c-deleted"]);
    const groups = groupByCategory(groupProducts([a, b, c, gone]), cats);
    expect(groups.map((g) => [g.id, g.name, ids(g.cards)])).toEqual([
      ["c1", "Bán chạy", ["a"]],
      ["c2", "Cà phê", ["a", "b"]],
      ["other", "Khác", ["c", "d"]],
    ]);
  });

  it("không có nhóm Khác khi món nào cũng có danh mục", () => {
    expect(groupByCategory(groupProducts([product("a", ["c1"])]), cats).map((g) => g.id)).toEqual(["c1"]);
  });

  it("chưa có danh mục thì một nhóm all không tiêu đề", () => {
    const list = groupProducts([product("a"), product("b")]);
    expect(groupByCategory(list, [])).toEqual([{ id: "all", name: null, cards: list }]);
  });
});
