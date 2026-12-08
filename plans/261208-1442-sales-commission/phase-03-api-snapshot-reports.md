---
phase: 3
title: "API: paid snapshot, sale report, sale adjustments"
status: pending
priority: P1
effort: "0.75d"
dependencies: [1, 2]
---

# Phase 3: API — paid snapshot, sale report, sale adjustments

## Goal

Snapshot the sale commission on `paid`, report it by sale with a per-café breakdown, and let adjustments target a sale.

## Files

- Modify `apps/api/internal/features/orders/{repository.go, statemachine.go, service.go, writer.go}`.
- Modify `apps/api/internal/features/reports/{repository.go, service.go, dto.go, handler.go, model.go}`.
- Extend `apps/api/internal/app/notifications_reports_integration_test.go` (or create `sale_commission_integration_test.go`) and `orders/statemachine_test.go`.

## Requirements

### Snapshot at `paid`

- `PaidInputs` returns a struct instead of a tuple:
  ```go
  type PaidInputs struct {
      Total          int64
      CommissionRate decimal.Decimal
      SaleID         *uuid.UUID
      SaleRate       decimal.NullDecimal
  }
  ```
  ```sql
  SELECT o.total, p.commission_rate, s.id AS sale_id, p.sale_commission_rate AS sale_rate
  FROM orders o
  JOIN partners p ON p.id = o.partner_id
  LEFT JOIN sales s ON s.id = p.sale_id AND s.active
  WHERE o.id = ?
  ```
  When `s.id` is NULL, ignore `sale_rate` (the café may still hold a rate for an inactive sale).
- `TransitionOpts` gains `SaleID *uuid.UUID`, `SaleRate decimal.NullDecimal`. In `applyTransition` case `StatusPaid`, when `SaleID != nil`: `Set("sale_id", …)`, `Set("sale_commission_rate", rate)`, `Set("sale_commission_amount", Commission(total, rate))`. Same rounding helper as the café commission.
- `writer.go` `updatableColumns` gains the three `sale_*` columns. Update the comment: they are set only on the transition to `paid`, like `commission_*`.
- No other transition touches them; the DB CHECK from phase 1 rejects a sale snapshot on non-paid rows.

### `GET /api/seller/reports/sale-commission`

Query: `sale_id?`, and either `period=current|previous` (default `current`) or `from&to` (same parsing and 366-day limit as `/reports/commission`).

```json
{
  "rows": [{
    "sale_id": "…", "sale_name": "Anh Tuấn", "payout_period": "month", "active": true,
    "from": "2026-12-01", "to": "2026-12-31",
    "paid_count": 42, "revenue": 1260000, "commission": 63000,
    "adjustments_total": -10000, "adjustments_count": 1, "net": 53000,
    "partners": [{
      "partner_id": "…", "partner_name": "Quán Mây", "current_rate": 0.05, "assigned": true,
      "paid_count": 30, "revenue": 900000, "commission": 45000
    }]
  }],
  "total": {"paid_count": 42, "revenue": 1260000, "commission": 63000, "adjustments_total": -10000, "net": 53000}
}
```

- Ranges: like `Service.Commission`, group sales by `Resolve(sale.PayoutPeriod, period, now, loc)`; with `from/to` one range for all.
- SQL (one query per range, sale ids as `@ids`):
  - per sale: `SUM` over `orders WHERE status='paid' AND sale_id IN @ids AND paid_at in range` grouped by `sale_id`; adjustments `WHERE sale_id IN @ids AND created_at in range` grouped by `sale_id`.
  - per café: the same orders grouped by `(sale_id, partner_id)`, `UNION` cafés currently assigned (`partners.sale_id IN @ids`) with zeros, joined to `partners` for name and current `sale_id`/`sale_commission_rate`. `assigned = (p.sale_id = row.sale_id)`; `current_rate` only when assigned.
  - Revenue = `SUM(o.total)` of orders that carry a sale snapshot; it is the base of the sale commission, which can differ from the café's revenue if the sale was off for part of the period.
- Hide an inactive sale with no orders and no adjustments in the range when no `sale_id` filter is given (same rule as cafés).
- Sort rows by `sale_name`, breakdown by `partner_name`.
- `sale_id` unknown → `404 SALE_NOT_FOUND`.

### Adjustments

- `CreateAdjustmentReq`: `PartnerID *uuid.UUID`, `SaleID *uuid.UUID` (exactly one; both or neither → `422 fields.partner_id` "Chọn quán hoặc sale").
- Sale target: sale must exist (inactive is allowed: settling a final payout is the typical reason). `order_code`, when present, must be an order with `orders.sale_id = sale_id` → otherwise `fields.order_code` "Đơn này không tính hoa hồng cho sale này".
- Café target: unchanged behaviour and messages.
- `AdjustmentView` gains `sale_id`, `sale_name`; `partner_id`, `partner_name` become nullable. `listAdjustments`: `LEFT JOIN partners`, `LEFT JOIN sales`, filter `partner_id` or `sale_id`.
- `GET /adjustments` accepts `sale_id`; `period` requires `partner_id` or `sale_id` and resolves with that owner's payout period.
- The café report SQL is unchanged: its adjustments subquery groups by `partner_id`, so sale adjustments (NULL `partner_id`) never leak into café totals. Add a test that proves it.

## Tasks

- [x] Orders: `PaidInputs` struct, opts, `applyTransition`, writer allowlist; unit test in `statemachine_test.go` for the set clause with and without a sale.
- [x] Reports: query + service + dto + handler route `GET /reports/sale-commission`.
- [x] Adjustments: request/view/list/create changes; handler query parsing for `sale_id`.
- [x] Integration tests:
  - café with active sale at 5%: pay an order of 33,333 → `sale_commission_amount` = round(1,666.65) = 1,667, café commission unchanged;
  - café without sale, and café whose sale is inactive → three NULL columns;
  - change the café's sale rate, then move the café to another sale → the paid order keeps sale A and the old rate; the report for A still shows it, for B does not; breakdown for A marks the café `assigned=false`;
  - sale report by week vs month period and by `from/to`; totals equal `SUM(sale_commission_amount)` + adjustments;
  - sale adjustment with a foreign order code → 422; café adjustment still works and does not change the sale report; café report excludes sale adjustments;
  - list adjustments filtered by `sale_id` and `period`.

## Verification

- `cd apps/api && go test ./...` and `make lint` pass.

## Risk and rollback

- `PaidInputs` signature change is internal to `orders`; grep for callers before changing.
- Rollback: revert the commit; the columns stay NULL for new orders.
