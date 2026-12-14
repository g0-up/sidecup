import { describe, expect, it } from "vitest";
import type { PaymentPreference } from "@/shared/api/orders";
import type { OrderStatus } from "@/shared/lib/order-status";
import { paymentView, type PaymentView } from "./payment-view";

const ACCEPTED = "2026-12-14T09:00:00Z";

describe("paymentView", () => {
  const cases: [string, OrderStatus, PaymentPreference | null, boolean, string | null, PaymentView][] = [
    ["đã thu tiền mặt", "paid", "cod", true, ACCEPTED, "paid"],
    ["đã thu, khách chưa từng chọn", "paid", null, false, ACCEPTED, "paid"],
    ["quán từ chối đơn chọn chuyển khoản", "rejected", "transfer", true, null, "none"],
    ["huỷ trước khi quán nhận", "cancelled", "transfer", true, null, "none"],
    ["không gặp khách sau khi đã hiện mã", "failed", "transfer", true, ACCEPTED, "refund-note"],
    ["không gặp khách, khách trả khi nhận", "failed", "cod", true, ACCEPTED, "none"],
    ["không gặp khách, chưa chọn", "failed", null, true, ACCEPTED, "none"],
    ["chưa cài ngân hàng", "sent", null, false, null, "cod-only"],
    ["chưa chọn, đơn mới gửi", "sent", null, true, null, "choose"],
    ["chưa chọn, đang mang ra", "delivering", null, true, ACCEPTED, "choose"],
    ["chọn trả khi nhận", "accepted", "cod", true, ACCEPTED, "cod"],
    ["chọn trả khi nhận, quán vừa gỡ ngân hàng", "sent", "cod", false, null, "cod"],
    ["chọn chuyển khoản, chờ quán nhận", "sent", "transfer", true, null, "transfer-wait"],
    ["chọn chuyển khoản, quán đã nhận", "accepted", "transfer", true, ACCEPTED, "transfer"],
    ["chọn chuyển khoản, đang mang ra", "delivering", "transfer", true, ACCEPTED, "transfer"],
  ];
  it.each(cases)("%s", (_name, status, payment_preference, transfer_available, accepted_at, want) => {
    expect(paymentView({ status, payment_preference, transfer_available, accepted_at })).toBe(want);
  });
});
