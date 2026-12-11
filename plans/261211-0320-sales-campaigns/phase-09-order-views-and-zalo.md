---
phase: 9
title: "Hiển thị phần giảm trong đơn và tin Zalo"
status: completed
priority: P1
effort: "0.5d"
dependencies: [7]
---

# Phase 9: Hiển thị phần giảm trong đơn và tin Zalo

## Tổng quan

Khách và người bán cần thấy tạm tính, phần giảm, tên ưu đãi và tổng phải trả ở mọi chỗ đơn xuất hiện: API đơn, sự kiện realtime và tin Zalo. Mọi view đơn đi qua `toView` (`orders/dto.go`), nên chỉ cần sửa một chỗ. `Payload` của Zalo là hợp đồng với dịch vụ notifier ngoài repo: chỉ thêm trường có `omitempty`, không đổi tên.

## Tasks

### Task 9.1: Thêm trường vào `OrderView`

- **Target files:**
  - `apps/api/internal/features/orders/dto.go`
  - `apps/api/internal/features/orders/dto_test.go`
- **Steps:**
  1. `OrderView`, ngay sau `Total`:
     ```go
     Subtotal      int64   `json:"subtotal"`
     DiscountTotal int64   `json:"discount_total"`
     CampaignName  *string `json:"campaign_name"`
     ```
  2. Trong `toView`:
     - gán `Subtotal: o.Subtotal`, `DiscountTotal: o.DiscountTotal`;
     - nếu `o.CampaignSnapshot != nil`, gán `CampaignName = &o.CampaignSnapshot.Name`.
  3. Mức giảm từng dòng đã đi theo `items[i].discount` (thẻ `omitempty` từ phase 1). Không thêm gì nữa.
  4. Kiểm mọi câu đọc đơn: grep `Select(` và `SELECT` trong `orders/repository.go`. Nếu có câu liệt kê cột tường minh, thêm `subtotal, campaign_snapshot` vào. Nếu đều là `SELECT *` hoặc gorm `Find`, không cần làm gì.
  5. Unit test `TestToViewCarriesDiscount` trong `dto_test.go`:
     - đơn có `Subtotal` 45000, `DiscountTotal` 15000 và snapshot tên `Mua 2 tặng 1`: view có đủ ba giá trị;
     - đơn không có snapshot: `CampaignName == nil`.
- **Verify:** `cd apps/api && ak host gate -- go test -race -count=1 -run TestToView ./internal/features/orders/` thoát 0.

### Task 9.2: Tin Zalo

- **Target files:**
  - `apps/api/internal/features/notifications/enqueuer.go` (`Payload`)
  - `apps/api/internal/features/notifications/message.go`
  - `apps/api/internal/features/notifications/message_test.go`
  - `apps/api/internal/features/orders/service.go` (chỗ dựng `notifications.Payload`, dòng 385–388)
- **Steps:**
  1. `Payload`, sau `Total`:
     ```go
     // DiscountTotal và CampaignName chỉ có khi đơn dùng ưu đãi; payload cũ không có.
     DiscountTotal int64  `json:"discount_total,omitempty"`
     CampaignName  string `json:"campaign_name,omitempty"`
     ```
  2. Trong `service.go`, gán hai trường từ `o.DiscountTotal` và tên trong snapshot (rỗng nếu không có).
  3. Trong `message.go`, ngay trước dòng `fmt.Fprintf(&b, "Tổng: %s", …)`:
     ```go
     if p.DiscountTotal > 0 {
         fmt.Fprintf(&b, "Ưu đãi %s: −%s\n", p.CampaignName, reports.FormatVND(p.DiscountTotal))
     }
     ```
     Dấu trừ là ký tự `−` (U+2212), giống phần web.
  4. Test `TestRenderShowsCampaignDiscount` trong `message_test.go`:
     - payload có `DiscountTotal: 15000`, `CampaignName: "Mua 2 tặng 1"`, `Total: 30000`;
     - kết quả chứa `Ưu đãi Mua 2 tặng 1: −15.000đ\nTổng: 30.000đ`;
     - payload không có giảm thì không chứa `Ưu đãi`.
- **Verify:** `cd apps/api && ak host gate -- go test -race -count=1 ./internal/features/notifications/ ./internal/features/orders/` thoát 0.

### Task 9.3: Test tích hợp hiển thị

- **Target files:** `apps/api/internal/app/campaigns_integration_test.go`
- **Steps:** viết `TestOrderViewsShowCampaign`:
  1. Đặt đơn ưu đãi như bước 1.1 của phase 7.
  2. `GET /api/orders/{id}` (khách): `subtotal` 45000, `discount_total` 15000, `campaign_name` đúng, `items[0].discount` 15000.
  3. `GET /api/seller/orders/{id}`: ba trường như trên.
  4. Sự kiện `order.created` trên WebSocket người bán mang `discount_total` 15000. Dùng helper `next` có sẵn.
  5. Đơn không ưu đãi: `discount_total` 0, `campaign_name` null, `subtotal` bằng `total`.
  6. Đọc `notification_outbox` của đơn ưu đãi (nếu fixture có liên kết Zalo; xem `orders_integration_test.go` cho cách bật). `payload->>'discount_total' = '15000'`. Nếu fixture không tạo outbox, bỏ bước này: unit test ở Task 9.2 đã phủ.
- **Verify:** chạy lệnh tích hợp chung với `<REGEX>`=`TestOrderViewsShowCampaign`, `<PKG>`=`./internal/app/`. Thoát 0 và in `ok`.

## Đánh giá rủi ro

| Rủi ro | Ảnh hưởng | Chặn bằng |
|---|---|---|
| Notifier ngoài repo không hiểu trường mới | Không ảnh hưởng: trường thêm có `omitempty`, notifier render từ text dựng ở `message.go` | Hợp đồng chỉ thêm |
| Câu SELECT liệt kê cột bỏ sót `subtotal` | View trả 0 | Bước 9.1.4 và test tích hợp bước 2 |

## Failure Protocol
If any Verify step does not meet its stated pass condition, STOP this phase.
Do not improvise a fix, retry blindly, or reason around the failure.
Spawn the `kongming` subagent for next-step counsel and pass:
- the phase and task id,
- what you attempted (the steps you ran),
- the exact command and its full output,
- the pass condition it failed to meet.
Apply kongming's guidance, then re-run the Verify step.
If `kongming` cannot be spawned in this environment, STOP and report the same
failure evidence to the user. Never continue by self-reasoning.
