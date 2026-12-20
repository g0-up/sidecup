---
title: Triển khai giảm giá toàn menu
date: 2026-12-20
summary: Làm xong 6 phase giảm giá toàn menu; sửa tin Zalo trừ hai lần và race khi sửa/bật đợt cùng lúc
---

# Triển khai giảm giá toàn menu

## Chuyện gì đã xảy ra
- Làm đủ 6 phase của plans/261220-1523-menu-discount: migration 000018, gói `menudiscounts`, giá bán trên menu/báo giá/đơn, báo cáo chủ quán, web người bán, web khách, e2e và docs.
- Hợp đồng `expected_total` đổi có chủ ý: API giờ so cả khi đơn không có ưu đãi (409 `CAMPAIGN_UNAVAILABLE`/`total_changed`). Test cũ cuối `TestOrderWithBuyGetCampaign` sửa theo.
- Review tìm ra hai lỗi thật:
  - Tin Zalo in dòng món theo giá bán rồi trừ thêm dòng giảm toàn menu, nên các số không cộng ra Tổng. Đã đổi thành dòng ghi chú "Giá món đã giảm {tên} −p% (bớt X)", không trừ.
  - Sửa khung giờ và bật cùng một đợt chạy song song có thể để lại hai đợt đang bật trùng giờ cho một quán, vì đợt được đọc mà không khoá. Đã thêm `GetForUpdate` (FOR UPDATE, lọc `deleted_at`) dùng trong Update và change; `repository.Update` cũng lọc `deleted_at`. Test `TestMenuDiscountsConcurrentEditAndEnable` hỏng khi bỏ khoá và qua khi có khoá.

## Môi trường
- Docker trên máy cần `apparmor=unconfined`; e2e chạy qua file override compose trong scratchpad.
- Webkit không chạy được vì máy thiếu thư viện hệ thống. Máy không có `psql`, nên e2e dùng psql trong container.
- `make size` lỗi EACCES vì `dist/.vite` thuộc root; đã đo bundle qua thư mục tạm, `/t/:token` 119.5/120 KB.

## Bước tiếp theo
- Bundle trang khách sát ngân sách; tính năng sau phải tách chunk hoặc tăng ngân sách có chủ ý.
- Chưa commit.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
