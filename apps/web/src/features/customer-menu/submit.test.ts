import { describe, expect, it } from "vitest";
import type { CartLine } from "./cart";
import { clearIdempotencyKey, ensureIdempotencyKey, orderItems, submitReducer } from "./submit";

describe("orderItems", () => {
  it("luôn gửi loại; ngọt và đá chỉ gửi khi dòng có tuỳ chọn đó", () => {
    const line: CartLine = {
      productId: "cfs",
      temperature: "hot",
      name: "Cà phê sữa",
      volumeMl: 360,
      unitPrice: 22000,
      qty: 2,
      sweet: "less",
      ice: null,
      toppings: [],
    };
    expect(orderItems([line, { ...line, temperature: "cold", sweet: null, ice: "none", qty: 1 }])).toEqual([
      { product_id: "cfs", temperature: "hot", qty: 2, sweet: "less" },
      { product_id: "cfs", temperature: "cold", qty: 1, ice: "none" },
    ]);
  });

  it("dòng đồ ăn gửi loại none, không có ngọt hay đá", () => {
    const food: CartLine = {
      productId: "banhmi",
      temperature: "none",
      name: "Bánh mì",
      volumeMl: null,
      unitPrice: 30000,
      qty: 3,
      sweet: null,
      ice: null,
      toppings: [],
    };
    expect(orderItems([food])).toEqual([{ product_id: "banhmi", temperature: "none", qty: 3 }]);
  });
});

describe("orderItems với topping", () => {
  const line: CartLine = {
    productId: "milktea",
    temperature: "cold",
    name: "Trà sữa",
    volumeMl: 500,
    unitPrice: 25000,
    qty: 2,
    sweet: "medium",
    ice: "normal",
    toppings: [
      { id: "t-pearl", name: "Trân châu đen", price: 7000, qty: 2 },
      { id: "t-aloe", name: "Nha đam", price: 5000, qty: 1 },
    ],
  };

  it("chỉ gửi mã và số lượng topping; tên và giá do server tra", () => {
    expect(orderItems([line])).toEqual([
      {
        product_id: "milktea",
        temperature: "cold",
        qty: 2,
        sweet: "medium",
        ice: "normal",
        toppings: [
          { id: "t-pearl", qty: 2 },
          { id: "t-aloe", qty: 1 },
        ],
      },
    ]);
  });

  it("dòng không topping không có khoá toppings", () => {
    expect(orderItems([{ ...line, toppings: [] }])[0]).not.toHaveProperty("toppings");
  });
});

describe("idempotency key", () => {
  it("giữ nguyên key qua nhiều lần bấm và reload cho tới khi đặt thành công", () => {
    const k1 = ensureIdempotencyKey("T1");
    const k2 = ensureIdempotencyKey("T1");
    expect(k1).toBe(k2);
    expect(sessionStorage.getItem("sc_idem_T1")).toBe(k1);
    expect(ensureIdempotencyKey("T2")).not.toBe(k1);

    clearIdempotencyKey("T1");
    expect(sessionStorage.getItem("sc_idem_T1")).toBeNull();
    expect(ensureIdempotencyKey("T1")).not.toBe(k1);
  });

  it("vẫn trả key ổn định khi sessionStorage ném lỗi", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    } as unknown as Storage;
    const k = ensureIdempotencyKey("T3", broken);
    expect(ensureIdempotencyKey("T3", broken)).toBe(k);
    clearIdempotencyKey("T3", broken);
    expect(ensureIdempotencyKey("T3", broken)).not.toBe(k);
  });
});

describe("submitReducer", () => {
  it("bỏ qua lần start thứ hai khi đang gửi (chống bấm đúp)", () => {
    const s1 = submitReducer({ status: "idle" }, { type: "start" });
    expect(submitReducer(s1, { type: "start" })).toBe(s1);
    const s2 = submitReducer(s1, { type: "fail", message: "x", fields: { phone: "sai" } });
    expect(s2).toEqual({ status: "error", message: "x", fields: { phone: "sai" } });
    expect(submitReducer(s2, { type: "reset" })).toEqual({ status: "idle" });
  });
});
