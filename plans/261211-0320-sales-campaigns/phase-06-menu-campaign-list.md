---
phase: 6
title: "Danh sách ưu đãi trên menu"
status: completed
priority: P1
effort: "0.5d"
dependencies: [5]
---

# Phase 6: Danh sách ưu đãi trên menu

## Tổng quan

Phase này đưa danh sách ưu đãi đang áp cho quán vào `GET /api/t/{token}` và vào sự kiện `menu.updated`, để khách thấy ưu đãi và trang tự cập nhật khi người bán đổi. Danh sách chỉ lọc theo bật/tắt, khoảng ngày và khung giờ; nó không đếm lượt, để broadcaster giữ rẻ. Phase này cũng export một hàm trong `menu` trả danh mục của các món, để phase 7 và 8 dựng giỏ.

## Ràng buộc

- `menu` được import `campaigns`; `campaigns` không import `menu`.
- Mảng rỗng phải ra JSON `[]`, không ra `null`.
- Lệnh tích hợp chung như ở phase 1.

## Tasks

### Task 6.1: `campaigns.ActiveForPartner`

- **Goal:** trả các ưu đãi khách có thể chọn ngay lúc này ở một quán.
- **Target files:**
  - `apps/api/internal/features/campaigns/service.go`, hoặc mới `apps/api/internal/features/campaigns/active.go`
  - `apps/api/internal/features/campaigns/dto.go`
- **Steps:**
  1. Thêm DTO:
     ```go
     type Summary struct {
         ID          uuid.UUID `json:"id"`
         Name        string    `json:"name"`
         Description string    `json:"description"`
     }
     ```
  2. Thêm `func ActiveForPartner(ctx context.Context, tx *gorm.DB, partnerID uuid.UUID, now time.Time, loc *time.Location) ([]Summary, error)`:
     1. Gọi `ForPartner`.
     2. Giữ chiến dịch thoả `(StartsAt == nil || !now.Before(*StartsAt)) && (EndsAt == nil || now.Before(*EndsAt)) && (c.Schedule.Promo() == nil || c.Schedule.Promo().Contains(now, loc))`.
     3. Trả `make([]Summary, 0, n)`.
- **Verify:** `cd apps/api && ak host gate -- go build ./...` thoát 0. Hàm được kiểm ở Task 6.3.

### Task 6.2: Thêm `campaigns` vào View, UpdatePayload và broadcaster

- **Goal:** GET menu và `menu.updated` cùng mang `campaigns`.
- **Target files:**
  - `apps/api/internal/features/menu/service.go` (`View`, `UpdatePayload`, `Get`)
  - `apps/api/internal/features/menu/broadcaster.go` (vòng dựng payload, khoảng dòng 93–110)
  - `apps/api/internal/features/menu/repository.go`
- **Steps:**
  1. `View`, sau `Categories`: thêm `Campaigns []campaigns.Summary \`json:"campaigns"\``. `UpdatePayload` thêm trường tương tự.
  2. Trong `Service.Get`, ở chỗ đang tính `Ordering`, gọi `campaigns.ActiveForPartner(ctx, tx, table.Partner.ID, now, loc)` với cùng `now` và `loc` đã dùng cho `OrderingGate`.
  3. Trong `broadcaster.go`, trước dòng `payload := UpdatePayload{…}` (dòng 106), gọi `ActiveForPartner` cho `p.ID` và gán vào payload.
  4. Trong `repository.go`, export:
     ```go
     // CategoryIDsOf trả danh mục của từng món; món không có danh mục không có khoá.
     func CategoryIDsOf(ctx context.Context, tx *gorm.DB, productIDs []uuid.UUID) (map[uuid.UUID][]uuid.UUID, error)
     ```
     Hàm này dựng trên `categoryLinks`. Không đổi `categoryLinks`.
- **Verify:** `cd apps/api && ak host gate -- go build ./... && ak host gate -- go test -race -count=1 ./internal/features/menu/...` thoát 0.

### Task 6.3: Test tích hợp

- **Goal:** chứng minh danh sách đúng và cập nhật trực tiếp.
- **Target files:** `apps/api/internal/app/campaigns_integration_test.go`
- **Steps:** viết `TestMenuListsActiveCampaigns`, theo mẫu `TestCategoriesCRUD` (`categories_integration_test.go:44`) cho WebSocket `menuWS` và `next(t, menuWS, realtime.TypeMenuUpdated)`:
  1. Seed quán, bàn và món. Mở `menuWS` của bàn.
  2. Seller POST chiến dịch `active: true` cho quán. `next(...)` nhận `menu.updated`; `campaigns` có đúng một phần tử đúng tên.
  3. `GET /api/t/{token}` có `campaigns` đúng một phần tử.
  4. Seller POST chiến dịch thứ hai cho quán, có `schedule` `[{"days":[1,2,3,4,5,6,7],"from":"14:00","to":"16:00"}]`.
     - `h.Clock.Set` về 10:00 hôm nay theo `h.Loc`: GET menu không có chiến dịch thứ hai.
     - `h.Clock.Set` về 15:00: GET menu có chiến dịch thứ hai.
     - Nếu giờ mở cửa của quán seed làm GET menu đóng ở các giờ này, chỉnh giờ mở cửa của quán trong phần seed của test, không sửa code.
  5. Seller `PUT /campaigns/:id/active {"active": false}`. `next(...)` nhận `menu.updated` và chiến dịch đó biến mất khỏi `campaigns`.
  6. Một quán khác không gán chiến dịch có `campaigns` là `[]`. Kiểm bằng chuỗi body chứa `"campaigns":[]`.
- **Verify:** chạy lệnh tích hợp chung với `<REGEX>`=`TestMenuListsActiveCampaigns`, `<PKG>`=`./internal/app/`. Thoát 0 và in `ok`.

## Đánh giá rủi ro

| Rủi ro | Ảnh hưởng | Chặn bằng |
|---|---|---|
| Vào hoặc ra khung giờ không phát `menu.updated` | Trang mở lâu vẫn hiện ưu đãi đã hết giờ | Báo giá trả lý do `inactive` và web làm mờ (phase 10); đặt đơn trả 409. Không thêm bộ hẹn giờ. |
| Broadcaster chậm do thêm truy vấn | Mỗi quán thêm một câu SELECT có index | Index `campaign_partners_partner_id_idx`; chấp nhận |
| Import cycle | Build hỏng | `campaigns` không import `menu`; `go build` là gate |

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
