# Nhật ký triển khai topping lên `tiendouong`

Trạng thái hiện tại: **healthy** sau lần chạy thứ hai (16/12/2026, 13:39). Lần đầu hỏng ở bước build image web và không đổi gì trên production.

## Lần 2 — 16/12/2026, 13:39 (giờ Việt Nam)

Lệnh: `make homelab-up CUSTOMER=tiendouong` từ `master` ở `5d442b4` (đã có bản sửa kích thước), kết thúc với mã 0.

- Trước khi chạy: dữ liệu trùng với bản sao lưu lúc 13:13 (51 đơn, cùng mã băm), không có đơn đang mở, không có đơn trong một giờ trước đó.
- Build image web qua cổng kích thước: `/t/:token` 119,7 KB, `/o/:id` 115,2 KB.
- `api` và `web` được tạo lại lúc 13:39 và không khởi động lại lần nào; `api` báo healthy. `postgres` không bị tạo lại (vẫn chạy từ 02/12).
- `schema_migrations` là `17|f`. Đơn vẫn 51, tổng 5.848.000đ, cùng mã băm trước triển khai; món vẫn 45; `toppings` và `product_toppings` rỗng.
- Qua địa chỉ công khai: `/api/healthz` trả 200, trang web trả 200, `GET /api/seller/toppings` không có phiên trả 401, `GET /api/t/<mã>` có `toppings: []` và cả 40 món đều có `topping_ids`.
- Đơn gần nhất đọc qua `GET /api/orders/<id>` cho đúng tổng tiền và số dòng như trong database, không có trường `toppings`.
- Image web mới có chunk bảng chọn topping.

Chưa làm: mở đơn cũ ở trang người bán, và vòng thử "tạo topping, gắn vào món, đặt đơn có topping, huỷ, lưu trữ topping". Hai việc này cần phiên đăng nhập của người bán và ghi vào dữ liệu thật của quán.

Cách lùi: chạy lại hai image `:before-toppings` với `up -d --no-build` theo `docs/runbook.md`; không chạy file down.

## Lần 1 — 16/12/2026, khoảng 13:15 (giờ Việt Nam)

Lệnh: `make homelab-up CUSTOMER=tiendouong`, kết thúc với mã 2.

- Image API build xong; image web dừng ở `node scripts/check-size.mjs`: `/t/:token` 120,0 KB gzip, vượt ngân sách 120 KB (122.903 B so với 122.880 B). Bản build không có origin của khách là 122.859 B, còn 21 B dưới ngân sách, nên CI và `pnpm size` vẫn qua.
- Không container nào bị tạo lại: `postgres` vẫn chạy từ 02/12, `api` và `web` từ 15/12. `schema_migrations` vẫn là `16|f`. `/api/healthz` và trang web qua Traefik trả 200.
- Tag `sidecup-tiendouong-api:latest` đã trỏ sang image API mới (`4bf6869098b7`), nhưng container `api` vẫn chạy image cũ (`9b74cb17980a`).

## Đã chuẩn bị trước khi chạy

- Sao lưu: `~/backups/sidecup/sidecup-tiendouong-before-toppings-20261216-1313.dump` (82.279 B, 20 bảng có dữ liệu).
- Diễn tập: khôi phục bản sao lưu vào database `restore_check_toppings` trên cùng máy chủ Postgres, chạy `000017_toppings.up.sql` trong một transaction. Kết quả: 51 đơn, 45 món, hai bảng `toppings` và `product_toppings` có mặt và rỗng.
- Số liệu gốc để so sau triển khai: 51 đơn, tổng 5.848.000đ; 45 món; không có đơn đang mở.
- Image để lùi: `sidecup-tiendouong-api:before-toppings` (`9b74cb17980a`) và `sidecup-tiendouong-web:before-toppings` (`29d5cb9b3bd7`), là hai image đang chạy.

## Bản sửa

Bảng chọn topping thành chunk nạp riêng, trang menu chỉ tải khi menu có topping. Với origin của `tiendouong`, route `/t/:token` còn 119,7 KB (122.597 B) và chunk bảng topping là 1.393 B. `make test`, `make lint` qua; bước build image web (có `check-size.mjs`) qua khi build thử với tag tạm.

`make size` không chạy được trên máy này vì thư mục build của `apps/web` thuộc `root` (tạo ngày 02/10); số đo lấy từ bản build ra thư mục tạm và từ bước build image.

## Việc còn lại

- Người bán vào trang Topping nhập 14 topping rồi mở từng món để gắn.
- Vòng thử đặt đơn có topping trên production (xem "Chưa làm" ở lần 2).
- Database `restore_check_toppings` còn nằm trong Postgres production: `DROP DATABASE` báo `could not signal for checkpoint: Permission denied`. Nó là bản sao, không ảnh hưởng database `sidecup`.

## Vấn đề có sẵn của Postgres production

Các tiến trình Postgres trong container `sidecup-tiendouong-postgres-1` không gửi được tín hiệu cho nhau trên máy này (AppArmor). Log ghi `autovacuum worker took too long to start; canceled` mỗi phút, nên autovacuum không chạy; bảng `menu_items`, `notification_outbox` và `orders` chưa từng được autovacuum. Chưa xử lý trong đợt này. Không khởi động lại container Postgres khi chưa có cách sửa, vì container mới có thể gặp cùng lỗi lúc khởi động.
