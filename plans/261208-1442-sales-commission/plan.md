---
title: "Salespeople (sale) with their own commission per café"
description: "The owner creates salespeople, assigns each café to at most one of them with a per-café sale rate, and sees a commission report by sale with a per-café breakdown and manual adjustments. Sale commission is snapshotted on the order at `paid`, on top of the café's commission. Sales have no login."
status: completed
priority: P1
effort: 3d
branch: master
tags: [feature, backend, frontend, database, api]
blockedBy: []
blocks: []
created: 2026-12-08
---

# Salespeople and sale commission

Status: completed (deployed to tiendouong 2026-12-08) · Branch: master · Mode: auto (schema + API + web) · Scope: HOLD

Inputs:
- Accepted brainstorm: [`../reports/brainstorm-261208-2130-sales-commission.md`](../reports/brainstorm-261208-2130-sales-commission.md). Outcome, decisions, non-goals and acceptance criteria come from there and are not repeated in full.
- Visual spec: three interactive mockups in [`mockups/`](mockups/). Approved by the owner on 2026-12-08.
  - [`sales-a-list-and-form.html`](mockups/sales-a-list-and-form.html): the new "Sale" page with create/edit and turn-off.
  - [`sales-b-partner-form.html`](mockups/sales-b-partner-form.html): café list with a Sale column; the café form with the sale picker, "% cho sale" and the blocked deactivation switch.
  - [`sales-c-reports-by-sale.html`](mockups/sales-c-reports-by-sale.html): Báo cáo → Hoa hồng with "Theo quán | Theo sale", expandable per-café rows and adjustments for a sale.

## Contract

- **Outcome:**
  - The owner manages salespeople: name (unique, case-insensitive), payout period (week/month), active. No delete, no login.
  - Each café has at most one sale and, when it has one, a sale rate set for that café only (`partners.sale_commission_rate`). One sale can have different rates at different cafés.
  - When an order goes to `paid`, the order also records `sale_id`, `sale_commission_rate` and `sale_commission_amount = round(total × sale rate)`, but only if the café's sale is active at that moment. The café commission is unchanged and computed as today.
  - A café assigned to an active sale cannot be turned off. Turning the sale off, or removing the sale from the café, unblocks it.
  - The owner sees a commission report by sale (period of the sale, or a date range) with one expandable row per sale and a per-café breakdown, and can record +/- adjustments for a sale.
- **User decisions (2026-12-08):** independent rates set by the owner; sale rate per café; additive, computed on order total; sale has its own week/month period; adjustments needed; deactivation blocked until the sale is off.
- **Validated with the owner (2026-12-08):**
  - A sale cannot be newly assigned to an inactive café (create or edit). An inactive café may keep the link it already had to a sale that was turned off first. Turning a sale back on is allowed.
  - The deactivation check is per café: removing the sale and turning the café off in the same save is allowed. The sale stays active and its other cafés keep working and earning sale commission as before.
  - Only active sales appear in the café form's picker. A café still linked to an inactive sale shows that sale as "(đã tắt)" until changed.
  - The per-café breakdown in the sale report lists cafés that have paid orders snapshotted to that sale in the range, plus cafés currently assigned to it. The % shown is the café's current sale rate; a café that has moved to another sale shows "Đã chuyển".
  - Mockups A, B and C are approved.
  - Routes live under `/api/seller/sales` (the real seller group), not `/admin/sales` as written in the brainstorm.
- **Constraints:** no triggers or functions in SQL; paid orders stay immutable (`orders.Writer` is the only write path); rounding identical to café commission (`orders.Commission`); Vietnamese UI copy; no plan/phase ids in code, tests or commits; back up the tiendouong DB before migrating.
- **Non-goals:** sale accounts, portal, Zalo messages; text export for a sale; back-filling sale commission for orders paid earlier; payout marking; several sales per café; showing sale commission on the order detail screen.
- **Acceptance criteria:** the 8 criteria of the brainstorm, plus:
  9. MSW mocks cover every new endpoint so `pnpm dev` without the API shows the Sale page, the café form and the sale report.
  10. `docs/api.md` documents `/api/seller/sales*`, the new partner fields, `/reports/sale-commission` and the adjustment changes; `prd.md` commission rules mention sale commission.

## Phases

| # | Phase | Status | Depends on |
|---|-------|--------|-----------|
| 1 | [DB migration and models](phase-01-db-migration.md) | pending | — |
| 2 | [API: sales CRUD and café assignment](phase-02-api-sales-partners.md) | pending | 1 |
| 3 | [API: paid snapshot, sale report, sale adjustments](phase-03-api-snapshot-reports.md) | pending | 1, 2 |
| 4 | [Web: Sale page and café form](phase-04-web-sales-partners.md) | pending | 2 |
| 5 | [Web: reports by sale and adjustments](phase-05-web-reports.md) | pending | 3, 4 |
| 6 | [E2E, docs, review, deploy](phase-06-e2e-docs-deploy.md) | pending | 1–5 |

Phases run in order. 2 and 3 both touch `partners` and `reports` Go packages; 4 and 5 both touch `mocks/admin-handlers.ts`, so none run in parallel.

## Data flow

```
Owner ── PUT /partners/{id} {sale_id, sale_commission_rate} ──► partners.sale_id / sale_commission_rate
Order delivering → paid ─► PaidInputs (tx): o.total, p.commission_rate,
                            s.id + p.sale_commission_rate WHERE s.active
                         ─► applyTransition: commission_* (café) + sale_* (sale) ─► orders (immutable)
GET /reports/sale-commission ─► SUM(orders.sale_commission_amount) by sale, partner
                               + SUM(adjustments.amount WHERE sale_id) ─► net
```

## Risks

- **Making `adjustments.partner_id` nullable** touches every reader of adjustments. `listAdjustments` must switch to `LEFT JOIN`; the café commission SQL already groups by `partner_id`, so sale rows (NULL `partner_id`) drop out by themselves. Integration tests in phase 3 cover both kinds.
- **Ranges per sale.** `period=current|previous` resolves per sale, so "all sales" can mix week and month ranges, exactly like cafés today. Each row carries its own `from/to`.
- **Down migration is lossy** (sale adjustments and sale snapshots are dropped). Production rolls back by restoring the backup.
- **Partner form grows.** The dialog is already long on a phone; the sale block sits right under the café rate so it reads as one "money" group.

## Open questions

- None.

## Validation Log

### 2026-12-08: plan and mockups written; defaults await the owner

- **Checked:** `ak plan validate` passes. The three mockups load headless in Chromium at 1280 px and 375 px with no console errors and no horizontal scroll. Each interaction path in their "Thử trong mockup" box was clicked through: duplicate sale name, blocked café switch, "Không có sale" unblocking it, the wrong-order-code error for a sale adjustment, and live totals.
- **Waiting on the owner (answer before phase 2 starts):**
  1. Is only the café's active → inactive change guarded? (Default: yes.)
  2. Can the sale be removed in the same save that turns the café off? (Default: yes.)
  3. Does the café form's picker show only active sales, with an existing inactive link labelled "(đã tắt)"? (Default: yes.)
  4. Does the sale report breakdown include cafés that moved away, shown as "Đã chuyển"? (Default: yes.)
  5. Do the mockups A, B and C match the intended screens? (Gate for phase 4.)
- If an answer differs, update the Contract defaults and the matching requirement in phase 2 (guard, picker), phase 3 (breakdown) or phase 4/5 (UI).

### 2026-12-08: owner answers

1. **Changed.** A sale cannot be assigned to an inactive café. Phase 2 has a new 422 `fields.sale_id` rule and tests. Phase 4: with the café switch off, the picker offers no new sale. Mockup B shows this.
2. **Confirmed, per café.** The owner said that turning Quán Mây off is allowed and the sale's other cafés keep working normally. The guard only looks at this café's resulting link; the sale and its other cafés are untouched. Phase 2 test asserts that.
3. Confirmed. 4. Confirmed. 5. Mockups approved; phase 4 is unblocked.

## Results (2026-12-08)

Code, tests and docs are done. Commits `ba45422`, `2c0cc42` and `58e79ff` were pushed to `origin/master`.

Deployed to tiendouong on 2026-12-08 at 22:46 with the owner's go-ahead:
- Backup: `~/backups/sidecup/sidecup-tiendouong-before-sales-20261208-2245.dump` (17 data tables; schema at version 10; 23 orders, 3 cafés, 5 adjustments).
- Rollback tags: `sidecup-tiendouong-api:before-sales` (`74e0d3467c20`) and `-web:before-sales` (`d65769e4033b`). These are the images the containers were actually running. The api container was on `74e0d3467c20` and not on `:latest` (`96ee308a96e1`), so the tags were taken from `docker inspect` and the runbook now says to do the same.
- `make homelab-up CUSTOMER=tiendouong`. After it:
  - `schema_migrations` is `11|f`, with the same order, café and adjustment counts and 0 sales.
  - `api` and `postgres` are healthy, and `/api/healthz` returns 200.
  - `/api/seller/sales` and `/api/seller/reports/sale-commission` return 401 without a session, while an unknown seller path returns 404, which shows the routes are mounted.
  - The web bundle contains "Theo sale" and "Hoa hồng theo sale".
- Not checked: an authenticated `GET /api/seller/sales` returning `{sales:[]}`. No seller session was available to the agent; the owner can confirm by opening `/seller/sales`.
- Rollback: stop `api`, `pg_restore --clean --if-exists` the dump, re-tag the `:before-sales` images to `latest`, then `up -d --no-build api web`.

Acceptance criteria:

- [x] 1. Sales are created, edited and turned off; a duplicate name (case-insensitive) gets "Đã có sale tên này". Covered by sales integration tests, the Sale page unit tests and e2e.
- [x] 2. A sale is assigned and removed in the café form, with its own % at each café. Covered by the partners integration tests, the partner form tests and e2e.
- [x] 3. A café linked to an active sale cannot be turned off; turning the sale off or removing it unblocks the café. Covered by integration tests and the e2e "tắt sale mở khoá quán" step.
- [x] 4. The `paid` snapshot fills `sale_*` only when the sale is active, with the same rounding as `orders.Commission` (unit test 33.333 × 5 % = 1.667); café commission is unchanged. Covered by integration tests and e2e test 2.
- [x] 5. Changing the % or moving the café to another sale leaves paid orders unchanged (integration test).
- [x] 6. The sale report follows each sale's week/month period or a date range, and has a per-café breakdown (including "Đã chuyển"). Totals equal `sale_commission_amount` plus adjustments.
- [x] 7. Sale adjustments work; an order code that belongs to another sale is rejected; café adjustments are unchanged (NULL `partner_id` is handled by every reader).
- [x] 8. `make test` (Go unit + integration, web 253 tests), `make lint` (eslint + tsc), `make build` (both images), size budget (`/t/:token` 115.0 KB of 120 KB) and chromium e2e (18/18, including `sales.spec.ts`) pass.
- [x] 9. MSW mocks cover `/api/seller/sales*`, the partner sale fields, `/reports/sale-commission` and sale adjustments.
- [x] 10. `docs/api.md` (sales routes, partner fields and 422 rules, sale report, adjustments, the `paid` snapshot) and `prd.md` (commission rules, data model) are updated.

Review: an independent reviewer found no critical or important issues; paid immutability, NULL `partner_id`, the assignment guard, rounding, the report SQL and the migration were all checked. Two minor web findings were fixed: saving a café now refreshes the sale list cache, and switching to a different sale clears "% cho sale", which comes back when the stored sale is chosen again. The other two were accepted:
- Partner PUT replaces the whole record, so a stale tab without the new fields would remove the sale. This is documented, and no café has a sale at deploy time.
- Sale report rows are ordered byte-wise by name, which matches the existing café report.

Notes: `make size` failed only because the web build output's `.vite` folder is owned by another user and cannot be cleared, so the same budget script was run against a build in a scratch directory. The local e2e postgres needed `user: postgres` because of a gosu hang on this host.

<!-- slug: sales-commission -->
