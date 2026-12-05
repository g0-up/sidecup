import { describe, expect, it } from "vitest";
import { badgeText } from "@/shared/lib/product-badge";
import { itemOptions } from "./orders";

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
