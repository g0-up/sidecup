---
title: Kế hoạch chiến dịch ưu đãi mở rộng được
date: 2026-12-11
summary: "Lập plan 12 phase cho 4 loại ưu đãi, viết để bàn giao cho executor yếu hơn, có Failure Protocol"
---

# Kế hoạch chiến dịch ưu đãi mở rộng được

## What happened

Viết plan `plans/261211-0320-sales-campaigns/` từ báo cáo brainstorm thiết kế mở rộng. Lần đầu plan có 8 phase. Kongming review và chỉ ra bốn vấn đề:
- phase 1 phụ thuộc ngược vào gói campaigns;
- engine quá lớn cho một phase;
- phần đơn hàng gộp quá nhiều việc;
- một số bẫy jsonb và READ COMMITTED.

Plan được tách lại thành 12 phase, mỗi phase có lệnh Verify chính xác và Failure Protocol.

## Decision

- Món được giảm là đơn vị rẻ nhất trong mỗi bộ. Với `item_discount` có `max_qty`, giảm các đơn vị đắt nhất.
- Đơn có ưu đãi phải trả tối thiểu 10.000đ. Phần giảm bị cắt cho vừa; cắt về 0 thì coi là không áp. Không báo riêng cho khách khi bị cắt.
- `expected_total` bắt buộc khi đơn có `campaign_id`.
- Báo giá và đặt đơn dùng chung một hàm đánh giá. Đặt đơn khoá dòng chiến dịch, tra lại idempotency và đếm lượt bằng ba câu SQL riêng.
- Báo giá có rate limit riêng: 60 lần mỗi client, 600 lần mỗi IP, mỗi phút.
- Trạng thái trên danh sách của người bán không xét khung giờ.
- Bẫy jsonb:
  - slice nil phải ghi thành `[]`;
  - cần kiểu `campaigns.Schedule` riêng, vì `partners.OpenHours` từ chối giá trị rỗng;
  - không gán `*OpenHours` nil vào interface.
- Gate cho test tích hợp phải dùng `make test-integration`, vì `make test` bỏ qua im lặng khi thiếu `TEST_DATABASE_URL`.

## Next steps

Người dùng chọn: cook với `--advice`, validate, red-team, sửa plan hoặc dừng. Chưa sửa dòng code nào.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
