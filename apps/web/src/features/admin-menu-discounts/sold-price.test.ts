import { describe, expect, it } from "vitest";
import { soldPrice } from "./sold-price";

// Cùng bảng ví dụ với TestSoldPrice của API (menudiscounts/model_test.go): sửa một bên thì sửa cả hai.
const CASES: [list: number, percent: number, want: number, note: string][] = [
  [25000, 5, 24000, "23.750 làm tròn lên 24.000"],
  [5000, 5, 5000, "4.750 làm tròn lên 5.000: bằng giá gốc, không giảm"],
  [29000, 10, 26500, "26.100 làm tròn lên 26.500"],
  [1000, 99, 500, "10 làm tròn lên 500"],
  [25300, 10, 23000, "giá gốc không chia hết cho 500: 22.770 làm tròn lên 23.000"],
  [30000, 1, 30000, "29.700 làm tròn lên 30.000"],
  [30000, 99, 500, "300 làm tròn lên 500"],
  [20000, 50, 10000, "vừa đúng bội số 500 thì giữ nguyên"],
  [400, 10, 400, "làm tròn lên 500 vượt giá gốc thì giữ giá gốc"],
  [0, 10, 0, "giá 0"],
  [25000, 0, 25000, "không giảm"],
];

describe("soldPrice", () => {
  it.each(CASES)("%i −%i%% = %i (%s)", (list, percent, want) => {
    expect(soldPrice(list, percent)).toBe(want);
  });
});
