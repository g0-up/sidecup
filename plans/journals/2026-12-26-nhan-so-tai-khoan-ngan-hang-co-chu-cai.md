---
title: "Nhận số tài khoản ngân hàng có chữ cái"
date: 2026-12-26
summary: Trang Cài đặt và API nhận số tài khoản 6 tới 19 chữ cái hoặc chữ số (số định danh cửa hàng như MS00T…), lưu chữ hoa; đã triển khai lên stack tiendouong.
---

# Nhận số tài khoản ngân hàng có chữ cái

## Chuyện gì đã xảy ra

Người bán là hộ kinh doanh dùng số định danh cửa hàng do Techcombank cấp, dạng `MS00T` kèm 14 chữ số. Trang Cài đặt không lưu được số này: form web và API đều chỉ nhận 6 tới 19 chữ số, và ô nhập ép bàn phím số trên điện thoại. Phần sinh mã VietQR (`apps/api/internal/features/payments/vietqr/vietqr.go`) vốn đã nhận chữ lẫn số, nên chỉ lớp kiểm tra đầu vào chặn.

## Thay đổi

- `apps/api/internal/features/settings/service.go`: `bank_account` nhận 6 tới 19 chữ cái hoặc chữ số; server bỏ khoảng trắng và đổi sang chữ hoa trước khi lưu.
- `apps/web/src/features/admin-settings/components/settings-form.tsx`: cùng quy tắc, gửi chữ hoa. Ô số tài khoản bỏ `inputMode="numeric"`, thêm tự viết hoa, tắt tự sửa chính tả.
- `docs/api.md`: ghi quy tắc của `bank_bin` và `bank_account` ở dòng `/api/seller/settings`.

Không có migration: cột `bank_account` là `text`, không ràng buộc.

## Kiểm tra

- `go test -tags integration ./...` với Postgres tạm: mọi package qua, gồm test mới `TestSettingsBankAccountAcceptsLettersAndStoresUppercase`.
- `pnpm test`: 480/480 test qua, gồm test mới của form cài đặt. `tsc -b` và `eslint` trên thư mục đã sửa không báo lỗi.
- Sau khi triển khai lên `tiendouong`: `api` healthy, `/api/healthz` trả `{"status":"ok"}`, trang đăng nhập người bán trả 200, `schema_migrations` vẫn `18|f`, bundle web trong container có thông báo lỗi mới.
- Chưa chạy Playwright e2e. Chưa lưu thử số tài khoản trên trang Cài đặt của bản đang chạy (cần đăng nhập người bán).
- Chưa quét mã VietQR của số định danh này bằng app ngân hàng thật.

## Điều cần biết

- Chưa có bằng chứng số định danh `MS00T…` nhận được mã VietQR tự sinh (BIN `970407`, dịch vụ `QRIBFTTA`, có số tiền và nội dung). Cần quét bằng app Techcombank và một app ngân hàng khác, xem đúng tên hộ kinh doanh. Nếu không ra người nhận thì dùng số tài khoản gốc toàn chữ số.
- Trang khách có nút chép số tài khoản. Chưa rõ ngân hàng khác có tra được số định danh khi khách gõ tay hay không.
- `make db-up` trên máy phát triển này vẫn treo ở "unhealthy": bước gosu của image postgres treo, như đã ghi ở mục homelab của `docs/runbook.md`. Để chạy integration test, đã dùng một container tạm chạy thẳng bằng user postgres và tắt hồ sơ AppArmor, dữ liệu trên tmpfs, rồi xoá sau khi test:

  ```sh
  docker run -d --name sidecup-test-pg-tmp --user 70:70 --security-opt apparmor=unconfined \
    -e POSTGRES_DB=sidecup_test -e POSTGRES_USER=sidecup -e POSTGRES_PASSWORD=sidecup \
    -p 127.0.0.1:5432:5432 --tmpfs /var/lib/postgresql/data:uid=70,gid=70,mode=0700 postgres:16-alpine
  TEST_DATABASE_URL='postgres://sidecup:sidecup@localhost:5432/sidecup_test?sslmode=disable' \
    go test -count=1 -tags integration ./...
  docker rm -f sidecup-test-pg-tmp
  ```

  Chỉ dùng `--user 70:70` mà giữ AppArmor mặc định thì `initdb` chạy được nhưng `pg_ctl` không gửi được tín hiệu dừng ("Permission denied") và container thoát.

## Triển khai và lùi bản

Đã chạy `make homelab-up CUSTOMER=tiendouong` từ nhánh `feat/bank-account-store-alias`. Image đang chạy trước đó được gắn nhãn `sidecup-tiendouong-api:before-bank-account-store-alias` và `sidecup-tiendouong-web:before-bank-account-store-alias`. Lùi: chạy lại hai image này với `up -d --no-build`; không cần khôi phục DB. Nếu đã lưu số tài khoản có chữ cái thì bản cũ vẫn đọc và sinh mã được, chỉ không cho lưu lại form cài đặt cho tới khi đổi về số toàn chữ số.

## Bước tiếp theo

Nhánh `feat/bank-account-store-alias` mới nằm trên máy, chưa đẩy lên GitHub và chưa gộp vào `master`. Người bán vào Cài đặt, chọn Techcombank, nhập số định danh, rồi quét thử một đơn thật.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
