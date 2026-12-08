---
title: "Sale commission: built and verified, deploy pending"
date: 2026-12-08
summary: "Salespeople with per-café sale commission snapshotted at paid; all local checks pass, tiendouong deploy awaits the owner's go-ahead."
---

# Sale commission: built and verified, deploy pending

## What happened

The sales-commission plan (`plans/261208-1442-sales-commission/`) went through phases 1–6 in one auto run. Here is what was built:
- Migration `000011_sales`.
- A `sales` API under `/api/seller/sales`.
- Sale assignment in the café form.
- A sale snapshot on the order at `paid`.
- A report by sale with a per-café breakdown.
- Adjustments that can target a sale.
- A Sale page, a "Theo sale" view in Reports, MSW mocks, e2e tests and docs.

Results:
- `make test` (Go unit and integration, 253 web tests), `make lint`, `make build`, the size budget (115/120 KB) and chromium e2e (18/18) all pass.
- An independent review found no critical or important issues.

## Decisions

- Sale commission is snapshotted in `orders.Writer` at the `paid` transition, and only when the café's sale is active. Its rounding is the same as `orders.Commission`. Paid orders are never recomputed.
- `adjustments.partner_id` is now nullable, with `CHECK (num_nonnulls(partner_id, sale_id) = 1)`. The café commission SQL drops the NULL group through its join on `partner_id`, and the adjustment list uses a LEFT JOIN.
- The deactivation guard works per café. A café whose sale is active cannot be turned off, but removing the sale in the same save is allowed. A sale cannot be newly linked to an inactive café. `LockSale ... FOR SHARE` serialises this with turning a sale on or off.
- Review fixes:
  - Saving a café now invalidates `salesKey`.
  - Switching the picker to a different sale clears "% cho sale", and choosing the stored sale again restores it.
- Accepted as is:
  - Partner PUT stays full-replace (documented).
  - Report rows keep byte-wise name ordering, the same as the café report.

## Gotchas

- On this host, `postgres:16-alpine` hangs in gosu at 99% CPU under the local compose. A scratch override `services.postgres.user: postgres` fixes it.
- The web build output's `.vite` folder belongs to another user, so `make size` fails with EACCES. The budget script was run against a build in a scratch directory instead.
- There is no `psql` on the host. Leave `E2E_DATABASE_URL` unset so the e2e `sql()` falls back to `docker compose exec`.

## Next steps

- When the owner approves:
  - Commit.
  - Back up the tiendouong DB and tag the current images `:before-sales`.
  - Run `make homelab-up CUSTOMER=tiendouong`.
  - Check health, check `GET /api/seller/sales`, and check that the bundle contains "Theo sale".
- Then close phase 6.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
