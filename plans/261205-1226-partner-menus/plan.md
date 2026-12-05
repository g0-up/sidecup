---
title: "Multiple menus per partner with menu duplication"
description: "Replace per-partner hidden products with named menus (subset of the catalog with optional per-menu prices), assign exactly one menu to each partner, and let the seller duplicate a menu."
status: completed
priority: P1
effort: 3d
branch: master
tags: [backend, frontend, api, database, migration]
blockedBy: []
blocks: []
created: 2026-12-05
---

# Multiple menus per partner, with duplication

Status: completed · Branch: master · Mode: auto (fast) · Scope: HOLD

## Contract

- **Outcome:** The seller manages several named menus under a new "Menu" screen. A menu is a set of catalog products, each with an optional menu price that overrides the catalog price. Every partner (quán) uses exactly one menu. A customer who scans a table QR sees only the products of that partner's menu, at the menu price, and the order is charged that price. The seller can duplicate a menu under a new name.
- **User decisions (2026-12-05):**
  - **Price per menu:** a menu item has an optional price; empty means the catalog price. Changing the catalog price flows to every menu item without an override.
  - **One menu per partner.** Several partners may share one menu.
  - **New products join no menu automatically.** The product form has menu checkboxes, unchecked by default for a new product.
  - **The menu screen is for the seller.** It lists the whole catalog with a checkbox and a price input per product, so products are added in place.
  - **"Hết món" stays global.** A sold-out product can be in a menu; the customer sees it greyed out with "Hết món" and cannot order it (current behaviour, unchanged).
  - **Duplicate:** a name dialog prefilled "`<tên>` (bản sao)"; copies items and price overrides, not partner assignments; one transaction; the new menu opens for editing.
- **Constraints:**
  - The hidden-products mechanism (`partner_hidden_products`, `hidden_product_ids`, `HiddenProductsPicker`) is removed, not kept alongside.
  - Migration must preserve what each existing partner shows today: same product set, catalog prices.
  - Menu names are unique, case-insensitive, trimmed, non-empty, ≤ 100 chars.
  - A menu used by any partner cannot be deleted (`409 MENU_IN_USE`).
  - `menu.VisibleProducts(ctx, tx, partnerID)` keeps its signature, so `orders` and the broadcaster need no structural change; the customer menu payload shape is unchanged and the customer route needs no web change.
  - Seller admin routes live under `/api/seller` (not `/api/admin`).
  - Seller UI rules from `docs/design.md` apply (44 px targets, stacked tables under `sm`, Vietnamese copy).
  - Back up each customer DB before deploying: the API runs `migrate up` on start (`docs/runbook.md`).
- **Non-goals:** time-based menus; several menus per partner; per-menu sort order; per-menu sold-out; report changes; a catalog-wide price editor inside the menu screen.
- **Acceptance:**
  1. After `migrate up` on a DB with partners and hidden products, every partner has a `menu_id`; each partner's customer menu lists exactly the products it listed before, at the same prices. Partners with no hidden products share "Menu chung" (which holds every product); partners with the same hidden set share one menu named after a partner. `partner_hidden_products` no longer exists. A fresh DB gets an empty "Menu chung".
  2. `GET/POST /api/seller/menus`, `GET/PUT/DELETE /api/seller/menus/:id`, `POST /api/seller/menus/:id/duplicate` work as in phase 2. Duplicate name or blank name → `422 fields.name`; deleting a menu in use → `409 MENU_IN_USE`.
  3. Partner create/update requires `menu_id` (unknown id → `422 fields.menu_id`); partner view returns `menu_id`; `hidden_product_ids` is gone.
  4. Product create/update accepts optional `menu_ids`; omitted leaves membership unchanged; present sets membership exactly (new memberships get no price override, kept ones keep their override). Product view returns `menu_ids`.
  5. Customer `GET /api/t/:token` shows only the partner's menu products with `COALESCE(menu price, catalog price)`; `POST /api/t/:token/orders` stores that unit price; a product outside the menu is rejected as today.
  6. Saving a menu, changing a partner's menu, or changing a product's menus pushes `menu.updated` to open customer pages.
  7. Duplicating copies items and overrides exactly; edits to either menu do not affect the other; duplicating an empty menu yields an empty menu; no partner is attached to the copy.
  8. Web: nav "Menu" between "Món" and "Quán"; menu list (name, số món, số quán, Sửa, Nhân bản, Xoá); menu detail (name + catalog table with checkbox, catalog price, menu price input, "Hết món" badge); duplicate dialog; partner form menu select; partner detail shows the menu name linking to it; product form menu checkboxes.
  9. `make test`, `make lint`, web `typecheck`/`test`/`build`, and `make e2e` (including the new `menus.spec.ts`) pass.

## Phases

| # | Phase | Status | Depends on |
|---|-------|--------|-----------|
| 1 | [DB migration, models, test fixtures](phase-01-db-migration.md) | completed | — |
| 2 | [API: menus feature, partner menu, product menus, customer pricing](phase-02-api-menus.md) | completed | 1 |
| 3 | [Web: Menu screen, duplicate dialog, partner and product forms](phase-03-web-admin-menus.md) | completed | 2 (contract only; builds against MSW) |
| 4 | [E2E and docs](phase-04-e2e-docs.md) | completed | 2, 3 |

## Data model

```text
menus       (id uuid PK, name text NOT NULL, created_at, updated_at)   UNIQUE (lower(name))
menu_items  (menu_id → menus ON DELETE CASCADE, product_id → products,
             price bigint NULL CHECK (price IS NULL OR price >= 0), PK (menu_id, product_id))
partners.menu_id uuid NOT NULL → menus
DROP partner_hidden_products
```

## Flow

```text
Customer GET /api/t/:token ─▶ menu.LoadTable ─▶ VisibleProducts(partnerID)
   SELECT p.*, COALESCE(mi.price, p.price) AS price
   FROM products p JOIN menu_items mi ON mi.product_id = p.id
   JOIN partners pa ON pa.menu_id = mi.menu_id WHERE pa.id = ?  ORDER BY p.sort, p.name
POST order ─▶ same VisibleProducts ─▶ Priced{Price: effective price} ─▶ items snapshot
Seller saves menu / partner / product ─▶ Broadcaster ─▶ menu.updated to open customer pages
```

## Touchpoints

- API: `migrations/000007_menus.{up,down}.sql`; `internal/platform/db/{migrate.go, db_integration_test.go}`; `internal/platform/db/testdb/{fixtures.go, testdb.go}`; new `internal/features/menus/`; `internal/features/menu/repository.go`; `internal/features/partners/{model,dto,repository,service}.go`; `internal/features/products/{dto,service}.go`; `internal/app/router.go`; `internal/app/*_integration_test.go`; `cmd/api/seed.go`.
- Web: new `src/features/admin-menus/`; `src/app/seller-layout.tsx`, `src/app/routes/seller.tsx`; `src/features/admin-partners/{api.ts, components/partner-form.tsx, components/partner-form.test.tsx, pages/detail.tsx}`, delete `components/hidden-products-picker.tsx`; `src/features/admin-products/{api.ts, components/product-form.tsx, page.test.tsx}`; `src/mocks/admin-handlers.ts` (customer mocks in `db.ts`/`customer-handlers.ts` do not model partners and stay unchanged).
- E2E/docs: `apps/web/e2e/fixtures.ts`, new `apps/web/e2e/menus.spec.ts`; `docs/api.md`, `docs/acceptance-p0.md`, `prd.md` (P0-2 line), `docs/runbook.md` (release note for 000007).

## Risks

- **Data migration correctness:** grouping hidden sets and naming menus in SQL. Name collisions (two partners with the same name and different hidden sets, or a partner whose derived name equals "Menu chung") must be suffixed " (2)", " (3)". Covered by a migration test that starts at version 6 with seeded data.
- **Down migration is lossy:** it rebuilds `partner_hidden_products` as "catalog minus menu items" and drops price overrides. `migrate down` in this repo goes to 0 anyway; rollback is restore-from-backup (runbook).
- **Test fixture churn:** `testdb.SeedPartner` must now attach a menu, and products are visible only once added to it. Every integration test that expects a seeded product on a partner menu needs `testdb.ShowProduct` (13 SeedPartner/SeedProduct call sites across 5 test files).
- **API contract break:** `hidden_product_ids` is removed and `menu_id` becomes required. Web and API ship together in one stack per customer, so no compatibility window is needed; E2E fixtures change in the same commit series.
- **Broadcast fan-out:** menu saves use `BroadcastAll`; with one stack per customer and few open pages this is cheap.

## Rollback

Restore the pre-deploy `pg_dump` and redeploy the previous image (runbook "lùi phiên bản"). Do not rely on `000007` down in production: it drops price overrides and menu names.

## Validation Log

### Decisions confirmed with the user (2026-12-05)

- Per-menu price override; one menu per partner; new products join no menu; whole catalog with checkbox and price on the menu screen; sold-out stays global and visible-but-unorderable; duplicate via name dialog, items + overrides only.

### Verification Results

- Claims checked: 14 · Verified: 14 · Failed: 0 · Unverified: 0 · Tier: Standard
- `partner_hidden_products` schema: `apps/api/migrations/000001_init.up.sql:31-35`; last migration is `000006`.
- `VisibleProducts(ctx, tx, partnerID)`: `apps/api/internal/features/menu/repository.go:64`; used by `LoadTable` (line 58) and `broadcaster.go` `broadcast`.
- Orders build `Priced` from `table.Products` `p.Price`: `apps/api/internal/features/orders/service.go:129-131`.
- Partner hidden handling: `partners/service.go` (`checkProducts`, `apply`, `ReplaceHidden`), `partners/dto.go:16,38`, `partners/repository.go` `HiddenByPartner`.
- Products broadcast `BroadcastAll` on create/update/availability: `products/service.go`.
- Seller routes registered on `/api/seller`: `internal/app/router.go` (`seller := api.Group("/seller", sellerAuth)`).
- Test helpers `SeedPartner`, `SeedProduct`, `HideProduct`: `internal/platform/db/testdb/fixtures.go:21,48,61`; `HideProduct` used in `internal/app/harness_integration_test.go:219`; `hidden_product_ids` asserted in `internal/app/admin_integration_test.go:75-108`.
- `TestModelsMatchSchema`, `TestSchemaHasNoTriggersOrFunctions`, `TestMigrateRoundTrip`: `internal/platform/db/db_integration_test.go`.
- `db.Migrate(url, dir)` has no target-version form: `internal/platform/db/migrate.go:25`.
- Seed inserts products and "Quán test" without hidden products: `cmd/api/seed.go`.
- Web: `hidden_product_ids` in `admin-partners/api.ts`, `components/partner-form.tsx`, `pages/detail.tsx`; nav `src/app/seller-layout.tsx` `NAV`; MSW `src/mocks/admin-handlers.ts:37`.
- E2E `SellerApi.setupTable` creates partner then products via API: `apps/web/e2e/fixtures.ts:30-52`.
- Docs referencing hidden products: `docs/api.md:124`, `docs/acceptance-p0.md:25,101`.
