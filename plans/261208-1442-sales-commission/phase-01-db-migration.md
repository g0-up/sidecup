---
phase: 1
title: "DB migration and models"
status: pending
priority: P1
effort: "0.5d"
dependencies: []
---

# Phase 1: DB migration and models

## Goal

Add the `sales` table, the café → sale link with a per-café rate, the sale snapshot columns on `orders`, and sale-owned adjustments. No behaviour changes yet.

## Files

- Create `apps/api/migrations/000011_sales.up.sql`, `000011_sales.down.sql`.
- Create `apps/api/internal/features/sales/model.go`.
- Modify `apps/api/internal/features/partners/model.go` (two fields).
- Modify `apps/api/internal/features/orders/model.go` (three fields).
- Modify `apps/api/internal/features/reports/model.go` (`PartnerID` → pointer, add `SaleID`).
- Modify `apps/api/internal/platform/db/testdb/testdb.go` (`appTables` gains `sales`), `testdb/fixtures.go` (helper `InsertSale`, optional sale args for the partner helper).
- Fix every compile error from the `Adjustment.PartnerID` pointer change (only `reports/service.go` today).

## Requirements

### `000011_sales.up.sql`

Header comment in Vietnamese, like `000007`: what a sale is, that the sale commission is snapshotted at `paid` next to the café commission, that old paid orders get no sale commission, and that there are no triggers or functions.

```sql
CREATE TABLE sales (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name          text NOT NULL CHECK (length(btrim(name)) > 0 AND length(name) <= 100),
    payout_period text NOT NULL DEFAULT 'month' CHECK (payout_period IN ('week', 'month')),
    active        boolean NOT NULL DEFAULT true,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX sales_name_lower_key ON sales (lower(name));

ALTER TABLE partners
    ADD COLUMN sale_id uuid REFERENCES sales (id),
    ADD COLUMN sale_commission_rate numeric(5,4) CHECK (sale_commission_rate BETWEEN 0 AND 1),
    ADD CONSTRAINT partners_sale_rate_check CHECK ((sale_id IS NULL) = (sale_commission_rate IS NULL));
CREATE INDEX partners_sale_id_idx ON partners (sale_id) WHERE sale_id IS NOT NULL;

ALTER TABLE orders
    ADD COLUMN sale_id uuid REFERENCES sales (id),
    ADD COLUMN sale_commission_rate numeric(5,4),
    ADD COLUMN sale_commission_amount bigint,
    ADD CONSTRAINT orders_sale_snapshot_check CHECK (
        (sale_id IS NULL AND sale_commission_rate IS NULL AND sale_commission_amount IS NULL)
        OR (status = 'paid' AND sale_id IS NOT NULL AND sale_commission_rate IS NOT NULL AND sale_commission_amount IS NOT NULL));
CREATE INDEX orders_sale_paid_at_idx ON orders (sale_id, paid_at) WHERE sale_id IS NOT NULL;

ALTER TABLE adjustments
    ALTER COLUMN partner_id DROP NOT NULL,
    ADD COLUMN sale_id uuid REFERENCES sales (id),
    ADD CONSTRAINT adjustments_target_check CHECK (num_nonnulls(partner_id, sale_id) = 1);
CREATE INDEX adjustments_sale_created_at_idx ON adjustments (sale_id, created_at) WHERE sale_id IS NOT NULL;
```

- Default `payout_period` is `month` for sales (salespeople are usually paid monthly). The API always sends it, so the default only matters for raw SQL.
- Check the real constraint name of `adjustments.partner_id NOT NULL` in `000001` before writing the down file.

### `000011_sales.down.sql`

- First lines: lossy warning (sale adjustments and sale snapshots are deleted); in production restore the backup instead (`docs/runbook.md`).
- `DELETE FROM adjustments WHERE sale_id IS NOT NULL;` then drop the index, constraint and column, `ALTER COLUMN partner_id SET NOT NULL`.
- Drop the orders constraint, index, three columns; the partners constraint, index, two columns; then `DROP TABLE sales`.

### Models

- `sales.Sale{ID, Name, PayoutPeriod, Active, CreatedAt, UpdatedAt}` with `TableName() "sales"`.
- `partners.Partner` gains `SaleID *uuid.UUID` and `SaleCommissionRate decimal.NullDecimal` (`numeric(5,4)`).
- `orders.Order` gains `SaleID *uuid.UUID`, `SaleCommissionRate decimal.NullDecimal`, `SaleCommissionAmount *int64`.
- `reports.Adjustment`: `PartnerID *uuid.UUID`, `SaleID *uuid.UUID`.

## Tasks

- [x] Write up/down migrations.
- [x] Add models and fields; make `go build ./...` pass.
- [x] Add `sales` to `appTables` (before `partners`, after `adjustments`/`orders`, since TRUNCATE … CASCADE handles order anyway) and a fixture helper.
- [x] Migration test: up → down → up on the test DB (the existing migration test, if any, or `make migrate-check`).

## Verification

- `cd apps/api && go build ./... && go test ./...` passes (no behaviour change yet).
- `psql` on the test DB: inserting an adjustment with both `partner_id` and `sale_id`, or neither, fails with `adjustments_target_check`; a partner with `sale_id` but no rate fails `partners_sale_rate_check`; an order with `sale_id` while `status <> 'paid'` fails `orders_sale_snapshot_check`.

## Risk and rollback

- Adding nullable columns and a CHECK that existing rows satisfy (all NULL) is instant on this data size.
- Rollback before deploy: revert the files. After deploy: restore the backup.
