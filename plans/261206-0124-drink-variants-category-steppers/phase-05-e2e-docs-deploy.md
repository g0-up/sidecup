---
phase: 5
title: "E2E, docs, backup and deploy to tiendouong"
status: completed
priority: P1
effort: "0.5d"
dependencies: [1, 2, 3, 4]
---

# Phase 5: E2E, docs, backup and deploy

## Goal

- Prove the flows end to end.
- Update the docs that describe the changed contracts.
- Ship to tiendouong with a rehearsed, reversible migration.

## Requirements

### E2E (`apps/web/e2e`)

- **`fixtures.ts`:** product creation goes through `POST /products` and then `PUT /products/{id}/variants/{t}`. Add `createDrink(name, {cold?, hot?}, categoryIds?)`.
  - Menu items send `cold_price`/`hot_price`.
  - `setAvailable` becomes `setVariantAvailable(id, temperature, available)`.
  - `addToCart(page, name, temperature)` clicks the row's + button by its label.
- **Replace `pairing.spec.ts` with `variants.spec.ts`:**
  - The seller creates a product on Bảng giá: name and category, then the ❄️ and 🔥 cells.
  - The customer, in the same test with a second context, sees two rows, opens the category, adds one Lạnh and one Nóng, sets Ít ngọt on the Nóng line in the cart and orders.
  - The order API response and the seller board show two items with `(lạnh, 500ml…)` and `(nóng, 360ml, ít ngọt)`.
  - A menu override for the hot type changes only the hot unit price.
- **Adapt:**
  - `happy-path`, `unavailable-product` (sell out one type and expect only that line removed), `menus`, `categories` (tile filter and scoped search fallback), `order-history` and `idempotent-double-submit`.
  - Anything that used the old product sheet.
- `make e2e` passes.

### Docs

- **`docs/api.md`:**
  - The `GET /api/t/{token}` payload (`variants`, hidden products without types, the per-type menu price).
  - `POST …/orders` `temperature` and the `PRODUCT_UNAVAILABLE.items` details.
  - The seller product and variant routes, replacing the pairing text.
  - The menu `items` with `cold_price`/`hot_price`.
- **`docs/design.md`:**
  - Replace the Loại-in-sheet paragraph with: the variant rows (colour tokens, sold-out style), the steppers, the home tiles and the scoped search fallback.
  - Cart option editing.
  - The toast text.
  - In "Màn người bán", add the Bảng giá cells (type colours, 44 px cells) and the "Bỏ loại" confirm step.
- **`docs/acceptance-p0.md`:** update P0-2 and P0-3 only where they describe the product sheet or price per product.

### Backup, rehearsal, deploy (tiendouong)

Follow `docs/runbook.md` ("Nhiều khách hàng", "Sao lưu", "Cập nhật phiên bản").

1. **Inventory:** on the live DB (read-only), record:
   - `count(*)` of products;
   - pairs (`group_id IS NOT NULL` grouped by `group_id`);
   - `menu_items`;
   - `product_categories`;
   - orders.
2. **Backup:**
   ```sh
   docker compose -f infra/docker-compose.prod.yml --env-file infra/customers/tiendouong/.env exec -T postgres \
     pg_dump -U sidecup -d sidecup --format=custom > ~/backups/sidecup/sidecup-tiendouong-before-variants-$(date +%Y%m%d-%H%M).dump
   ```
   Then tag the running `api` and `web` images `:before-variants`.
3. **Rehearsal:**
   - Restore the dump into a throwaway local Postgres and run the new API's migrations against it (`make migrate-up` with that DSN).
   - Check:
     - products = old count − number of complete pairs;
     - every survivor of a pair has two variants;
     - no `menu_items`/`product_categories` row points to a deleted id;
     - the categories and menus of the hot partners are present on the survivors.
   - Stop on any mismatch.
4. **Deploy:** outside opening hours, run `make homelab-up CUSTOMER=tiendouong`. The API migrates on start.
5. **Verify live:**
   - `/api/healthz`.
   - The customer page on a phone: tiles, filter, add Lạnh and Nóng, order, then cancel the test order.
   - The seller Bảng giá shows the merged pairs with both cells.
   - An old order opens on the board.
6. **Record** the revision, backup path, counts and verification result in `plan.md` under "Deployed to tiendouong".

## Files

- **Modify:**
  - `apps/web/e2e/fixtures.ts`
  - `apps/web/e2e/{happy-path,unavailable-product,menus,categories,order-history,idempotent-double-submit}.spec.ts` (as needed)
  - `docs/api.md`, `docs/design.md`, `docs/acceptance-p0.md`
  - `plans/261206-0124-drink-variants-category-steppers/plan.md`
- **Create:** `apps/web/e2e/variants.spec.ts`.
- **Delete:** `apps/web/e2e/pairing.spec.ts`.

## Validation

- `make test`, `make lint`, `make build`, `make size` and `make e2e` all pass.
- The rehearsal counts match the expected formula.
- Live verification steps 5.1–5.4 pass.

## Risks

- **The migration fails on live data the rehearsal did not have:** the rehearsal uses the live dump itself, so the data is identical. The API refuses to start on a failed migration, and the transaction leaves the schema unchanged.
- **Open customer pages:** deploying outside opening hours avoids most of it. Any open page shows the load error with "Thử lại", which reloads.

## Rollback

Stop the API, restore the dump (`pg_restore --clean --if-exists`) and start the `:before-variants` images. Do not use the down migration in production.

## Progress (2026-12-06)

- Done: e2e fixtures and specs (`variants.spec.ts` added, `pairing.spec.ts` removed), `docs/api.md`, `docs/design.md`, `docs/acceptance-p0.md`, and a `000010_product_variants` section in `docs/runbook.md`.
- Gates: `make test` (web 231/231, Go unit), Go integration tests, `make lint`, `make build`, and the size check (menu 114.2/120 KB) pass. `make e2e` passes 16/16 on chromium. WebKit cannot start on this host because system libraries are missing (libicu74, libxml2, libevent). That is an environment gap, not a code failure.
- 2026-12-07: deployed to tiendouong after the owner approved it. Inventory, backup, `:before-variants` tags, rehearsal and live checks are recorded in `plan.md`. The phone walk-through is left to the owner.
