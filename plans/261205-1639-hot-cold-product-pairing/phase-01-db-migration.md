---
phase: 1
title: "DB migration, model, fixtures"
status: in-progress
priority: P1
effort: "1h"
dependencies: []
---

# Phase 1: DB migration, model, fixtures

## Goal

- Add the storage for a pair: one nullable `group_id` per product.
- Enforce at most one product per temperature in a group, at DB level.
- Move no data. Every existing product stays unpaired.

## Requirements

- `000009_product_pairs.up.sql`:
  ```sql
  ALTER TABLE products ADD COLUMN group_id uuid NULL;
  CREATE UNIQUE INDEX products_group_temperature_key
    ON products (group_id, temperature) WHERE group_id IS NOT NULL;
  ```
- `000009_product_pairs.down.sql`:
  - Start with a comment, as the `000008` down file does: it drops every pair, so in production restore from the backup instead.
  - ```sql
    DROP INDEX IF EXISTS products_group_temperature_key;
    ALTER TABLE products DROP COLUMN IF EXISTS group_id;
    ```
- `products.Product` gains `GroupID *uuid.UUID gorm:"column:group_id"`.
  - The model must still pass `TestModelsMatchSchema`.
  - `VisibleProducts` scans into `[]products.Product` (`menu/repository.go:65`), so the field also carries the value to the customer menu in phase 2.
- Fixtures (`testdb/fixtures.go`): add `PairProducts(t, gdb, a, b uuid.UUID) uuid.UUID`. It sets one new group id on both rows with raw SQL and returns that id. Customer-side tests use it without going through the API.

## Files

- **Create:** `apps/api/migrations/000009_product_pairs.{up,down}.sql`.
- **Modify:** `apps/api/internal/features/products/model.go`, `apps/api/internal/platform/db/testdb/fixtures.go`, `apps/api/internal/platform/db/db_integration_test.go`.

## Steps

1. Write the two migration files. Keep the comment style of `000008`.
2. Add `GroupID` to `Product`. Do not add it to `Create`'s zero-value path; a new product is unpaired.
3. Add `PairProducts` to the fixtures.
4. Add `TestProductGroupAllowsOneProductPerTemperature` to `db_integration_test.go`:
   - Seed two cold products and one hot product.
   - Setting the same `group_id` on one cold and one hot product succeeds.
   - Setting it on the second cold product fails with SQLSTATE `23505` on `products_group_temperature_key`.
   - A product with `group_id NULL` never conflicts.
5. Update `TestMigrateRoundTrip`: it migrates fully down and up and asserts the final version `8` (`db_integration_test.go:42`). Change that to `9`.
6. Add an assertion that seeded products have `group_id IS NULL` after `migrate up`. Put it in the new test, using a product seeded before any pairing.

## Validation

- `cd apps/api && go test ./internal/platform/db/...` against the integration DB (through `make test`).
- `TestModelsMatchSchema`, `TestMigrateRoundTrip` and `TestSchemaHasNoTriggersOrFunctions` stay green.

## Risks

- **Index name:** phase 2 maps a violation by constraint name. Keep `products_group_temperature_key` exact.
- **Down migration in production:** it drops pairs. The runbook (phase 4) says to restore the backup instead.

## Rollback

Run the down migration, or restore the pre-deploy dump.

> Implementation done; unit, lint, typecheck and build checks pass. The integration suite (`make test`) and/or `make e2e` have not run yet: Docker/Postgres does not start on the development machine. Run them on a machine with Postgres before calling this phase complete.
