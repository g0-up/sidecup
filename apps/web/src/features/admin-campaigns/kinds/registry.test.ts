import { describe, expect, it } from "vitest";
import { availableKinds, kindForms } from "./registry";

describe("Danh sách loại ưu đãi phía web", () => {
  it("tự nạp các loại từ thư mục kinds, mỗi loại một lần", () => {
    const kinds = kindForms.map((k) => k.kind);
    // Kiểm "chứa" chứ không "đúng bằng": thêm loại mới chỉ cần thêm file, không phải sửa test này.
    expect(kinds).toEqual(expect.arrayContaining(["bundle_price", "buy_get", "item_discount", "order_discount"]));
    expect(new Set(kinds).size).toBe(kinds.length);
  });

  it("cấu hình mặc định của mỗi loại là JSON thuần và qua được kiểm tra của chính loại đó, trừ ô bắt buộc chọn/nhập", () => {
    for (const k of kindForms) {
      const c = k.defaults();
      expect(JSON.parse(JSON.stringify(c))).toEqual(c);
      // Chỉ được thiếu nhóm món và giá combo: người bán phải tự chọn/nhập, không có mặc định hợp lý.
      const missing = Object.keys(k.validate(c)).filter((key) => !key.endsWith(".group") && key !== "config.price");
      expect(missing).toEqual([]);
      expect(k.summary(c, { products: [], categories: [] })).not.toBe("");
    }
  });

  it("chỉ hiện loại có ở cả server và web, theo thứ tự server", () => {
    expect(availableKinds([{ kind: "order_discount" }, { kind: "nope" }, { kind: "buy_get" }]).map((k) => k.kind)).toEqual([
      "order_discount",
      "buy_get",
    ]);
  });
});
