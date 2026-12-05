---
title: "Hot/cold and volume per product, seller-defined categories, customer search"
description: "Products carry a hot/cold type and an optional volume shown to customers and snapshotted on orders; the seller groups products into categories; the customer menu shows sticky category navigation, grouped sections and diacritic-insensitive search."
status: completed
priority: P1
effort: 3d
branch: master
tags: [backend, frontend, api, database, migration]
blockedBy: []
blocks: []
created: 2026-12-05
---

# Hot/cold, volume, categories and search

Status: completed · Branch: master · Mode: fast (scouted in brainstorm) · Scope: HOLD

## Contract

- **Outcome:**
  - Every product has a type **Lạnh/Nóng** (default Lạnh) and an optional **volume in ml**. A hot product never offers ice.
  - The customer menu shows a badge such as "🔥 Nóng · 360ml" or "❄️ Lạnh · 500ml".
  - Each order line snapshots temperature and volume. The seller board, the customer order page and the Zalo message read "2 Cacao bạc hà (nóng, 360ml, ít ngọt)".
  - The seller manages categories (name, display order) on a "Danh mục" screen and ticks any number of categories per product in the product form.
  - The customer menu has a sticky category bar, product sections per category (a product appears in each of its categories, uncategorised ones under "Khác" at the end), and a search box.
- **User decisions (2026-12-05):**
  - Hot and cold stay **separate products**. The customer does not choose temperature or size.
  - Volume is an **optional integer ml, 1–5000**.
  - Temperature and volume **are written to the order** snapshot.
  - A product can belong to **several categories**. Categories are global, shared by all partners and menus.
  - The customer page has **both the category bar and search**.
- **Constraints:**
  - Migration `000008` only adds columns and tables. Existing products become `cold` with no volume and keep `has_ice`. Old orders, whose `items` JSONB has no new keys, render exactly as today.
  - Order items live in `orders.items` JSONB (`orders/model.go` `OrderItem`), so the order snapshot needs **no schema change**: only two new JSON fields, both omitted when empty.
  - Prices, per-menu prices, cart line keys and `MergeLines` grouping are unchanged.
  - Category names are trimmed, non-empty, ≤ 50 characters, and unique case-insensitively. A category's `sort` is an integer from -10000 to 10000, like product `sort`.
  - Any change to temperature, volume, product categories or a category itself pushes `menu.updated` (`BroadcastAll`), and the payload carries the categories.
  - Search runs client-side over the loaded menu. It ignores diacritics, case and spaces, so "ca cao", "cacao" and "CACAO" all match "Cacao", and "dd" matches "đ". It also matches the badge text, so "nóng" and "nong" find hot products.
  - Seller UI rules from `docs/design.md` apply (44 px targets, Vietnamese copy, stacked tables under `sm`).
  - Back up each customer DB before deploying: the API runs `migrate up` on start.
- **Non-goals:**
  - Customer-chosen temperature or size.
  - Price by volume.
  - Auto-renaming or auto-tagging existing "(nóng)"/"500ml" products.
  - Per-menu or per-partner categories.
  - Drag-and-drop ordering.
  - Category images.
  - Server-side search.
  - Changes to reports or the CSV export.
- **Acceptance:**
  1. Setting a product to Nóng with volume 360 shows "Nóng · 360ml" on the customer menu with no ice choice. The API stores `has_ice=false` for a hot product even if the request sent `true`. An order line for it that sends `ice` gets `422 fields.items[i].ice`.
  2. `volume_ml` of 0, 5001 or a non-integer gets `422 fields.volume_ml`. `null` or omitted is valid and shows no volume. `temperature` other than `hot`/`cold` gets `422 fields.temperature`.
  3. Two products both named "Cacao bạc hà", one hot 360ml and one cold 500ml, ordered together produce two distinct lines on the seller board, the customer order page and the Zalo summary. Editing the product's volume afterwards does not change the placed order.
  4. After `migrate up`, every existing product is `cold` with `volume_ml NULL` and an unchanged `has_ice`, and every old order still renders and summarises as before. A migration test covers this.
  5. `GET/POST /api/seller/categories` and `PUT/DELETE /api/seller/categories/:id` work. A duplicate or blank name gets `422 fields.name`. Deleting a category keeps its products and only removes the link.
  6. Product create/update accepts optional `category_ids`: omitted leaves the links unchanged, present sets them exactly, and an unknown id gets `422 fields.category_ids`. The product view returns `temperature`, `volume_ml` and `category_ids`.
  7. Customer `GET /api/t/:token` and `menu.updated` return per product `temperature`, `volume_ml` and `category_ids`, plus `categories` ordered by `sort, lower(name)` and limited to categories that contain at least one product of that partner's menu.
  8. Web customer menu:
     - The sticky chips scroll to their section, and the active chip follows the scroll position.
     - A product in two categories shows in both sections.
     - Uncategorised products appear under "Khác".
     - Typing "ca cao" lists each matching product once in a flat list; clearing the search restores the sections.
     - With no categories at all, the page shows the flat list as today, with no bar and no "Khác" heading.
  9. Web seller:
     - Nav "Danh mục" sits between "Món" and "Menu".
     - The category list shows name, thứ tự and số món, with add, rename/re-order and delete (with confirmation).
     - The product form has a Loại (Lạnh/Nóng) radio, a Dung tích (ml) input, and category checkboxes. Choosing Nóng unticks and disables "Có đá".
     - The product row shows the badge.
  10. `make test`, `make lint`, web `typecheck`/`test`/`build` and `make e2e` (including a new `categories.spec.ts`) pass.

## Phases

| # | Phase | Status | Depends on |
|---|-------|--------|-----------|
| 1 | [DB migration, models, fixtures](phase-01-db-migration.md) | completed | — |
| 2 | [API: product fields, categories, customer payload, order snapshot](phase-02-api.md) | completed | 1 |
| 3 | [Web: categories screen, product form, customer menu, order labels](phase-03-web.md) | completed | 2 (contract only; builds against MSW) |
| 4 | [E2E and docs](phase-04-e2e-docs.md) | completed | 2, 3 |

## Data model

```text
products.temperature text NOT NULL DEFAULT 'cold' CHECK (temperature IN ('hot','cold'))
products.volume_ml   integer NULL CHECK (volume_ml BETWEEN 1 AND 5000)
categories          (id uuid PK, name text NOT NULL, sort integer NOT NULL DEFAULT 0,
                     created_at, updated_at)                 UNIQUE (lower(name))
product_categories  (product_id → products ON DELETE CASCADE,
                     category_id → categories ON DELETE CASCADE, PK (product_id, category_id))
orders.items JSONB  each line gains optional "temperature" and "volume_ml" (absent on old orders)
```

## Flow

```text
Seller saves product/category ─▶ BroadcastAll ─▶ menu.updated {products, categories, ordering}
Customer GET /api/t/:token ─▶ VisibleProducts (+temperature, volume_ml)
                           ─▶ categoriesFor(products) (+category_ids per product, used categories)
POST order ─▶ VisibleProducts ─▶ Priced{Temperature, VolumeML} ─▶ OrderItem snapshot ─▶ Summary()
Web customer: search empty ? sections by categories (+ "Khác") : flat filtered list
```

## Touchpoints

- **API:**
  - Migrations: `migrations/000008_product_temperature_categories.{up,down}.sql`.
  - DB tests: `internal/platform/db/db_integration_test.go`.
  - Fixtures: `internal/platform/db/testdb/fixtures.go`.
  - New package `internal/features/categories/`.
  - Products: `internal/features/products/{model,dto,service,repository}.go`.
  - Customer menu: `internal/features/menu/{service,repository,broadcaster}.go`.
  - Orders: `internal/features/orders/{model,pricing,pricing_test,service}.go`.
  - Wiring: `internal/app/router.go`.
  - Integration tests: `internal/app/*_integration_test.go`.
  - Seed: `cmd/api/seed.go` (optional sample categories only if seed already builds a demo catalog).
- **Web:**
  - New feature `src/features/admin-categories/`.
  - Seller shell: `src/app/seller-layout.tsx`, `src/app/routes/seller.tsx`.
  - Seller products: `src/features/admin-products/{api.ts, components/product-form.tsx, components/product-row.tsx, page.test.tsx}`.
  - Customer menu: `src/features/customer-menu/{api.ts, page.tsx, page.test.tsx, hooks/use-menu.ts, components/product-list.tsx, components/product-sheet.tsx}`.
  - New customer-menu files: `src/features/customer-menu/components/category-bar.tsx` and `src/features/customer-menu/search.ts` (+ test).
  - Shared: `src/shared/api/orders.ts` (`itemOptions`).
  - New shared helper: `src/shared/lib/product-badge.ts` (badge text reused by customer list, seller row and order labels).
  - Mocks: `src/mocks/{admin-handlers,db,customer-handlers,seller-handlers}.ts`.
- **E2E/docs:**
  - E2E: `apps/web/e2e/fixtures.ts` and new `apps/web/e2e/categories.spec.ts`.
  - Docs: `docs/api.md`, `docs/acceptance-p0.md`, `prd.md` (P0 menu line), and `docs/runbook.md` (release note for 000008 and the post-deploy data check).

## Risks

- **Fixture churn is small:** new columns have defaults and categories are optional, so existing integration tests keep passing. The order snapshot uses `omitempty`, so existing JSON assertions on `items` stay valid.
- **Duplicate display names:** two products may share a name. Everything that shows a line (seller board, customer order, Zalo, cart) must show the badge, or kitchen lines become ambiguous. The cart keys by product id, so it is already safe.
- **Customer page length:** with many categories per product the page grows. Accepted trade-off; search mitigates it.
- **Active-chip tracking:** use `IntersectionObserver` on section headings with a top root margin that equals the sticky header height. jsdom has no `IntersectionObserver`, so guard it and unit-test the click → `scrollIntoView` path only.
- **Broadcast payload size:** categories add a few hundred bytes per `menu.updated`, which is negligible.

## Rollback

Restore the pre-deploy `pg_dump` and redeploy the previous images, which are tagged `:before-categories`. `000008` down drops the new tables and columns. It is safe for old code: orders keep the extra JSON keys, and the old code ignores them.

## Post-deploy (tiendouong)

The seller sets Nóng + 360ml on the three hot Cacao products and sets volumes on the cold ones. Phase 4 adds a read-only runbook query that lists products whose names contain "(nóng)" or "ml", so this can be checked. No automatic data change.

## Validation Log

### Decisions confirmed with the user (2026-12-05)

- Separate hot/cold products with a type label; optional integer ml volume; temperature and volume snapshotted on orders; several global categories per product; category bar plus search.

### Verification Results

- Claims checked: 12 · Verified: 12 · Failed: 0 · Tier: Standard
- `Product` fields: `apps/api/internal/features/products/model.go`. `UpsertReq` with `MenuIDs *[]uuid.UUID` "nil = unchanged" semantics: `products/dto.go`.
- `apply()` sets `HasIce` from the request: `products/service.go`. Update writes columns via `Updates(map…)`, so new columns must be added there.
- `menusByProduct` and `syncMenus`, which serve as the pattern for categories: `products/repository.go`.
- `VisibleProducts` selects an explicit column list: `menu/repository.go:64`. Customer `ProductView`/`UpdatePayload`/`productViews`: `menu/service.go:15-48`. The broadcaster builds `UpdatePayload`: `menu/broadcaster.go:102`.
- `OrderItem` is a JSONB element: `orders/model.go:64-90`. `Priced` is built at `orders/service.go:131`. `MergeLines`/`Summary()` are in `orders/pricing.go`, and `Summary()` feeds `ItemsSummary` (`orders/service.go:382`).
- Latest migration is `000007_menus`: `apps/api/migrations/`. Tests `TestModelsMatchSchema` and `TestMigrateRoundTrip` are in `internal/platform/db/db_integration_test.go`.
- Fixtures `SeedProduct(ProductOpts)`, `ShowProduct`, `SeedMenu`: `internal/platform/db/testdb/fixtures.go`.
- Seller routes are registered on the `seller` group: `internal/app/router.go:125-126`.
- Web: `NAV` in `src/app/seller-layout.tsx:30`; product form zod schema and `FIELDS` in `admin-products/components/product-form.tsx:32-43`; `itemOptions` in `src/shared/api/orders.ts:53`, used by `customer-order/components/order-items.tsx` and `seller-orders/components/order-card.tsx`; `menu.updated` merge in `customer-menu/hooks/use-menu.ts:71-72`.
