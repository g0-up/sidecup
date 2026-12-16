import { describe, expect, it } from "vitest";
import { badgeText } from "@/shared/lib/product-badge";
import { itemOptions, toppingsText } from "./orders";

describe("itemOptions", () => {
  it("dòng đơn cũ giữ nguyên chữ như trước", () => {
    expect(itemOptions({ sweet: "less", ice: "none" })).toBe("Ít ngọt · Không đá");
    expect(itemOptions({ sweet: null, ice: null })).toBe("");
  });

  it("món nóng có dung tích hiện loại món và dung tích trước", () => {
    expect(itemOptions({ sweet: "less", ice: null, temperature: "hot", volume_ml: 360 })).toBe("Nóng · 360ml · Ít ngọt");
    expect(itemOptions({ sweet: null, ice: "less", temperature: "cold" })).toBe("Lạnh · Ít đá");
  });
});

describe("badgeText", () => {
  it("bỏ phần thiếu", () => {
    expect(badgeText("hot", 360)).toBe("Nóng · 360ml");
    expect(badgeText("cold", null)).toBe("Lạnh");
    expect(badgeText(null, 500)).toBe("500ml");
    expect(badgeText(undefined, undefined)).toBe("");
  });
});

describe("toppingsText", () => {
  const toppings = [
    { name: "Trân châu đen", qty: 2 },
    { name: "Nha đam", qty: 1 },
  ];

  it("dòng một món: số lượng 1 không ghi ×1", () => {
    expect(toppingsText(toppings, 1)).toBe("Trân châu đen ×2 + Nha đam");
  });

  it("dòng từ hai món ghi rõ topping tính cho mỗi món", () => {
    expect(toppingsText(toppings, 2)).toBe("mỗi món: Trân châu đen ×2 + Nha đam");
  });

  it("một topping một phần chỉ có tên", () => {
    expect(toppingsText([{ name: "Cơm", qty: 1 }], 1)).toBe("Cơm");
  });

  it("không có topping thì rỗng, kể cả dòng nhiều món", () => {
    expect(toppingsText([], 1)).toBe("");
    expect(toppingsText([], 3)).toBe("");
  });
});
