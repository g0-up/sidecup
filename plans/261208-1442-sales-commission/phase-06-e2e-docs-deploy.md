---
phase: 6
title: "E2E, docs, review, deploy"
status: pending
priority: P1
effort: "0.75d"
dependencies: [1, 2, 3, 4, 5]
---

# Phase 6: E2E, docs, review, deploy

## Goal

Prove the whole flow in a real browser, document the contract, review, and deploy to tiendouong after a DB backup.

## Files

- Create `apps/web/e2e/sales.spec.ts`; extend `apps/web/e2e/fixtures.ts` with `createSale` and an `assignSale(partnerId, saleId, rate)` helper, and a `saleCommission(saleId)` reader like `commission()`.
- Modify `docs/api.md` (seller table + the `paid` paragraph), `prd.md` (commission rules + data model), `docs/acceptance-p0.md` only if it lists seller screens.
- Update this plan's `plan.md` Results section.

## Requirements

### E2E (`sales.spec.ts`, chromium)

1. Seller creates sale "Sale E2E …" on `/seller/sales` through the UI.
2. Seller opens the fixture café, picks the sale, enters 5 %, saves; the café list shows "Sale E2E … · 5%".
3. In the same form, the active switch is disabled with the note naming the sale.
4. Customer places an order; seller accepts, delivers, marks paid (reuse the happy-path helpers).
5. Reports → Hoa hồng → "Theo sale": the sale row shows 1 order and the rounded 5 % commission; expanding shows the café at 5 %.
6. Seller records an adjustment of -1000 for the sale; "Phải trả" drops by 1000.
7. Seller turns the sale off on `/seller/sales`; the café form now allows turning the café off, and saving succeeds.

Keep existing specs untouched; the shared fixture creates cafés without a sale, which stays valid.

### Docs

- `docs/api.md`: rows for `GET/POST /api/seller/sales`, `GET/PUT /api/seller/sales/{id}`, `GET /api/seller/reports/sale-commission`; partner body gains `sale_id`, `sale_commission_rate` and the 422 rule for turning a café off; adjustments accept `sale_id`; the closing paragraph about `paid` mentions the sale snapshot.
- `prd.md` "Hoa hồng và đối soát": one bullet for sale commission (additive, per-café rate, snapshotted at `paid`, active sale only, own payout period) and one for the two café rules (cannot turn off a café whose sale is active unless the sale is removed in the same save; cannot assign a sale to an inactive café). Data model gets `sales` and the new columns.

### Review

- Run the installed code-review capability on the full diff (schema + API + web). Focus: paid immutability (writer allowlist), adjustments with NULL `partner_id` in every query, the partner PUT full-replace semantics, rounding.

### Deploy to tiendouong (needs the owner's go-ahead at that time)

1. Commit on `master` (conventional commits, no plan ids).
2. Back up Postgres per `docs/runbook.md`, and tag current images `:before-sales` for `api` and `web`.
3. `make homelab-up CUSTOMER=tiendouong`; migration `000011` runs on API start.
4. Checks: `api` and `postgres` healthy; `/api/healthz` 200; `GET /api/seller/sales` returns `{sales:[]}` with a session; the web bundle contains "Theo sale".
5. Rollback: restore the backup, re-tag `:before-sales` images, `up -d --no-build api web`.

## Tasks

- [x] E2E spec + fixtures; run the full chromium suite on the local compose stack.
- [x] Docs.
- [x] Review and fix findings.
- [x] `make test`, `make lint`, `make build`, `make size`.
- [x] Deploy after approval; record results in `plan.md`.

## Verification

- All of: `make test`, `make lint`, `make build`, `make size`, chromium e2e (existing + `sales.spec.ts`).
- The brainstorm acceptance criteria 1–8 and plan criteria 9–10 ticked in `plan.md`.

## Risk and rollback

- `customer-cancel` / `unconfirmed-prompt` e2e need `psql`; reuse the docker-exec shim from the last plan if missing.
- Deploy rollback as above; the down migration is not used in production.
