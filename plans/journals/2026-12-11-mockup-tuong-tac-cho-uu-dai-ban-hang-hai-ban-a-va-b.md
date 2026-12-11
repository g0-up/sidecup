---
title: "Mockup tương tác cho ưu đãi bán hàng: hai bản A và B"
date: 2026-12-11
summary: "Hai bản mockup HTML tương tác (seller cấu hình + khách đặt đơn) cho plan sales-campaigns, kèm các lỗi phát hiện khi kiểm tra bằng trình duyệt"
---

# Mockup tương tác cho ưu đãi bán hàng: hai bản A và B

## Đã làm
- Tạo `plans/261211-0320-sales-campaigns/mockups/`: `index.html` (trang chọn), `campaigns-a-list-dialog.html` (bảng + dialog, danh sách radio trong giỏ), `campaigns-b-guided-cards.html` (thẻ có lọc, form theo bước + tóm tắt, thẻ ưu đãi gợi ý "Tiết kiệm nhất").
- `shared.js` chứa dữ liệu mẫu, store, engine báo giá giả lập theo plan (4 kiểu, một ưu đãi mỗi đơn, sàn 10.000đ, 409 CAMPAIGN_UNAVAILABLE) và giao diện khách dùng chung; `shared.css` chứa token UpNext.
- Đã kiểm tra: engine bằng Node vm; render-check 0 lỗi; kịch bản CDP cho khách và người bán ở cả hai bản đều qua.

## Lỗi tìm ra khi kiểm tra
- Bản A: danh sách không làm mới sau khi lưu, vì `Store.save` phát sự kiện trong lúc dialog vẫn được đánh dấu là đang mở. Sửa bằng cách đóng dialog trước rồi mới lưu.
- Thanh lưu và phần tóm tắt dạng sticky không dính, vì `.seller-app` đặt `overflow:hidden`. Đổi sang `overflow: clip`.
- Giỏ hàng nằm trong vùng cuộn của menu nên bị lệch vị trí, và animation chạy lại mỗi lần render lại. Đã tách giỏ ra lớp `.sheet-layer` riêng, cho `inert` vào menu khi giỏ đang mở, và chỉ chạy animation lúc mở giỏ.
- Có một kỳ vọng test bị sai, còn code đúng: matcha thuộc cả hai danh mục Trà sữa và Nước, nên c2 tặng món B đắt nhất và giảm 15.000đ.

## Bước tiếp
- Người dùng chọn bản A hoặc B (hoặc ghép các phần của hai bản), rồi cập nhật phase UI trong plan trước khi chạy /ak-cook.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
