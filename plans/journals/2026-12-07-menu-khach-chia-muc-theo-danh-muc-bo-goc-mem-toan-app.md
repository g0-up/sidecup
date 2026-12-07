---
title: "Menu khách chia mục theo danh mục, bo góc mềm toàn app"
date: 2026-12-07
summary: "Menu khách thành một trang cuộn chia mục với nút Danh mục dính; các cổng kiểm đều xanh; chưa commit, chưa deploy."
---

# Menu khách chia mục theo danh mục, bo góc mềm toàn app

## Đã làm

- Menu khách giờ là một trang cuộn chia mục: mỗi danh mục một tiêu đề H2, theo thứ tự người bán đặt, "Khác" ở cuối. Hàng dính có nút "Danh mục: {mục đang xem}" mở sheet liệt kê các mục kèm số món, và ô tìm. Chọn một mục thì trang cuộn tới tiêu đề mục đó và đưa focus vào tiêu đề.
- Tìm món chạy trên mọi món và ẩn các mục trong lúc tìm. Bỏ hẳn kiểu tìm trong một danh mục, lưới ô danh mục và chip lọc.
- Thang bo góc toàn app được nâng lên (sheet bo 24 px). Khung bảng có thêm `overflow-hidden`. Ảnh món 96 px, tên món tối đa 2 dòng, đường kẻ giữa các món thụt vào hai bên.
- Kế hoạch: `plans/261207-2105-menu-category-sections/`.

## Kết quả kiểm

- Unit test: 235/235 qua. `make lint` và `make build` đều qua.
- Kích thước trang menu: 114.8 KB gzip trên ngân sách 120 KB.
- E2E chromium: 16/16 qua.
- Review sửa hai điểm:
  - Khi khách bắt đầu tìm lúc đang cuộn sâu, trang kéo đầu kết quả lên ngay dưới hàng dính.
  - Ghim mục được bỏ khi có `pointerdown`, nên kéo thanh cuộn cũng cập nhật tên trên nút.

## Vướng môi trường

- Máy không có `psql`. Hai spec cần nó chạy qua một shim gọi `docker exec` vào container lấy bằng `docker compose -f infra/docker-compose.yml ps -q postgres`. Không đoán tên container: project compose tên `sidecup`, không phải `infra`.
- zsh không tách từ khi lệnh nằm trong biến (`$C up`), nên chạy compose qua một script bash dùng mảng.
- Postgres vẫn cần override AppArmor (`user: "70:70"`, `apparmor=unconfined`).

## Bước tiếp theo

- Chủ dự án quyết định có commit không. Thay đổi loại món (variants) cũng chưa commit, nên tách thành hai commit riêng.
- Deploy tiendouong cần chủ dự án duyệt. Các mục chỉ hiện sau khi quán đã có danh mục và đã gán món vào danh mục.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
