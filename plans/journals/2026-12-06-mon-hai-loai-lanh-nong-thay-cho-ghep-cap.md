---
title: Món hai loại lạnh/nóng thay cho ghép cặp
date: 2026-12-06
summary: "Một món tối đa hai loại; Bảng giá cho người bán, lưới danh mục và nút +/− cho khách; chờ duyệt deploy tiendouong"
---

# Món hai loại lạnh/nóng thay cho ghép cặp

## Chuyện gì đã xảy ra

- Bỏ ghép cặp món (`group_id`). Mỗi món có tối đa hai loại (lạnh, nóng) trong bảng `product_variants`, mỗi loại có giá, dung tích, còn/hết và tuỳ chọn đá riêng.
  - Migration `000010_product_variants` gộp mỗi cặp vào món lạnh.
  - Giá riêng của menu tách theo loại: `menu_items.cold_price` và `hot_price`.
- API: route `PUT`/`DELETE` `/variants/:temperature` và `PATCH .../availability`. Mỗi dòng đơn có `temperature`. Lỗi 409 `PRODUCT_UNAVAILABLE` trả thêm `details.items` theo từng loại.
- Web người bán: Bảng giá với ô ❄️/🔥 và sheet sửa loại. Giá menu nhập theo từng loại.
- Web khách: lưới danh mục, chip lọc, tìm trong danh mục kèm gợi ý "Tìm trong tất cả", nút +/− trên từng dòng loại, đổi ngọt/đá ngay trong giỏ, "Tách 1 ly".
- Đã chạy và đạt:
  - `make test`: 233 test web và test Go.
  - Test Go chạy trên DB thật.
  - `make lint`, `make build`.
  - Kích thước trang menu: 114.4/120 KB.
  - E2E trên chromium: 16/16.

## Review đã sửa

- Giới hạn 20 ly giờ tính trên tổng các dòng giống hệt nhau. Trước đây "Tách 1 ly" hoặc việc người bán tắt đá có thể cho tổng vượt 20, và server trả 422 mà không chỉ ra dòng nào.
- Tìm "lạnh 500" đã khớp với "Lạnh · 500ml": `fold` bỏ thêm dấu "·".
- Migration down lấy giá riêng của đúng loại món còn giữ lại.
- Khi thêm lại một loại, giá riêng cũ của loại đó ở các menu bị xoá, để không sống lại giá do một tab menu cũ lưu.
- Hoàn tác khi gạt Đang bán/Hết bị lỗi giờ chỉ trả lại đúng ô vừa gạt.
- Accessibility:
  - Nút ô Bảng giá đọc được giá và ml.
  - Bớt ly cuối thì focus chuyển sang nút + cùng dòng.
  - Bỏ `aria-live` ở số ly để không đọc hai lần.
  - "Tìm trong tất cả" đưa focus về tiêu đề.
- "+ Tạo" bị lỗi 422 vì menu hoặc danh mục cũ thì tải lại danh sách đó.

## Vướng môi trường

- Postgres trên máy này cần file override cho AppArmor.
- Máy không có `psql`, phải dùng shim chạy qua `docker exec`.
- WebKit (Playwright) thiếu thư viện hệ thống: libicu74, libxml2, libevent.
- Thư mục build `.vite` của web thuộc root, nên kiểm kích thước phải build ra thư mục tạm.

## Bước tiếp theo

- Chờ chủ dự án duyệt việc làm trên tiendouong: kiểm kê, sao lưu, gắn nhãn image `:before-variants`, chạy thử migration trên bản sao DB, deploy, rồi kiểm tra 5.1–5.4. Các bước có trong `docs/runbook.md`.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
