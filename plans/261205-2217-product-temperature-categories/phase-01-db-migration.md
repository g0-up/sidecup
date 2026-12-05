---
phase: 1
title: "DB migration, models, fixtures"
status: completed
priority: P1
effort: "3h"
dependencies: []
---

# Phase 1: DB migration, models, fixtures

## Goal

Migration `000008_product_temperature_categories` adds:

- the product type and volume columns;
- the `categories` table;
- the `product_categories` join table.

The Go models and test fixtures must match the new schema. Order lines need no schema change, because they live in `orders.items` JSONB.

## Files to Create / Modify

- **Create:**
  - `apps/api/migrations/000008_product_temperature_categories.up.sql`
  - `apps/api/migrations/000008_product_temperature_categories.down.sql`
- **Create:** `apps/api/internal/features/categories/model.go`, holding:
  - `Category{ID, Name, Sort, CreatedAt, UpdatedAt}` on table `categories`, with `updated_at` set to `autoUpdateTime`;
  - `ProductCategory{ProductID, CategoryID}` on table `product_categories`.
- **Modify:** `apps/api/internal/features/products/model.go`. Add:
  - `Temperature string gorm:"column:temperature"`
  - `VolumeML *int gorm:"column:volume_ml"`
  - Constants `TemperatureHot = "hot"` and `TemperatureCold = "cold"`.
- **Modify:** `apps/api/internal/platform/db/db_integration_test.go`.
  - Register `&categories.Category{}` and `&categories.ProductCategory{}` in `TestModelsMatchSchema`.
  - Add a new test, `TestProductTemperatureMigrationKeepsProducts`.
- **Modify:** `apps/api/internal/platform/db/testdb/testdb.go`. Add `product_categories` before `products` in `appTables`, and add `categories` after it, to respect FK order.
- **Modify:** `apps/api/internal/platform/db/testdb/fixtures.go`.
  - Extend `ProductOpts` with `Hot bool` and `VolumeML *int`, and have `SeedProduct` insert them.
  - Add `SeedCategory(t, gdb, name, sort) uuid.UUID` and `TagProduct(t, gdb, productID, categoryID)`.

## Tasks & Steps

1. **Back up first.** The dev DB is disposable, but take a `pg_dump` of any shared DB before migrating.
2. Write `up.sql`. Add a Vietnamese header comment in the style of `000007`. Use no triggers or functions, because `TestSchemaHasNoTriggersOrFunctions` forbids them.
   ```sql
   ALTER TABLE products
     ADD COLUMN temperature text NOT NULL DEFAULT 'cold' CHECK (temperature IN ('hot', 'cold')),
     ADD COLUMN volume_ml integer CHECK (volume_ml BETWEEN 1 AND 5000);
   CREATE TABLE categories (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     name text NOT NULL CHECK (btrim(name) <> '' AND length(name) <= 50),
     sort integer NOT NULL DEFAULT 0,
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now()
   );
   CREATE UNIQUE INDEX categories_name_key ON categories (lower(name));
   CREATE TABLE product_categories (
     product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
     category_id uuid NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
     PRIMARY KEY (product_id, category_id)
   );
   CREATE INDEX product_categories_category_idx ON product_categories (category_id);
   ```
   Match the column types (`timestamptz`, the uuid default) to what `000007_menus.up.sql` uses, and copy its conventions.
3. Write `down.sql`. Drop `product_categories`, then `categories`, then the two product columns.
4. Update the models and add `categories/model.go`. Check that the `Product` struct's column list now matches the DB, through `TestModelsMatchSchema`.
5. Write `TestProductTemperatureMigrationKeepsProducts`, using `db.MigrateTo` the same way `TestMenusMigrationKeepsVisibleProducts` does:
   - Migrate to 7.
   - Insert two products, one of them with `has_ice=false`, and one order whose `items` JSONB uses the old shape.
   - Migrate up.
   - Assert that both products are `cold`, have `volume_ml IS NULL`, and keep their original `has_ice`.
   - Assert that the order's items read back through `orders.OrderItems` with `Temperature == nil` and `VolumeML == nil`. That check depends on Phase 2's fields, so add it in Phase 2 if this phase lands alone.
6. Update the fixtures and the testdb reset list.

## Verification

- `cd apps/api && go test ./internal/platform/db/...` passes, covering the round trip, models vs schema, the new migration test, and no triggers.
- `make test` stays green, because existing tests do not use the new columns.

## Risks

- A wrong FK order in the `appTables` TRUNCATE list is harmless with `CASCADE`, but keep the order consistent with the dependencies anyway.
- `CHECK` messages surface as 500 errors if the API ever skips validation. Phase 2 validates before writing.
