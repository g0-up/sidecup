---
title: Sales commission plan and mockups
date: 2026-12-08
summary: "Planned the sale entity: per-café sale rate snapshotted at paid, sale report, sale adjustments, café deactivation guard; 6 phases + 3 interactive mockups"
---

# Sales commission plan and mockups

## What happened
Turned the brainstorm (`plans/reports/brainstorm-261208-2130-sales-commission.md`) into `plans/261208-1442-sales-commission/`: 6 phases (migration `000011_sales`; sales CRUD and café assignment; paid snapshot, `/reports/sale-commission`, sale adjustments; web Sale page and café form; web report by sale; e2e, docs, deploy). Built three interactive static mockups in `mockups/` and checked them headless at 1280 px and 375 px (no console errors, no horizontal scroll).

## Decision
- The sale commission is snapshotted on the order at `paid` (`orders.sale_*`), only when the sale is active. Reports only SUM the snapshot, the same principle as café commission.
- `adjustments.partner_id` becomes nullable, and `CHECK num_nonnulls(partner_id, sale_id) = 1` makes each adjustment target exactly one café or one sale. This reuses the form, list and order-code rule instead of adding a second table.
- Routes go under `/api/seller/sales`, not the `/admin/sales` written in the brainstorm.
- Turning a café off is refused while it is assigned to an active sale. The rule runs on the server, and the switch in the form is disabled to match it.

## Next steps
The owner confirms the five planning defaults and approves mockups A–C (listed in the plan's Validation Log). Then `/ak:cook` the plan; back up the tiendouong DB before migrating.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
