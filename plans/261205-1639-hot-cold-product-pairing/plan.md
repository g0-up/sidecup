---
title: "Pair a cold and a hot product into one customer choice"
description: "The seller pairs one cold product with one hot product; the customer sees one card and picks Lạnh/Nóng in the sheet, and each choice orders its own product. Option buttons get a temperature-coloured highlight and the customer page gets a visible add-to-cart toast."
status: in-progress
priority: P1
effort: 2.5d
branch: master
tags: [backend, frontend, api, database, migration]
blockedBy: []
blocks: []
created: 2026-12-05
---

# Hot/cold product pairing

Status: in-progress (integration + e2e verification pending) · Branch: master · Mode: auto → fast (scouted in brainstorm) · Scope: HOLD

Inputs: [brainstorm](../reports/brainstorm-261205-2326-hot-cold-product-pairing.md) and [`mockup-hot-cold-choice.html`](../../mockup-hot-cold-choice.html). Follows the completed plan [`261205-2217-product-temperature-categories`](../261205-2217-product-temperature-categories/plan.md).

## Contract

- **Outcome:**
  - In the product form the seller pairs one Lạnh product with one Nóng product. The seller still manages two products with their own price, volume, image, categories, menus and availability.
  - The customer sees the pair as **one card**. The sheet offers "❄️ Lạnh · 500ml" / "🔥 Nóng · 360ml"; the chosen option decides price, sweetness, ice and the `product_id` that goes into the cart.
  - Unpaired products, and pairs where the partner's menu has only one of the two, look exactly as today.
- **User decisions:**
  - From the brainstorm (2026-12-05):
    - Two separate products for the seller, one card with a choice for the customer.
    - Only a product that has both temperatures shows the choice.
    - Lạnh is preselected.
    - Paired products need not share a name.
  - From plan validation (2026-12-05):
    - **Visible toast:** after an add, a toast at the top of the customer page reads "Đã thêm 1 Cacao bạc hà (nóng · 360ml)". The screen-reader announcement gains the same temperature and volume.
    - **Highlight scope:** the text-colour highlight applies to **Loại, Độ ngọt and Đá**, for every product (paired or not). This replaces the brainstorm default (Loại only) and removes the brainstorm non-goal "restyle Độ ngọt/Đá".
    - **Highlight colour:** all three groups use the colour of the selected product's temperature: Lạnh `#1d4ed8` on `#eef3ff`, Nóng `#c2410c` on `#fff3ec`. Switching Loại recolours the whole sheet.
    - **Omitted field:** an omitted `paired_product_id` keeps the pair, `null` unpairs, and an id pairs. This matches `menu_ids`/`category_ids`. The seller form always sends the field.
- **Constraints:**
  - The order API, `MergeLines`, the `orders.items` snapshot, the Zalo message, the seller board and reports do not change. Cart line keys stay (product, sweet, ice).
  - Migration `000009` only adds `products.group_id` and a partial unique index. It moves no data. Back up each customer DB before deploy; the API runs `migrate up` on start.
  - A pair is exactly one `cold` and one `hot` product. A product belongs to at most one pair.
  - The customer payload and `menu.updated` only gain a field, so old clients keep working.
  - Every pair or unpair goes out as `menu.updated` (`BroadcastAll`), like other product changes.
  - Highlight colours meet AA contrast (`docs/design.md`). Measured: `#1d4ed8` on `#eef3ff` 6.03:1, `#c2410c` on `#fff3ec` 4.76:1. Unselected text stays `--foreground` on white.
  - Seller UI rules from `docs/design.md` apply: 44 px targets, Vietnamese copy, no horizontal scroll.
- **Non-goals:**
  - Auto-pairing by name.
  - Sizes or a third variant.
  - Merging the two products' data.
  - Changing order, Zalo, report or CSV formats.
  - Remembering the customer's last Loại choice (every open preselects Lạnh).
  - Adding `sonner` to the customer bundle (the toast is a small local element).
- **Acceptance:**
  1. **Pair:** the seller pairs "Cacao bạc hà" Lạnh 500ml with "Cacao bạc hà" Nóng 360ml. The customer sees one card with the sub-line "❄️ 500ml · 🔥 360ml". Opening it shows Lạnh preselected and highlighted in blue, next to "🔥 Nóng · 360ml".
  2. **Order both:** choose Nóng and add one cup, reopen and add one Lạnh cup, then order. The order has two items, one with `temperature: hot, volume_ml: 360` and one with `cold, 500`. The seller board and the Zalo summary show "(nóng, 360ml…)" and "(lạnh, 500ml…)". `POST` order is unchanged.
  3. **Single:** an unpaired product, or a pair where the menu holds only one member, shows as a single product with no Loại choice.
  4. **Sold out:**
     - A sold-out option is disabled, has a dashed border and strikethrough, and reads "Hết". If Lạnh is sold out, Nóng is preselected.
     - When both are sold out, the card is dimmed, reads "Hết món" and cannot be opened.
     - The card price is "từ <lowest available price>" when the available prices differ, and one price otherwise.
  5. **Validation:**
     - These return `422 fields.paired_product_id`:
       - pairing with the same temperature;
       - pairing with a product that is already paired with another;
       - pairing with an unknown id;
       - pairing with itself;
       - an invalid uuid.
     - Changing the temperature of a product while keeping its pair returns `422 fields.temperature`.
     - The unique index rejects two products of one temperature in one group.
  6. **Unpair:** the cards split on the open customer page via `menu.updated`. Lines already in the cart still order.
  7. **Categories and search:** a pair whose members are in two categories shows one card in each section. Typing "cacao" returns exactly one card for the pair.
  8. **Migration:** `000009` round-trips. Every existing product has `group_id NULL`, so the customer page renders as before.
  9. **UI details:**
     - The sheet title is the card name. The description is the selected badge plus "<price> / ly". The add button shows the selected price × quantity.
     - Each Loại option shows its price when the two prices differ.
     - Cart lines of paired products show the temperature text in its colour.
     - The visible toast hides after 3 s.
     - In the seller product row: "Ghép với: <name> (<nóng|lạnh>)".
  10. **Checks:** `make test`, `make lint`, web `typecheck`/`test`/`build`, `make size` and `make e2e` pass. Unit tests cover `groupProducts` for cases 1, 3, 4 and 7. A new e2e spec covers cases 1–2.

## Phases

| # | Phase | Status | Depends on |
|---|-------|--------|-----------|
| 1 | [DB migration, model, fixtures](phase-01-db-migration.md) | in-progress | — |
| 2 | [API: pairing, seller view, customer group_id](phase-02-api.md) | in-progress | 1 |
| 3 | [Web: customer card and sheet, toast, seller pairing](phase-03-web.md) | completed | 2 (contract only; builds against MSW) |
| 4 | [E2E and docs](phase-04-e2e-docs.md) | in-progress | 2, 3 |

## Data model

```text
products.group_id uuid NULL
CREATE UNIQUE INDEX products_group_temperature_key
  ON products (group_id, temperature) WHERE group_id IS NOT NULL
```

A group always has exactly two rows. Unpairing nulls both rows, so a group of one never persists.

## Flow

```text
Seller PUT/POST product {…, paired_product_id?}
  ─▶ tx: lock self + target + old partner (id order) ─▶ validate ─▶ set/clear group_id on both
  ─▶ BroadcastAll ─▶ menu.updated {products[+group_id], categories, ordering}
Customer GET /api/t/:token ─▶ VisibleProducts (+p.group_id) ─▶ catalogViews (+group_id)
Web: products ─▶ groupProducts() ─▶ cards ─▶ search / groupByCategory ─▶ ProductList
     card tap ─▶ ProductSheet(card) ─▶ Loại picks variant ─▶ CartLine{productId: variant.id}
POST order: unchanged (per product_id)
```

## Touchpoints

- **API:**
  - Migrations: `migrations/000009_product_pairs.{up,down}.sql`.
  - DB tests: `internal/platform/db/db_integration_test.go`.
  - Fixtures: `internal/platform/db/testdb/fixtures.go`.
  - Products: `internal/features/products/{model,dto,dto_test,service,repository}.go`.
  - Customer menu: `internal/features/menu/{service,repository}.go`. `broadcaster.go` needs no edit because it reuses `catalogViews`.
  - Integration tests: new `internal/app/pairing_integration_test.go`.
- **Web:**
  - Theme: `src/index.css` (temperature tokens).
  - Customer menu: `src/features/customer-menu/{api.ts, search.ts, search.test.ts, page.tsx, page.test.tsx}`.
  - New pure module: `src/features/customer-menu/product-groups.ts` (+ test).
  - Customer components: `components/{menu-browser,product-list,product-sheet,cart-sheet}.tsx`, plus a new `components/added-toast.tsx`.
  - Seller products: `src/features/admin-products/{api.ts, page.tsx, page.test.tsx, components/product-form.tsx, components/product-row.tsx}`.
  - Mocks: `src/mocks/{admin-handlers,db,customer-handlers}.ts`.
- **E2E/docs:**
  - E2E: `apps/web/e2e/fixtures.ts` and new `apps/web/e2e/pairing.spec.ts`.
  - Docs: `docs/api.md`, `docs/runbook.md` (000009 release note), `docs/acceptance-p0.md`, `docs/design.md` (choice colours, toast), `prd.md` (menu line).

## Risks

- **Concurrent pairing:** two seller tabs pairing crossed products could deadlock. Lock all touched rows in id order at the start of the transaction, before the product `UPDATE`. Map a racing unique-index violation to `422 fields.paired_product_id`.
- **Card name differs from product name:** the card shows the first product by (sort, name). The kitchen still sees each product's own name through the snapshot. Accepted in the brainstorm.
- **Preselected Lạnh:** a customer may skip the choice. The coloured highlight, the ml label, the toast and the coloured temperature in the cart reduce this.
- **Web complexity:** grouping now comes before search, categories and card rendering. Keep it in one pure, tested module (`product-groups.ts`).
- **Choice restyle reaches every product:** existing tests and e2e locate options by `aria-pressed` and their labels, which stay unchanged. Only classes change.
- **Bundle size:** `make size` guards the customer bundle. The toast is a local component, not `sonner`.

## Rollback

Restore the pre-deploy `pg_dump` and redeploy the previous images, tagged `:before-pairing`. `000009` down drops the index and the column. Only the pairs are lost; products, orders and categories are untouched. Old code ignores `group_id`.

## Validation Log

### Decisions confirmed with the user (2026-12-05)

| Question | Answer | Propagated to |
|---|---|---|
| Visible toast from the mockup, or extend only the sr-only announcement? | Visible toast, and the announcement also gains temperature and volume | Contract, phase 3 (toast section, tests), phase 4 (e2e step 5, design.md) |
| Highlight scope | Loại, Độ ngọt and Đá for every product. This overrides the brainstorm default and drops the "restyle Độ ngọt/Đá" non-goal | Contract (decisions, non-goals), phase 3 (Choice restyle), phase 4 (design.md) |
| Colour for Độ ngọt/Đá | The selected product's temperature colour (blue for Lạnh, orange-red for Nóng) | Contract, phase 3 (`tone` prop, tokens) |
| Omitted `paired_product_id` | Keep the pair; `null` unpairs; an id pairs; the form always sends the field | Contract, phase 2 (`OptionalUUID`), phase 3 (`ProductInput`), phase 4 (api.md) |

### Verification Results

- Claims checked: 18 · Verified: 12 · Corrected: 6 · Tier: Standard
- **Verified:**
  - Latest migration is `000008`: `apps/api/migrations/`.
  - `VisibleProducts` scans into `[]products.Product` and orders by `p.sort, p.name`: `menu/repository.go:65-73`.
  - `catalogViews` is shared by `GET` (`menu/service.go:124`) and the broadcaster (`menu/broadcaster.go:102`).
  - `Create`/`Update` run in `db.WithTx` and call `BroadcastAll` after commit: `products/service.go:57-110`.
  - `BindJSON` uses `DisallowUnknownFields` and maps `UnmarshalTypeError` with a field to `apperr.Field(…, "Sai kiểu dữ liệu")`: `platform/httpx/bind.go:46-60`.
  - `isPgError(err, code, constraint)`: `menus/service.go:238`.
  - `TestPartnerMenuSwitchAndMenuSavePushToCustomer` exists to copy for the WebSocket test: `app/menus_integration_test.go:187`.
  - `ProductSheet`/`Choice` use `aria-pressed` and an invisible placeholder layer: `customer-menu/components/product-sheet.tsx`.
  - The customer page has a sr-only `role="status"` and a 3 s `ANNOUNCE_MS`, with no `Toaster`. `Toaster` is mounted only in `app/seller-layout.tsx:48`.
  - `search.ts` already exports `ProductGroup` for category sections.
  - Product form `FIELDS` with `applyServerErrors`, and `productsKey` invalidation on save: `admin-products/components/product-form.tsx`.
  - `make size` and `make e2e` targets exist (`Makefile`). Contrast ratios were computed with the WCAG formula: 6.03, 4.76, and 4.77 for `--destructive` on white.
- **Corrected in the phase files:**
  - `TestMigrateRoundTrip` asserts version `8`; phase 1 now updates it to `9`.
  - `lockMenus` uses `FOR KEY SHARE` without an order; phase 2 now specifies its own `FOR UPDATE … ORDER BY id` query.
  - `autoUpdateTime` does not cover raw SQL; phase 2 sets `updated_at = now()` explicitly.
  - `products/dto_test.go` does not exist yet; it is now listed as new.
  - `shared/ui/select.tsx` is Radix; phase 3 now uses a native `<select>`.
  - The e2e `table` fixture is per test (`e2e/fixtures.ts:165`); the cleanup step was removed.
  - `index.css` has no `.dark` colour block; dark values were dropped.

### Whole-Plan Consistency Sweep

- The non-goal "restyle Độ ngọt/Đá" is removed everywhere, and the restyle is in phase 3 and in the phase 4 design.md update.
- The tri-state semantics read the same in the contract, phase 2, phase 3 (`ProductInput` always sends the field) and phase 4 (api.md).
- The error table in phase 2 matches the plan's acceptance case 5 and the MSW rules in phase 3.
- Every test named in phase 4's acceptance-doc rows is created in phase 2 or phase 3.

### Delivery (2026-12-06)

- **Verified here:**
  - API: `go build`, `go vet` (also `-tags integration` for `app` and `db`), `go test -race ./...`, `golangci-lint`.
  - Web: `pnpm typecheck`, `pnpm lint`, `pnpm vitest run` (35 files, 233 tests).
  - Size budget: `/t/:token` 113.1 KB, `/o/:id` 104.5 KB, budget 120 KB. `pnpm build` cannot write the web build output's `.vite` cache (EACCES, owned by another user), so the build and `scripts/check-size.mjs` ran on an output directory outside the repo.
- **Not run:**
  - The integration suite (`make test`) and `make e2e`, including `e2e/pairing.spec.ts`. Docker/Postgres does not start on this machine.
  - Acceptance cases 5, 8 and the API side of 1, 2 and 6 rely on those runs.
- **Code review:** [reports/code-review.md](reports/code-review.md).
  - Fixed:
    - Changing the temperature together with unpairing or re-pairing hit `products_group_temperature_key` and returned 500. The old pair is now released before the temperature is written.
    - The lock query missed a partner paired concurrently. It now locks again when the product has a group but its partner is missing.
    - The open sheet now follows `menu.updated`.
    - The pair select keeps the current partner when the product list fails to load.
    - The locked "Hết" label's contrast is noted in the docs.
    - The DB group test now asserts that the uniqueness rule applies per group.
  - Kept: the form always sends `paired_product_id` (accepted decision). The MSW mock reports a malformed id as "Món ghép không tồn tại" because mock ids are not uuids.


### Deployed to tiendouong (2026-12-06 00:27 +07)

- **Revision:** `588d0e4`, via `make homelab-up CUSTOMER=tiendouong`.
- **Migration:** at version 9, not dirty. `products_group_temperature_key` exists and all 29 products are unpaired.
- **Health:**
  - The API health endpoint returns 200.
  - The web page returns 200.
  - The served seller chunk contains the pairing select.
- **Backup:** `~/backups/sidecup/sidecup-tiendouong-before-pairing-20261206-0026.dump`. Rollback images are tagged `:before-pairing`.
- **Rollback:** follow the 000009 runbook note: restore the dump, re-tag the images, then run `up -d --no-build`.
- **Still to do:** the seller pairs the Cacao products in the product form.

### Choice styling aligned with the mockup (2026-12-06)

The user asked for the selection UI to match `mockup-hot-cold-choice.html`. This replaces the earlier "Highlight scope" and "Colour for Độ ngọt/Đá" decisions:

- **Độ ngọt and Đá:** a selected option keeps the navy style (`bg-primary`, white text, check). It no longer follows the temperature colour.
- **Loại:** the selected option has a 2px border in the temperature colour and bold text.
- **Cart line of a paired product:** the whole badge ("Nóng · 360ml") is coloured and semibold, not just the temperature word.

`docs/design.md` is updated to match.


Deployed to tiendouong on 2026-12-06 at 00:41 +07 (`78d7b73`, web only, no migration).

- **Health:** the health endpoint and the web root both return 200.
- **Check:** the served customer chunk contains the new sheet classes.
- **Rollback:** the images are tagged `:before-choice-style`.
