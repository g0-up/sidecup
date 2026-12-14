---
title: "Khách chọn chuyển khoản ngay hoặc trả khi nhận"
description: "Trang đơn của khách cho chọn cách trả tiền một lần; chọn chuyển khoản thì thấy VietQR và thông tin tài khoản khi quán đã nhận đơn; người bán thấy lựa chọn trên thẻ đơn."
status: in-progress
priority: P1
effort: "2-3d"
branch: feat/customer-payment-choice
tags: [orders, payments, vietqr, api, web, migration]
blockedBy: []
blocks: []
created: 2026-12-14
---

# Khách chọn chuyển khoản ngay hoặc trả khi nhận

## Tổng quan

Sau khi đặt, trang đơn hỏi khách muốn trả tiền bằng **Chuyển khoản ngay** hay **Trả khi nhận nước**. Lựa chọn được lưu trên đơn (`orders.payment_preference`) và báo realtime cho người bán. Nếu khách chọn chuyển khoản, từ lúc quán nhận đơn trang hiện mã VietQR, số tài khoản, chủ tài khoản, số tiền và nội dung là mã đơn, kèm nút chép và nút lưu ảnh mã. Người bán vẫn tự kiểm tra tiền về rồi bấm "Đã nhận tiền". Máy trạng thái `delivering → paid` giữ nguyên.

Đây là phương án B trong buổi brainstorm ngày 2026-12-14. Mockup tương tác: [mockups/payment-choice-b.html](./mockups/payment-choice-b.html). Mockup đã sửa theo quyết định cuối: bỏ công tắc "Ngay khi đặt", có nút "Xác nhận" và khoá lựa chọn sau khi xác nhận.

## Quyết định đã chốt (2026-12-14)

1. **Thời điểm hiện mã QR.** Mã chỉ hiện khi đơn ở `accepted` hoặc `delivering`. Khi đơn còn `sent`, khách đã chọn chuyển khoản thấy dòng báo mã sẽ hiện khi quán nhận đơn. Server cũng chặn: endpoint QR của khách trả 409 khi đơn chưa được nhận.
2. **Chọn một lần.** Khách chọn rồi bấm xác nhận, sau đó không đổi được. Server chỉ ghi khi `payment_preference IS NULL` và đơn còn mở.
3. **Worktree riêng.** Làm trên nhánh `feat/customer-payment-choice` ở `.worktree/sidecup-customer-payment-choice` (theo `worktree.root: ./.worktree` trong `.agentkit/config.yaml`). Nhánh đã đưa lên `master` tại `4f7191f`, tức đã gồm PR #1 (số điện thoại bắt buộc và thanh bước đơn) và PR #2 (tên TienDoUong trong tin nhắn khách).

Mặc định em tự chọn, đổi được khi review:

- Đơn chưa chọn có `payment_preference = NULL`. Thẻ người bán không hiện nhãn và coi như trả khi nhận.
- Chưa cài tài khoản ngân hàng thì khách không thấy lựa chọn, chỉ thấy dòng chữ như hiện nay. Server từ chối `transfer` với 409 `BANK_NOT_CONFIGURED`.
- Lựa chọn không ràng buộc cách thu. Người bán vẫn bấm "Thu tiền mặt" được với đơn khách chọn chuyển khoản.
- Không thêm sự kiện vào `order_events` (bảng này chỉ ghi chuyển trạng thái) và không gửi tin Zalo mới.

## Ngoài phạm vi

- Tự xác nhận tiền về qua webhook ngân hàng (SePay, Casso).
- Hoàn tiền tự động. Khách chỉ thấy một dòng báo người bán sẽ liên hệ.
- Đổi giỏ hàng hay form đặt đơn. Lựa chọn chỉ nằm trên trang đơn.
- Báo cáo hoặc xuất file theo lựa chọn thanh toán.

## Phases

| # | Phase | Status |
|---|-------|--------|
| 1 | [API: lưu lựa chọn và VietQR cho khách](./phase-01-api-payment-preference.md) | Completed (test tích hợp chưa chạy) |
| 2 | [Web khách: chọn cách trả và thông tin chuyển khoản](./phase-02-web-customer-payment.md) | Completed |
| 3 | [Web người bán: nhãn lựa chọn và thứ tự nút thu tiền](./phase-03-web-seller-payment-badge.md) | Completed |
| 4 | [E2E, tài liệu, mockup](./phase-04-e2e-and-docs.md) | In progress: tài liệu và mockup xong; e2e đã viết, chưa chạy |

Các phase chạy tuần tự. Phase 2 và 3 cùng dựa vào hợp đồng API của phase 1. Hai phase không sửa chung file, trừ `apps/web/src/shared/api/orders.ts`: phase 2 sửa file này, phase 3 chỉ đọc. Vì vậy cũng có thể chạy song song phase 2 và 3 sau khi xong phase 1.

## Hợp đồng API (phase 1 sở hữu)

- Cột `orders.payment_preference text NULL CHECK (payment_preference IN ('cod', 'transfer'))`, thêm bằng migration `000014_payment_preference`.
- View đơn của cả khách lẫn người bán có thêm `payment_preference: "cod" | "transfer" | null`.
- View của khách có thêm `transfer_available: boolean`, nghĩa là đã cài tài khoản ngân hàng.
- `POST /api/orders/{id}/payment-preference`:
  - Body `{"preference": "cod" | "transfer"}`, bắt buộc `X-Client-Id` của máy đã đặt đơn.
  - Trả view của khách kèm `server_time`, giống `/cancel`.
  - Lỗi:
    - 404 `ORDER_NOT_FOUND`;
    - 403 như khi huỷ, nếu không phải máy đặt đơn;
    - 409 `PAYMENT_ALREADY_CHOSEN`;
    - 409 `INVALID_TRANSITION` khi đơn đã đóng;
    - 409 `BANK_NOT_CONFIGURED`;
    - 422 `VALIDATION` khi `preference` sai (quy ước lỗi validate của API).
- `GET /api/orders/{id}/vietqr`:
  - Công khai như `GET /api/orders/{id}`, trả cùng `VietQRView` với endpoint của người bán.
  - 409 `VIETQR_NOT_READY` khi đơn không ở `accepted` hoặc `delivering`, hoặc khách chưa chọn `transfer`.
  - 409 `BANK_NOT_CONFIGURED`.
- Ghi lựa chọn phát `order_updated` lên topic người bán và topic của đơn, như một lần chuyển trạng thái.

## Tiêu chí nghiệm thu

- [x] Khách đặt xong, chọn "Chuyển khoản ngay" và xác nhận. Tải lại trang vẫn thấy lựa chọn đã khoá và không còn nút chọn.
- [x] Đơn `sent` đã chọn chuyển khoản chỉ hiện dòng chờ. Khi quán nhận đơn, mã QR hiện ngay qua realtime mà không cần tải lại.
- [ ] Mã QR khách thấy trùng từng ký tự với mã trong hộp thoại người bán của cùng đơn. Các nút chép số tài khoản, số tiền, nội dung và nút lưu ảnh mã đều chạy.
- [ ] Gọi `POST …/payment-preference` lần hai trả 409 `PAYMENT_ALREADY_CHOSEN`. Gọi `GET …/vietqr` khi đơn còn `sent` trả 409 `VIETQR_NOT_READY`.
- [x] Thẻ đơn của người bán hiện "Khách chọn chuyển khoản" ngay khi khách xác nhận. Ở bước mang ra, nút "Chuyển khoản" đứng đầu và là nút chính.
- [ ] Chưa cài tài khoản ngân hàng thì trang khách không có lựa chọn và server từ chối `transfer`.
- [x] Đơn không giao được sau khi khách đã chọn chuyển khoản và đã thấy mã thì trang khách hiện dòng báo hoàn tiền.
- [ ] `make test`, `make lint`, typecheck và e2e mới đều qua. Tài liệu API, runbook và PRD đã cập nhật.

Bằng chứng cho các ô đã tích: `customer-order/page.test.tsx`, `payment-view.test.ts`, `seller-orders/pages/board.test.tsx`, `store.test.ts` (vitest, qua). Các ô còn lại cần chạy `go test -tags integration ./internal/app/...` và `e2e/payment-choice.spec.ts`: cả hai đã viết và biên dịch được, nhưng chưa chạy vì Postgres trong Docker bị AppArmor của máy chặn. "Lưu ảnh mã QR" trên điện thoại thật chưa kiểm.

## Lệch so với plan khi làm

- Lỗi `preference` sai trả 422 `VALIDATION` thay vì 400, theo quy ước chung của API.
- Trang khách không có React Query provider, nên `transfer-details.tsx` dùng hook cục bộ (fetch, AbortController, thử lại) thay vì `useQuery`.
- Ảnh PNG để lưu được vẽ từ chính SVG của mã khi bấm nút, không dựng thêm một `QRCodeCanvas` ẩn (jsdom không có canvas, và đỡ vẽ hai lần).
- Thêm sau review:
  - `updated_at` của đơn luôn tăng (`GREATEST(now(), updated_at + 1µs)`), vì giờ một lần chọn và một lần chuyển trạng thái có thể cùng ghi một đơn;
  - phản hồi chọn cách trả về muộn không đè tin realtime mới hơn;
  - đơn đã chọn hoặc đã đóng báo lý do đó trước `BANK_NOT_CONFIGURED`;
  - mở đơn trên trình duyệt khác máy đặt thì 403 bỏ nhóm chọn và nhắc trả khi nhận.

## Rủi ro

- **Trang đơn vừa đổi trên master.** PR #1 đổi `customer-order/components/status-steps.tsx`: bước đã tới thì tích ngay, bước kế tiếp mang `aria-current="step"`. Khối thanh toán đặt dưới `<OrderItems>` và không đụng `StatusSteps`. Test trang và e2e mới không được làm hỏng các kiểm tra thanh bước trong `happy-path.spec.ts`.
- **Số điện thoại giờ bắt buộc.** Mock `POST /api/t/:token/orders` và API đều trả 422 khi thiếu số. Test và e2e mới đặt đơn qua `placeOrder` trong `e2e/fixtures.ts`, hàm này đã tự điền số; test vitest tự dựng body phải có `phone`.
- **Lưu ảnh trên iOS.** Thuộc tính `download` trên ảnh không chắc lưu thẳng vào Ảnh. Dùng `navigator.share({ files })` khi trình duyệt hỗ trợ, nếu không thì tải file về. Nút chép số tài khoản luôn là đường dự phòng.
- **Số tài khoản công khai.** Ai có UUID đơn đều xem được thông tin chuyển khoản. Đây là thông tin để nhận tiền, cùng mức với mã QR in sẵn ở quầy, nên chấp nhận được. Endpoint chỉ trả `VietQRView`, không thêm gì khác.

<!-- slug: customer-payment-choice -->
