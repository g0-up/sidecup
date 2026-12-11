---
title: Giao chiến dịch ưu đãi bốn loại
date: 2026-12-11
summary: "Engine ưu đãi theo registry, 4 loại, 12 phase xong, chưa commit; WebKit e2e và sao lưu tiendouong còn mở"
---

# Giao chiến dịch ưu đãi bốn loại

## Chuyện gì đã xảy ra
Chạy xong 12 phase của `plans/261211-0320-sales-campaigns` ở chế độ auto. Chưa commit gì.

- Engine `promo` thuần, không import gói nội bộ. Bốn loại (`buy_get`, `item_discount`, `order_discount`, `bundle_price`) tự đăng ký qua `RegisterRule` trong `init`. Mỗi đơn áp một ưu đãi; finalize kẹp tổng tối thiểu 10.000đ.
- Migration `000013_campaigns`: thêm `subtotal`, `campaign_id`, `campaign_snapshot` và các CHECK ràng nhau (total = subtotal − discount_total, có giảm thì phải có chiến dịch).
- Giới hạn lượt dùng: khoá dòng chiến dịch khi ghi đơn. Đơn bị huỷ, từ chối hay lỗi thì trả lại lượt. Có test hai đơn cùng tranh lượt cuối, và hai request cùng Idempotency-Key.
- `POST /api/t/{token}/quote` dùng chung đường tính với lúc đặt đơn; lệch `expected_total` thì trả 409 `CAMPAIGN_UNAVAILABLE`.
- Trang người bán làm theo mockup B (thẻ hướng dẫn). Giỏ khách có danh sách ưu đãi và nút "Thử lại" khi báo giá lỗi.
- Thử loại thứ năm (`cheapest_free`): chỉ chạm ba file; xoá đi thì git status giống hệt lúc đầu.

## Vấn đề gặp và cách xử lý
- AppArmor trên máy chặn Postgres trong container mới. Người dùng cho phép chạy riêng Postgres ở chế độ unconfined qua compose override trong scratchpad.
- Máy không có `psql`, nên fixture e2e lỗi khi đặt `E2E_DATABASE_URL`. Bỏ biến này thì fixture chuyển sang `docker compose exec`, và Chromium qua 21/21.
- WebKit không chạy được vì máy thiếu thư viện hệ thống; cần sudo `playwright install-deps` hoặc chạy ở CI.
- `apps/web/dist/.vite` báo EACCES, nên đo size bằng build ra thư mục tạm.
- `registry.test.ts` kiểm "đúng bằng bốn loại", trái với spec phase 11; đã sửa về "chứa, không trùng".

## Quyết định
- Phần kiến trúc ưu đãi đặt trong `docs/api.md` (mục "Ưu đãi"), vì `docs/design.md` chỉ là tài liệu UI.
- Hoa hồng quán, hoa hồng sale và số tiền VietQR đều tính trên tổng sau giảm.

## Bước tiếp
- Chạy e2e WebKit (CI hoặc cài deps) trước khi deploy tiendouong.
- Sao lưu DB tiendouong lúc deploy, theo runbook.
- Bundle `/t/:token` ở mức 118,1/120 KB; tính năng tiếp theo của menu khách dễ vượt ngân sách.
- Quyết định giữ hay tắt Postgres đang chạy unconfined.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
