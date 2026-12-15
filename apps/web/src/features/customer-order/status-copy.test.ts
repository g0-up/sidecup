import { describe, expect, it } from "vitest";
import { statusHeadline } from "./status-copy";

const base = { accepted_at: null, eta_minutes: 7 };
// Giờ server lúc vẽ: trước mọi giờ dự kiến trong các ca dưới.
const NOW = Date.parse("2026-10-02T03:00:00Z");

describe("statusHeadline", () => {
  it("mỗi trạng thái có một câu riêng", () => {
    expect(statusHeadline({ ...base, status: "sent" }, NOW)).toBe("Đã gửi đơn, chờ quán xác nhận");
    expect(statusHeadline({ ...base, status: "delivering" }, NOW)).toBe("Nước đang được mang ra bàn");
    expect(statusHeadline({ ...base, status: "paid" }, NOW)).toBe("Cảm ơn bạn! Chúc ngon miệng");
    expect(statusHeadline({ ...base, status: "rejected" }, NOW)).toBe("Món đang tạm hết");
    expect(statusHeadline({ ...base, status: "cancelled" }, NOW)).toBe("Đã huỷ");
    expect(statusHeadline({ ...base, status: "failed" }, NOW)).toBe("Không giao được");
  });

  it("đang pha: vừa nhận thì còn đúng số phút người bán hẹn", () => {
    const accepted = { status: "accepted", accepted_at: "2026-10-02T03:00:00Z", eta_minutes: 15 } as const;
    expect(statusHeadline(accepted, NOW)).toBe("Quán đang pha, còn khoảng 15 phút");
  });

  it("đang pha: số phút còn lại giảm dần theo giờ server, làm tròn lên", () => {
    const accepted = { status: "accepted", accepted_at: "2026-10-02T03:00:00Z", eta_minutes: 15 } as const;
    expect(statusHeadline(accepted, Date.parse("2026-10-02T03:00:01Z"))).toBe("Quán đang pha, còn khoảng 15 phút");
    expect(statusHeadline(accepted, Date.parse("2026-10-02T03:01:00Z"))).toBe("Quán đang pha, còn khoảng 14 phút");
    expect(statusHeadline(accepted, Date.parse("2026-10-02T03:13:30Z"))).toBe("Quán đang pha, còn khoảng 2 phút");
    expect(statusHeadline(accepted, Date.parse("2026-10-02T03:14:59Z"))).toBe("Quán đang pha, còn khoảng 1 phút");
  });

  it("đang pha mà chưa có giờ nhận thì bỏ giờ", () => {
    expect(statusHeadline({ status: "accepted", accepted_at: null, eta_minutes: 7 }, NOW)).toBe("Quán đang pha nước cho bạn");
  });

  it("đang pha mà đã qua giờ hẹn thì không đếm âm", () => {
    const accepted = { status: "accepted", accepted_at: "2026-10-02T03:10:00Z", eta_minutes: 7 } as const;
    expect(statusHeadline(accepted, Date.parse("2026-10-02T03:16:59Z"))).toBe("Quán đang pha, còn khoảng 1 phút");
    expect(statusHeadline(accepted, Date.parse("2026-10-02T03:17:00Z"))).toBe("Quán đang pha, sắp xong");
  });
});
