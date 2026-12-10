---
phase: 1
title: "Migration, model, seed"
status: completed
priority: P1
effort: "0.25d"
dependencies: []
---

# Phase 1: Migration, model, seed

## Mục tiêu

Thêm cột phân biệt đồ uống/đồ ăn, loại `none` và giá riêng theo menu cho đồ ăn, mà không đổi dữ liệu cũ.

## File

- Tạo: `apps/api/migrations/000012_food_products.up.sql`, `apps/api/migrations/000012_food_products.down.sql`
- Sửa: `apps/api/internal/features/products/model.go` (hằng `KindDrink`, `KindFood`, `TemperatureNone`; trường `Kind` của `Product`)
- Sửa: `apps/api/internal/features/menus/model.go` (trường `Price *int64` của `Item`)
- Sửa: `apps/api/cmd/api/seed.go` (thêm hai món đồ ăn mẫu, ví dụ Bánh mì 25.000 và Bánh flan 15.000, có danh mục "Đồ ăn")
- Sửa: `apps/api/internal/platform/db/db_integration_test.go` (test cho `000012`)

## Các bước

- [ ] `000012_food_products.up.sql` (không trigger, không function; ghi chú đầu file bằng tiếng Việt như các migration trước):
  - `ALTER TABLE products ADD COLUMN kind text NOT NULL DEFAULT 'drink' CHECK (kind IN ('drink', 'food'));`
  - Thay CHECK của `product_variants.temperature` thành `IN ('cold', 'hot', 'none')`. Tìm tên constraint thật bằng `\d product_variants` trên DB dev (Postgres tự đặt, thường là `product_variants_temperature_check`) rồi `DROP CONSTRAINT` / `ADD CONSTRAINT` theo tên đó.
  - Thêm `CHECK (temperature <> 'none' OR (volume_ml IS NULL AND NOT has_ice))`.
  - `ALTER TABLE menu_items ADD COLUMN price bigint CHECK (price IS NULL OR price >= 0);`
  - Luật "đồ ăn chỉ có `none`, đồ uống chỉ có `cold`/`hot`" nằm ở service (phase 2), vì CHECK không đọc được bảng khác và repo không dùng trigger.
- [ ] `000012_food_products.down.sql`: xoá món `kind = 'food'` (cascade xoá loại, menu_items, danh mục của món), xoá loại `none` còn sót, bỏ `menu_items.price`, trả CHECK cũ, bỏ `products.kind`.
- [ ] Model: `Product.Kind string` (`gorm:"column:kind"`); `Variant` giữ nguyên, thêm hằng `TemperatureNone = "none"`; `menus.Item.Price *int64` (`gorm:"column:price"`).
- [ ] Seed: thêm hai món đồ ăn, mỗi món một loại `none`, vào menu mẫu. Kiểm tra e2e không đếm cứng số món của seed (`apps/web/e2e/fixtures.ts`) trước khi thêm; cập nhật dòng "Menu mẫu 18 món" trong `docs/README.md` nếu số đổi.
- [ ] Test integration cho `000012`: món cũ có `kind = 'drink'`; chèn loại `none` có `volume_ml` hoặc `has_ice = true` bị CHECK từ chối; chèn loại `'warm'` bị từ chối; `menu_items.price` âm bị từ chối; down rồi up lại chạy được.

## Kiểm chứng

- `make migrate-up` rồi `make migrate-down` một bước và `make migrate-up` lại trên DB dev.
- `cd apps/api && go test ./internal/platform/db/...` với `TEST_DATABASE_URL`.
- `make seed` rồi mở `/t/DEVTEST001`: API trả hai món có loại `none` (UI khách sửa ở phase 4).

## Rủi ro

- Tên CHECK tự sinh khác giữa môi trường: đọc tên từ `pg_constraint` trên bản sao DB tiendouong ở phase 5 trước khi deploy, không đoán.
