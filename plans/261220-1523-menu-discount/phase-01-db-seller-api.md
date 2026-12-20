---
phase: 1
title: "Migration và API người bán"
status: completed
priority: P1
effort: "1d"
dependencies: []
---

# Phase 1: Migration và API người bán

## Mục tiêu

Tạo bảng đợt giảm và các cột mới của `orders`, cùng package `menudiscounts` có CRUD cho người bán, phần chặn đợt trùng và phát `menu.updated`. Sau phase này khách chưa thấy gì khác.

## File

- Tạo `apps/api/migrations/000018_menu_discounts.up.sql` và `000018_menu_discounts.down.sql`
- Tạo `apps/api/internal/features/menudiscounts/`:
  - `model.go`: model, `Status` và `SoldPrice`
  - `active.go`: `ActiveForPartner` và `NextChange`
  - `dto.go`, `repository.go`, `service.go`, `handler.go`
  - test `model_test.go` và `service_integration_test.go`
- Sửa `apps/api/internal/app/router.go`, gần dòng 91 và khối `seller`
- Sửa `apps/api/internal/platform/db/db_integration_test.go` để thêm round-trip và CHECK của migration mới

## Các bước

### Migration

- [x] `000018_menu_discounts.up.sql`, theo đúng câu SQL trong brainstorm:
  - `menu_discounts` gồm: `name` 1–40 ký tự, `percent smallint` 1–99, `starts_at < ends_at`, `active`, `deleted_at`, `created_at`, `updated_at`.
  - `menu_discount_partners` có khoá chính (menu_discount_id, partner_id), cả hai FK `ON DELETE CASCADE`, và index trên `partner_id`.
  - `orders` thêm:
    - `menu_discount_total bigint NOT NULL DEFAULT 0 CHECK (>= 0)`;
    - `menu_discount_snapshot jsonb`;
    - `orders_menu_discount_check`: `(menu_discount_snapshot IS NULL) = (menu_discount_total = 0)`.
- [x] Viết file down theo thứ tự ngược lại.
- [x] Không dùng trigger hay function. Đơn cũ nhận mặc định 0/NULL nên thoả CHECK.

### Package `menudiscounts`

- [x] `SoldPrice(list int64, percent int) int64` trả `min(list, ceil(list × (100 − p) / 100 / 500) × 500)`. Tính hoàn toàn bằng số nguyên: `((list*(100-p) + 50000 - 1) / 50000) * 500`. Test theo bảng:
  - 25.000 −5% → 24.000;
  - 5.000 −5% → 5.000 (không giảm);
  - 29.000 −10% → 26.500;
  - 1.000 −99% → 500;
  - giá không chia hết cho 500;
  - p = 1 và p = 99.
- [x] `Active{ID, Name, Percent, EndsAt}` có hàm `Price(list) (sold, listOrZero)`.
- [x] `ActiveForPartner(ctx, tx, partnerID, now)` trả `*Active` hoặc nil. Điều kiện: `active AND deleted_at IS NULL AND starts_at <= now < ends_at`, join với `menu_discount_partners`. Nhờ phần chặn trùng nên có tối đa một đợt.
- [x] `NextChange(ctx, tx, partnerID, now)` trả `*time.Time`: mốc sớm nhất trong `ends_at` của đợt đang chạy và `starts_at > now` của các đợt sắp tới đang bật.
- [x] Status được tính theo giờ hiện tại:
  - `off` khi `!active`;
  - `expired` khi `now >= ends_at`;
  - `scheduled` khi `now < starts_at`;
  - còn lại là `running`.
- [x] Viết DTO và validate:
  - Body: `{name, percent, starts_at, ends_at, active, partner_ids}`. Tên được trim.
  - Lỗi 422 theo trường: `fields.name`, `fields.percent`, `fields.ends_at` (khi không sau `starts_at`), `fields.partner_ids` (khi rỗng hoặc chứa quán không tồn tại; kiểm quán theo cùng cách `campaigns` đang làm).
  - View: body cộng thêm `id`, `status`, `created_at`, `updated_at`.
- [x] Service tạo, sửa và bật lại đều chạy trong một transaction:
  1. `SELECT … FROM partners WHERE id IN ? ORDER BY id FOR UPDATE`;
  2. tìm đợt khác thoả `active AND deleted_at IS NULL AND id <> $self AND starts_at < $end AND $start < ends_at` và có chung quán;
  3. nếu có, trả 422 `fields.partner_ids` với câu "Quán X đã có đợt 'Y' (dd/MM HH:mm–dd/MM HH:mm) trùng thời gian", giờ hiển thị theo `clock.Location()`.
  
  Tắt và xoá không cần kiểm trùng.
- [x] Xoá là xoá mềm (`deleted_at = now`). Không tìm thấy, hoặc đã xoá, thì trả 404 `MENU_DISCOUNT_NOT_FOUND`.
- [x] Mọi thao tác ghi đều gọi `BroadcastPartner` cho hợp của tập quán cũ và tập quán mới, sau khi commit. Interface `MenuBroadcaster` khai báo trong package này, giống `campaigns/service.go:26`.
- [x] Handler gắn các route: `GET/POST /api/seller/menu-discounts`, `GET/PUT/DELETE /api/seller/menu-discounts/{id}`, `PUT /api/seller/menu-discounts/{id}/active` với body `{active}`. Danh sách sắp đang chạy trước, sau đó sắp tới, tắt, hết hạn; trong mỗi nhóm theo `starts_at`.
- [x] Trong router, thêm `menuDiscountsH := menudiscounts.NewHandler(menudiscounts.NewService(d.DB, d.Clock, menuCast))` và `menuDiscountsH.RegisterSeller(seller)`.

## Kiểm chứng

- `cd apps/api && ak host gate -- go test ./internal/features/menudiscounts/... ./internal/platform/db/...` gồm:
  - bảng `SoldPrice`;
  - status theo giờ;
  - 422 cho từng trường;
  - trùng giờ ở cùng quán bị chặn, khác quán thì được;
  - hai đợt chạm mốc (`ends_at` bằng `starts_at` của đợt kia) được phép;
  - bật lại một đợt đang tắt bị chặn khi trùng;
  - hai goroutine cùng tạo đợt trùng thì chỉ một cái thành công;
  - xoá xong thì GET trả 404;
  - broadcaster giả ghi nhận đúng tập quán cũ ∪ mới.
- Migration chạy up, down, up sạch. Insert đơn có `menu_discount_total > 0` mà không có snapshot thì bị CHECK chặn.
- `ak host gate -- go vet ./...` và `go build ./...` đều qua.

## Rủi ro và rollback

- Nếu khoá `partners` chặn việc sửa quán quá lâu: transaction chỉ có hai câu SELECT và một câu ghi nên giữ khoá rất ngắn.
- Rollback: chạy migration down 000018 và bỏ dòng route. Chưa có code nào đọc các cột mới.
