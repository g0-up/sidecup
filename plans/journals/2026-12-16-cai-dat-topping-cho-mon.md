---
title: Cài đặt topping cho món
date: 2026-12-16
summary: "Xong code API, web người bán, web khách, E2E và docs cho topping; test đơn vị, lint, build xanh; test cần Postgres và E2E chưa chạy được trên máy này; chưa commit, chưa triển khai."
---

# Cài đặt topping cho món

## Chuyện gì đã làm

Cài đặt plan `plans/261215-0934-product-toppings` trên nhánh `feat/product-toppings`, từ migration tới docs:

- DB: migration `000017_toppings` thêm bảng `toppings` và bảng nối `product_toppings`, không trigger, không đổi bảng cũ.
- API: feature `toppings` (tạo, sửa, bật/tắt, lưu trữ), `topping_ids` ở món, menu khách trả `toppings` gốc và `topping_ids` theo món, dòng đơn nhận `toppings: [{id, qty}]` và ghi cứng `[{id, name, price, qty}]`, lỗi `409 TOPPING_UNAVAILABLE`, `422` khi quá 10 phần.
- Web người bán: trang Topping, mục chọn topping trong form món, topping trên thẻ và chi tiết đơn.
- Web khách: bảng chọn topping sau khi bấm +, giỏ có topping, tự bỏ topping vừa tắt kèm một dòng báo.
- E2E `apps/web/e2e/toppings.spec.ts` (8 test) và docs `docs/api.md`, `docs/acceptance-p0.md`, `docs/runbook.md`.

## Quyết định

- `OrderItem.UnitPrice` giữ là giá món. Tiền topping chỉ vào `LineTotal = (UnitPrice + Σ giá × số phần) × số lượng`. Nhờ vậy `promo.Engine` không đổi: giảm giá và đơn tối thiểu chỉ tính trên tiền món.
- `checkMoney` ở `orders.Writer` tính mức trả tối thiểu 10.000đ của đơn có ưu đãi trên tiền món (`Σ UnitPrice × Qty − DiscountTotal`), chặt hơn CHECK của DB (tính trên `total`, gồm topping). Một điều kiện này cũng chặn phần giảm cấp đơn lấn sang tiền topping. Điểm này sửa sau review độc lập; test trước đó của chính tôi từng coi "giảm hết tiền món" là hợp lệ, trái với docs.
- Khoá gộp dòng dùng chung ở API (`MergeLines`) và web (`sameKey`): món, loại, ngọt, đá và chữ ký topping `"<id>:<qty>"` sắp theo mã.
- Giỏ sau khi topping bị tắt: dòng đổi khoá gộp với dòng trùng dù đứng trước hay sau; hai dòng giống nhau do khách bấm "Tách 1 món" thì giữ nguyên.
- Hoãn, không làm trong đợt này: gắn topping hàng loạt cho nhiều món, giá topping riêng theo menu, sửa topping của một dòng ngay trong giỏ.

## Ngân sách 120 KB của trang khách

Bản đầu vượt ngân sách (120,6 KB). Tải lười bảng chọn topping bị loại vì làm trễ đúng thao tác chính. Đã giảm bằng cách khác: `shared/ui/label.tsx` dùng thẻ `<label>` thường thay Radix Label (thay đổi ngoài plan, ở component dùng chung), tách `StepButtons` dùng chung, gọn lại `restoreToppings`/`dropToppings`. Hiện `/t/:token` là 122.859 B, còn 21 B dưới ngân sách; thêm tính năng tiếp theo cho trang khách sẽ phải gỡ thêm hoặc người dùng quyết định nới ngân sách.

## Kiểm chứng

- Xanh: `make test` (19 gói Go, web 45 file / 427 test), `make lint` (`go vet` cả tag integration, `golangci-lint`, `eslint`, `tsc -b`), `make build` (cổng dung lượng chạy trong build image web: 120,0 KB và 115,1 KB).
- Chưa chạy: mọi test integration (`toppings_integration_test.go`, `TestToppingConstraints`, migrate lên/xuống), `make migrate-up` trên DB dev, kiểm tay với API thật và realtime, `make e2e`. Review độc lập đã dò tay các con số mong đợi của những test này và không thấy lệch, nhưng đó không thay cho việc chạy.

## Vì sao chưa chạy được test cần DB

Trên máy này (kernel 7.0.0-44, Docker 29.9.2, `kernel.apparmor_restrict_unprivileged_unconfined = 1`) container mới khởi động nhận nhãn AppArmor chồng `docker-default//&unconfined`, và profile chặn tín hiệu giữa các tiến trình trong container. Postgres trong container mới dừng với `FATAL: could not signal for checkpoint: Permission denied`. Chỉ chạy được khi thêm `--security-opt apparmor=unconfined`; cách này cần người dùng đồng ý nên chưa làm.

Hệ quả cần để ý: container Postgres nào trên máy này bị tạo lại hoặc khởi động lại (kể cả bản đang chạy thật, khi triển khai hoặc khi máy khởi động lại) có thể gặp đúng lỗi này. Chưa kiểm trên bản thật vì không được đụng vào.

## Review

Review độc lập không thấy lỗi nặng; đường tiền khớp giữa `pricing.go`, `checkMoney` và web. Năm điểm mức thấp: đã sửa hai (lớp chặn tiền ở `checkMoney`, gộp dòng giỏ), thử một rồi hoàn lại (vùng `role="status"` luôn có sẵn trong sheet làm bốn test cũ không còn phân biệt được vùng báo), không sửa hai (nút + dùng `disabled` theo đúng mẫu có sẵn ở `variant-row.tsx`; thứ tự topping sắp lại bằng Go chỉ lệch với DB khi collation không theo mã ký tự, mà image đang dùng là `postgres:16-alpine`).

## Việc tiếp theo

- Người dùng quyết định cách cho Postgres dev chạy, rồi chạy migrate, test integration, `make e2e`.
- Xem lỗi AppArmor trước khi triển khai; sao lưu DB thật rồi mới lên bản theo `docs/runbook.md`.
- Câu hỏi nghiệp vụ còn mở: hoa hồng đang tính trên `total` nên gồm cả tiền topping.
- Chưa commit, chưa triển khai.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
