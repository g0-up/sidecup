---
phase: 1
title: "DB migration, models, fixtures, seed"
status: completed
priority: P1
effort: "0.5d"
dependencies: []
---

# Phase 1: DB migration, models, fixtures, seed

## Goal

- Move price, ml, availability, ice and temperature from `products` into a new `product_variants` table, keyed by (product, temperature).
- Merge every `group_id` pair into its cold product, and turn every other product into a one-type product.
- Store per-menu prices per type.

## Requirements

### `000010_product_variants.up.sql`

Header comment in Vietnamese, like `000008`:
- what moved;
- that pairs are merged into the cold product;
- that old orders keep old ids;
- that there are no triggers or functions.

Steps, in one migration (golang-migrate wraps it in a transaction):

1. **Table:**
   ```sql
   CREATE TABLE product_variants (
       product_id  uuid    NOT NULL REFERENCES products (id) ON DELETE CASCADE,
       temperature text    NOT NULL CHECK (temperature IN ('cold', 'hot')),
       volume_ml   integer CHECK (volume_ml BETWEEN 1 AND 5000),
       price       bigint  NOT NULL CHECK (price >= 0),
       available   boolean NOT NULL DEFAULT true,
       has_ice     boolean NOT NULL DEFAULT false,
       created_at  timestamptz NOT NULL DEFAULT now(),
       updated_at  timestamptz NOT NULL DEFAULT now(),
       PRIMARY KEY (product_id, temperature),
       CHECK (temperature = 'cold' OR NOT has_ice)
   );
   ```
   `volume_ml` stays nullable because migrated products may have none. The API requires it on every write.
2. **Survivor map:**
   - Create a temporary table `variant_survivor(old_id, new_id)`. For each product, `new_id` is the cold member of its group when it has a `group_id` and the group has a cold member; otherwise it is the product itself.
   - Groups can have one member, because the unique index only forbids two members of the same temperature.
3. **Variants:**
   ```sql
   INSERT INTO product_variants (product_id, temperature, volume_ml, price, available, has_ice)
   SELECT s.new_id, p.temperature, p.volume_ml, p.price, p.available,
          p.temperature = 'cold' AND p.has_ice
   FROM products p JOIN variant_survivor s ON s.old_id = p.id;
   ```
4. **Survivor fields:**
   - For merged survivors, `image_url = COALESCE(cold.image_url, hot.image_url)`, `has_sweet = cold.has_sweet OR hot.has_sweet` and `sort = LEAST(cold.sort, hot.sort)`.
   - The name stays the cold product's.
5. **Menu prices:**
   - `ALTER TABLE menu_items ADD cold_price bigint CHECK (cold_price IS NULL OR cold_price >= 0), ADD hot_price bigint CHECK (…)`.
   - Then `UPDATE menu_items mi SET cold_price = CASE WHEN p.temperature = 'cold' THEN mi.price END, hot_price = CASE WHEN p.temperature = 'hot' THEN mi.price END FROM products p WHERE p.id = mi.product_id`.
6. **Menu union:**
   - Re-point rows of merged hot products onto the survivor:
     ```sql
     INSERT INTO menu_items (menu_id, product_id, hot_price)
     SELECT mi.menu_id, s.new_id, mi.hot_price
     FROM menu_items mi JOIN variant_survivor s ON s.old_id = mi.product_id
     WHERE s.old_id <> s.new_id
     ON CONFLICT (menu_id, product_id) DO UPDATE SET hot_price = EXCLUDED.hot_price;
     ```
   - Then delete the menu rows of those old ids, then `ALTER TABLE menu_items DROP COLUMN price`.
7. **Category union:** `INSERT INTO product_categories (product_id, category_id) SELECT s.new_id, pc.category_id … ON CONFLICT DO NOTHING`. The old rows go with the cascade in step 8.
8. **Delete the merged hot products:** `DELETE FROM products WHERE id IN (SELECT old_id FROM variant_survivor WHERE old_id <> new_id)`.
9. **Drop the old columns:**
   - `DROP INDEX products_group_temperature_key`.
   - `ALTER TABLE products DROP COLUMN price, DROP COLUMN has_ice, DROP COLUMN available, DROP COLUMN temperature, DROP COLUMN volume_ml, DROP COLUMN group_id`.

### `000010_product_variants.down.sql`

- Start with a comment: the down migration is lossy because merged pairs are not split, so in production restore the backup instead.
- Re-add the dropped columns with their old checks and defaults.
- Fill them from the cold variant, or else from the hot variant. A product with no variant gets `price 0, available false`.
- Set `menu_items.price = COALESCE(cold_price, hot_price)`.
- Drop `cold_price` and `hot_price`, drop `product_variants`, and recreate the `group_id` column and index (all NULL).

### Models and fixtures

- `products/model.go`:
  - `Product{ID, Name, ImageURL, HasSweet, Sort, CreatedAt, UpdatedAt}`.
  - A new `Variant{ProductID, Temperature, VolumeML *int, Price int64, Available, HasIce, timestamps}` mapped to `product_variants`.
  - Add `Variant` to the list `TestModelsMatchSchema` checks (`platform/db/db_integration_test.go`).
- Menus model: `menu_items` has `ColdPrice`/`HotPrice *int64` instead of `Price`.
- `testdb/fixtures.go`:
  - `ProductOpts` drops price, temperature, volume and availability and gains `Variants []VariantOpts`. An empty list seeds one cold variant (500 ml, the old default price, available, has_ice true), so most tests change little.
  - Add `SeedVariant` for tests that need a second type or none.
  - Delete `PairProducts`. `ShowProduct` takes per-type prices.
- `cmd/api/seed.go`: seed products with variants. At least one product has both types and one is hot only, so `make seed` shows the new UI.

## Files

- **Create:** `apps/api/migrations/000010_product_variants.{up,down}.sql`.
- **Modify:**
  - `apps/api/internal/features/products/model.go`
  - `apps/api/internal/features/menus/model.go`
  - `apps/api/internal/platform/db/testdb/fixtures.go`
  - `apps/api/internal/platform/db/db_integration_test.go`
  - `apps/api/cmd/api/seed.go`

## Validation

- Add a migration integration test (next to the existing migration tests in `platform/db`, or a new `migration_variants_integration_test.go`).
  - Migrate to `000009` and insert:
    - a cold+hot pair where the hot product is in a menu the cold one is not, has its own menu price and its own category;
    - a cold-only group;
    - a single hot product with `has_ice = true`;
    - a single cold product with a menu price.
  - Then migrate up and assert:
    - one survivor with two variants;
    - menu union with `hot_price` carried;
    - category union;
    - the hot partner row is gone;
    - the single hot variant has `has_ice = false`;
    - the single cold menu price moved to `cold_price`.
  - Then migrate down and up again without error.
- `make test-api` passes. Other packages will fail to compile until phase 2; land phases 1 and 2 together.

## Risks

- **A pair whose two members are in different menus with different prices:** handled by the union and the per-type columns. The test covers it.
- **`TestModelsMatchSchema`:** update it in the same change, or the API suite fails at once.

## Rollback

Run the down migration locally. In production, restore the pre-deploy dump (phase 5).
