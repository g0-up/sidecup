---
phase: 1
title: "DB migration, models, test fixtures"
status: completed
priority: P1
effort: "6h"
dependencies: []
---

# Phase 1: DB migration, models, test fixtures

## Goal

Migration `000007_menus` creates `menus` and `menu_items`, gives every partner a `menu_id` that reproduces today's visible product set, drops `partner_hidden_products`, and the Go models and test fixtures match the new schema.

## Files to Create / Modify

- Create: `apps/api/migrations/000007_menus.up.sql`, `apps/api/migrations/000007_menus.down.sql`
- Modify: `apps/api/internal/platform/db/migrate.go` — add `MigrateTo(databaseURL string, version uint) error` (wraps `m.Migrate(version)`, treats `migrate.ErrNoChange` as nil). Used by the migration data test; not wired to the CLI.
- Modify: `apps/api/internal/platform/db/db_integration_test.go` — new `TestMenusMigrationKeepsVisibleProducts`; register `menus.Menu`, `menus.Item` in `TestModelsMatchSchema` (drop `partners.HiddenProduct`).
- Create: `apps/api/internal/features/menus/model.go` — `Menu{ID, Name, CreatedAt, UpdatedAt}` (`menus`), `Item{MenuID, ProductID, Price *int64}` (`menu_items`).
- Modify: `apps/api/internal/features/partners/model.go` — add `MenuID uuid.UUID gorm:"column:menu_id;type:uuid"`; delete `HiddenProduct`.
- Modify: `apps/api/internal/platform/db/testdb/fixtures.go` — `SeedPartner` creates a menu and sets `menu_id`; replace `HideProduct` with `ShowProduct`; add `SeedMenu`, `SetMenuPrice`, `PartnerMenu`.
- Modify: `apps/api/internal/platform/db/testdb/testdb.go` — reset table list: replace `partner_hidden_products` with `menu_items`, add `menus` after `partners` (FK order: `menu_items` before `products`/`menus`, `partners` before `menus`).

## Tasks & Steps

1. **Back up first.** Dev DB is disposable, but take `pg_dump` of any shared DB before running the migration (repo rule). Record in the phase notes which DB was used.
2. `000007_menus.up.sql` (Vietnamese header comment in the style of `000001`; no triggers or functions — `TestSchemaHasNoTriggersOrFunctions`):
   ```sql
   CREATE TABLE menus (
       id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
       name       text NOT NULL CHECK (length(btrim(name)) > 0 AND length(name) <= 100),
       created_at timestamptz NOT NULL DEFAULT now(),
       updated_at timestamptz NOT NULL DEFAULT now()
   );
   CREATE UNIQUE INDEX menus_name_lower_key ON menus (lower(name));
   CREATE TABLE menu_items (
       menu_id    uuid NOT NULL REFERENCES menus (id) ON DELETE CASCADE,
       product_id uuid NOT NULL REFERENCES products (id),
       price      bigint CHECK (price IS NULL OR price >= 0),
       PRIMARY KEY (menu_id, product_id)
   );
   CREATE INDEX menu_items_product_idx ON menu_items (product_id);
   ALTER TABLE partners ADD COLUMN menu_id uuid REFERENCES menus (id);
   ```
   Data migration, in plain SQL statements (CTEs allowed, `DO` blocks not needed):
   - Insert `'Menu chung'`; insert one `menu_items` row per product into it (`price` NULL).
   - `sets`: per partner with hidden rows, `array_agg(product_id ORDER BY product_id) AS hidden`.
   - `groups`: one row per distinct `hidden`, with `base = 'Menu ' || <name of the partner with the smallest (name, id) in the group>`.
   - Final name: `base` when unique; otherwise `base || ' (' || n || ')'` with `n = row_number() OVER (PARTITION BY lower(base) ORDER BY base, first partner id)` for `n > 1`. Treat `'Menu chung'` as already taken (seed the partition with it so a derived `'Menu chung'` becomes `'Menu chung (2)'`).
   - Insert those menus; insert `menu_items` = every product NOT in the group's `hidden` (`price` NULL).
   - `UPDATE partners` set `menu_id` from its group; remaining partners (no hidden rows) get `'Menu chung'`.
   - `ALTER TABLE partners ALTER COLUMN menu_id SET NOT NULL;` `CREATE INDEX partners_menu_idx ON partners (menu_id);` `DROP TABLE partner_hidden_products;`
   It is simplest to stage the group → menu mapping in a `CREATE TEMP TABLE ... ON COMMIT DROP` so the later INSERT/UPDATE statements can join it; golang-migrate runs the file in one transaction.
3. `000007_menus.down.sql` (lossy, header comment says so): recreate `partner_hidden_products` exactly as in `000001`; insert `(partner, product)` for every product not in the partner's menu; drop `partners.menu_id`, `menu_items`, `menus`.
4. `db.MigrateTo` and `TestMenusMigrationKeepsVisibleProducts` (own database via the testdb pattern; skip without `TEST_DATABASE_URL`):
   - `MigrateTo(6)`; seed 4 products (A, B, C, D) and partners: P1 no hidden; P2 hides C; P3 hides C (same set as P2); P4 named like P2 hides D; P5 named "chung" hides A,B (derived name "Menu chung" collides).
   - `MigrateTo(7)`; assert: P1 → "Menu chung" with A–D; P2 and P3 share one menu with A, B, D; P4's menu is P2's base name + " (2)" with A, B, C; P5's menu is "Menu chung (2)" with C, D; all `price` NULL; `partner_hidden_products` does not exist; `menu_id` NOT NULL.
   - `Migrate(Down)` then `Migrate(Up)` succeeds (round trip still green).
   - Fresh DB `Migrate(Up)` → exactly one menu "Menu chung", zero items.
5. Fixtures (`testdb`, raw SQL as today, no feature imports):
   - `SeedMenu(t, gdb, name string) uuid.UUID`.
   - `SeedPartner` creates menu `"Menu " + o.Name + " " + short random suffix` (names are unique) and inserts the partner with it. Add `PartnerOpts.MenuID *uuid.UUID` to reuse an existing menu instead.
   - `PartnerMenu(t, gdb, partnerID) uuid.UUID`.
   - `ShowProduct(t, gdb, partnerID, productID uuid.UUID)` inserts into the partner's menu; `SetMenuPrice(t, gdb, menuID, productID, price int64)`.
   - Remove `HideProduct`.
6. Update every call site so tests still express the same intent:
   - `internal/app/harness_integration_test.go` `fixture()`: `ShowProduct` for `Tea` and `Water`; `Hidden` is simply not added (rename comment: "không có trong menu quán này").
   - `grep -rn "SeedProduct" apps/api/internal` and add `ShowProduct` where the test expects the product on the partner's menu (`orders_integration_test.go`, `notifications_reports_integration_test.go`, `features/orders/writer_integration_test.go`, `platform/db/db_integration_test.go`).
7. Run `cd apps/api && go build ./... && TEST_DATABASE_URL=... go test ./internal/platform/db/... ./internal/features/...`. App-level tests that hit `hidden_product_ids` are fixed in phase 2.

## Verification

- `go test ./internal/platform/db/...` green, including the new migration test, round trip, `TestModelsMatchSchema`, no-triggers check.
- `make migrate-up` on a dev DB that has seed data; `psql -c '\d partners'` shows `menu_id uuid not null`; `\dt partner_hidden_products` finds nothing.

## Risks

- Array equality for grouping requires identical sort order: always `ORDER BY product_id` inside `array_agg`.
- `lower(name)` uniqueness also applies inside the migration; the suffix step must run before insert.
