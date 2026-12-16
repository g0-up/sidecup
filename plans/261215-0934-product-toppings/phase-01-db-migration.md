---
phase: 1
title: "Migration và model"
status: pending
priority: P1
effort: "0.25d"
dependencies: []
---

# Phase 1: Migration và model

## Mục tiêu

Có bảng `toppings` và bảng nối `product_toppings`, kèm model Go, để các phase sau đọc ghi được. Chưa có hành vi nào đổi với khách hay người bán.

## File

- Tạo `apps/api/migrations/000017_toppings.up.sql`
- Tạo `apps/api/migrations/000017_toppings.down.sql`
- Tạo `apps/api/internal/features/toppings/model.go`
- Sửa `apps/api/internal/platform/db/db_integration_test.go` (nơi có `TestMigrateRoundTrip`, `TestProductVariantConstraints`)

## Các bước

### Migration

- [x] `000017_toppings.up.sql`, theo mẫu `000008_product_temperature_categories.up.sql` (bảng `categories`, `product_categories`):

  ```sql
  CREATE TABLE toppings (
      id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      name        text NOT NULL CHECK (length(btrim(name)) > 0 AND length(name) <= 100),
      price       bigint NOT NULL CHECK (price BETWEEN 0 AND 10000000),
      image_url   text CHECK (image_url IS NULL OR length(image_url) <= 500),
      active      boolean NOT NULL DEFAULT true,
      sort        integer NOT NULL DEFAULT 0 CHECK (sort BETWEEN -10000 AND 10000),
      archived_at timestamptz,
      created_at  timestamptz NOT NULL DEFAULT now(),
      updated_at  timestamptz NOT NULL DEFAULT now()
  );

  CREATE TABLE product_toppings (
      product_id uuid NOT NULL REFERENCES products (id) ON DELETE CASCADE,
      topping_id uuid NOT NULL REFERENCES toppings (id) ON DELETE CASCADE,
      PRIMARY KEY (product_id, topping_id)
  );
  CREATE INDEX product_toppings_topping_idx ON product_toppings (topping_id);
  ```

- [x] Không đặt unique cho `name`: hai topping cùng tên khác giá là trường hợp đã chấp nhận.
- [x] Giới hạn `price` và `sort` trùng với giới hạn của món trong `products/dto.go` (`lte=10000000`, `-10000..10000`); đối chiếu lại trước khi viết.
- [x] `000017_toppings.down.sql`: `DROP TABLE product_toppings; DROP TABLE toppings;`, mở đầu bằng comment cảnh báo mất dữ liệu theo mẫu `000015_product_archive.down.sql` (lùi production thì khôi phục bản sao lưu, không chạy file này).
- [x] Không trigger, không function, không sửa bảng `orders`: topping của đơn nằm trong JSONB `orders.items`.

### Model

- [x] `toppings/model.go`: comment đầu package nói topping dùng chung cho mọi món và mọi quán, khách đọc qua package `menu`.
- [x] `Topping{ID, Name, Price int64, ImageURL *string, Active bool, Sort int, ArchivedAt *time.Time, CreatedAt, UpdatedAt}` với tag gorm theo mẫu `categories.Category`; `TableName() = "toppings"`.
- [x] `ProductTopping{ProductID, ToppingID}` khoá chính kép theo mẫu `categories.ProductCategory`; `TableName() = "product_toppings"`.
<!-- Updated: Red Team Session 1 - hướng import giữa các package -->
- [x] Package `toppings` không import `products`, `menu` hay `orders`. Chỉ `menu` import `toppings` (để đọc model). `products` không import `toppings`: dòng nối `product_toppings` được đọc ghi bằng SQL thô trong `products/repository.go`, giống cách `products` đang làm với `product_categories`.

## Kiểm chứng

<!-- Updated: Red Team Session 1 - bỏ bước migrate-down trên DB dev, sửa số version trong test -->
- [ ] `ak host gate -- make migrate-up` chạy sạch trên DB dev. **Không chạy `make migrate-down` trên DB dev**: lệnh này lùi toàn bộ migration (`migrate.go` gọi `m.Down()`) và xoá sạch dữ liệu. Đường lên rồi xuống được kiểm bằng `TestMigrateRoundTrip` trên DB test.
- [ ] `\d toppings` và `\d product_toppings` khớp SQL ở trên; xoá một món thử thì dòng nối tự mất.
- [ ] Test tích hợp mới `TestToppingConstraints` trong `internal/platform/db`: từ chối tên rỗng, giá âm, giá quá 10.000.000; nhận giá 0; xoá món hoặc topping thì dòng nối mất.
- [ ] `TestMigrateRoundTrip` đang ghi cứng `assert.Equal(t, uint(16), v)`: sửa thành `uint(17)`, rồi chạy lại để thấy test xanh với migration mới (lên, xuống hết, lên lại).
- [ ] `ak host gate -- make test-api` (có `TEST_DATABASE_URL`) và `make lint` xanh.

## Rủi ro và rollback

- Thêm bảng mới, không đụng dữ liệu cũ. Lùi bằng cách không dùng: bản API cũ không biết hai bảng này vẫn chạy bình thường.
