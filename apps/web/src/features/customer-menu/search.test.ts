import { describe, expect, it } from "vitest";
import type { MenuProduct, MenuVariant } from "./api";
import { activeSectionIndex, fold, groupByCategory, matches, OTHER_GROUP_ID } from "./search";

const v = (temperature: "cold" | "hot" | "none", volume_ml: number | null = null): MenuVariant => ({
  temperature,
  volume_ml,
  price: 10000,
  available: true,
  has_ice: temperature === "cold",
});

const product = (id: string, category_ids: string[] = [], extra: Partial<MenuProduct> = {}): MenuProduct => ({
  id,
  name: id,
  image_url: null,
  has_sweet: true,
  category_ids,
  topping_ids: [],
  variants: [v("cold")],
  ...extra,
});

describe("fold và matches", () => {
  it("bỏ dấu, hoa thường và khoảng trắng", () => {
    const cfs = product("x", [], { name: "Cà phê sữa đá" });
    for (const q of ["ca phe", "CA PHE", "caphe", "sua da", "Cà Phê", ""]) expect(matches(cfs, q)).toBe(true);
    expect(matches(product("x", [], { name: "Cacao bạc hà" }), "ca cao")).toBe(true);
    expect(fold("Đường đen")).toBe("duongden");
    expect(matches(cfs, "trà")).toBe(false);
  });

  it("tìm theo loại và dung tích: 'nong' chỉ ra món có loại nóng", () => {
    const both = product("both", [], { name: "Cacao", variants: [v("cold", 500), v("hot", 360)] });
    const coldOnly = product("cold", [], { name: "Bạc xỉu", variants: [v("cold", 500)] });
    expect(matches(both, "nong")).toBe(true);
    expect(matches(both, "Nóng")).toBe(true);
    expect(matches(coldOnly, "nong")).toBe(false);
    expect(matches(coldOnly, "lanh")).toBe(true);
    expect(matches(both, "360")).toBe(true);
    expect(matches(coldOnly, "360")).toBe(false);
    expect(matches(both, "cacao nong")).toBe(true);
    expect(matches(both, "nóng 360")).toBe(true);
    expect(matches(coldOnly, "lạnh 500ml")).toBe(true);
    expect(matches(both, "lanh 360")).toBe(false);
  });

  it("đồ ăn chỉ khớp theo tên, không khớp lạnh hay nóng", () => {
    const food = product("food", [], { name: "Bánh mì", has_sweet: false, variants: [v("none")] });
    expect(matches(food, "banh mi")).toBe(true);
    for (const q of ["nong", "lanh", "Nóng", "lạnh"]) expect(matches(food, q)).toBe(false);
  });
});

describe("groupByCategory", () => {
  const cats = [
    { id: "a", name: "Bán chạy", sort: 0 },
    { id: "b", name: "Cà phê", sort: 1 },
    { id: "empty", name: "Trống", sort: 2 },
  ];

  it("theo thứ tự danh mục, món nhiều danh mục ở mỗi nhóm, món chưa có danh mục vào Khác, bỏ nhóm rỗng", () => {
    const groups = groupByCategory(
      [product("p1", ["b", "a"]), product("p2", ["b"]), product("p3"), product("p4", ["gone"])],
      cats,
    );
    expect(groups.map((g) => [g.id, g.name, g.products.map((p) => p.id)])).toEqual([
      ["a", "Bán chạy", ["p1"]],
      ["b", "Cà phê", ["p1", "p2"]],
      [OTHER_GROUP_ID, "Khác", ["p3", "p4"]],
    ]);
  });

  it("không có danh mục thì một nhóm Khác", () => {
    expect(groupByCategory([product("p1")], []).map((g) => g.id)).toEqual([OTHER_GROUP_ID]);
    expect(groupByCategory([], cats)).toEqual([]);
  });
});

describe("activeSectionIndex", () => {
  it("mục đang xem là tiêu đề cuối cùng đã lên tới vạch dưới hàng dính", () => {
    // Chưa tiêu đề nào lên tới vạch: mục đầu.
    expect(activeSectionIndex([200, 600, 900], 68)).toBe(0);
    // Tiêu đề thứ hai vừa chạm vạch.
    expect(activeSectionIndex([-300, 68, 400], 68)).toBe(1);
    // Đã cuộn qua tiêu đề cuối.
    expect(activeSectionIndex([-900, -500, -20], 68)).toBe(2);
    expect(activeSectionIndex([], 68)).toBe(0);
  });
});
