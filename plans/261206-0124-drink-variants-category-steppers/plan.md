---
title: "One drink, two serving types: price board for the seller, category steppers for the customer"
description: "Each drink becomes one product with up to two variants (Lạnh/Nóng), each with its own ml, price, availability and ice option. The seller edits every price on one Bảng giá screen. The customer browses a category grid, filters and searches inside a category, and adds a cup with one tap on the variant row; sweetness and ice are edited in the cart."
status: completed
priority: P1
effort: 4d
branch: master
tags: [backend, frontend, api, database, migration]
blockedBy: []
blocks: []
created: 2026-12-06
---

# Drink variants and category steppers (design C)

Status: in-progress · Branch: master · Mode: auto → hard (schema migration with data merge, public payload change) · Scope: HOLD

Inputs: the approved mockup [`mockups/drink-c-category-steppers.html`](../../mockups/drink-c-category-steppers.html), which is the visual and behavioural spec. Designs A and B (`mockups/drink-a-*.html`, `mockups/drink-b-*.html`) were rejected. This plan replaces the pairing model from [`261205-1639-hot-cold-product-pairing`](../261205-1639-hot-cold-product-pairing/plan.md): `group_id`, `paired_product_id` and the paired-card sheet go away.

## Contract

- **Outcome:**
  - **Seller:** a drink is **one product** with one or two serving types (Lạnh, Nóng).
    - Each type has its own ml, price and Đang bán/Hết state. A cold type also says whether the customer picks ice.
    - The **Bảng giá** screen replaces the product list. It groups products by category, plus a "Chưa có danh mục" group. Each row has two cells, ❄️ and 🔥.
      - A filled cell shows price · ml and a Đang bán/Hết switch.
      - An empty cell reads "+ Thêm lạnh" / "+ Thêm nóng".
      - Tapping a cell opens a sheet with ml, Giá, "Khách chọn lượng đá" (cold only), Lưu and Bỏ loại.
    - The "+ Món mới" row takes only a name and a category.
    - "Chi tiết ›" opens the full form: name, image, categories, Độ ngọt and menus.
  - **Customer** (phone only):
    - **Home:** a search box over every product (diacritic-insensitive, also matching "lạnh"/"nóng") and a grid of category tiles with counts, plus "Tất cả món".
    - **Category view:** tapping a tile opens a list **filtered** to that category. It has "‹ Danh mục", category chips and a search scoped to the category. When the scoped search finds nothing it offers "Có N món ở danh mục khác · Tìm trong tất cả".
    - **Product rows:** each product shows one coloured row per type ("❄️ Lạnh · 500ml  25k  − n +"). **+** adds one cup with sweetness and ice at the default; − removes the last cup of that type.
    - **Cart:** sweetness and ice are edited per line, "Tách 1 ly để chọn khác" splits one cup off a line, and identical lines merge.
    - A product with no type is hidden.
- **User decisions (2026-12-06):**
  - Design C chosen over A and B.
  - **Per-menu price per type:** a menu can override the Lạnh price and the Nóng price separately. Empty means the type's base price.
  - **Automatic merge:** every `group_id` pair becomes one product with two types.
    - Name and image come from the cold product; the image falls back to the hot one when the cold one has none.
    - Categories and menus are the union of both.
    - Single products become one-type products. `group_id` is dropped. Old orders are untouched.
  - **Bảng giá replaces the product list** at `/seller/products`.
- **Defaults chosen during planning (not yet confirmed by the user, flagged in the handoff):**
  - A product created from "+ Món mới" is added to **every existing menu**, so it shows to customers as soon as it has a type. The seller can narrow this in Chi tiết.
  - A product in several categories appears under each of them on Bảng giá.
  - The cart's ice choices keep the current API values and labels: `none` "Không đá", `less` "Ít đá", `normal` "Đá bình thường". The mockup's Ít/Vừa/Nhiều are not adopted, because they would change the order enum and the Zalo text.
  - "Bỏ loại" asks for confirmation inside the sheet (`docs/design.md` danger rule).
- **Constraints:**
  - Go API (gin, gorm, Postgres, embedded migrations without triggers or functions) and React/TS web (Vite, Tailwind, react-query, zod, RHF). Keep the existing tokens (`--temp-cold`, `--temp-hot`, `--gradient-accent`), 44 px customer targets and the 120 KB customer JS budget (`make size`).
  - Order lines keep snapshotting `temperature`, `volume_ml` and `unit_price`. The `orders.items` JSON shape, the seller board, the Zalo summary and reports do not change. Old orders keep their old `product_id`s; nothing joins them to `products`.
  - Migration `000010` moves data. **Back up the tiendouong DB first and rehearse the migration on a restored copy.** The API runs `migrate up` on start.
  - This is a breaking change to the customer payload and `menu.updated`. A page opened before the deploy must reload. An order from an old client without `temperature` still works when the product has exactly one type.
  - Every write to a product, type or menu price broadcasts `menu.updated` (`BroadcastAll`).
  - Vietnamese copy; no code comment, test name or commit mentions plan or phase numbers.
- **Non-goals:**
  - Shop-wide standard cup sizes (design B).
  - Sizes or types other than Lạnh/Nóng.
  - Changing payment, notifications, the order JSON, reports or CSV.
  - Deleting products (not supported today).
  - Per-menu membership of a single type (a menu holds products, not types).
- **Acceptance:**
  1. **Seller creates a two-type drink from Bảng giá alone:**
     - Enter a name and category in "+ Món mới", then fill the ❄️ cell (500 ml, 25 000) and the 🔥 cell (360 ml, 22 000).
     - The customer page shows the product with two rows without a reload (`menu.updated`).
  2. **One tap per cup:**
     - Tapping + on "❄️ Lạnh · 500ml" adds one cup (toast "Đã thêm 1 X (lạnh · 500ml)"), and the row stepper shows 1.
     - Tapping + on the Nóng row adds a separate line.
  3. **Filter and search:**
     - Tapping "Cà phê" lists only Cà phê products, and searching "nong" inside it lists only products with a Nóng type.
     - A search that misses inside the category offers "Có N món ở danh mục khác · Tìm trong tất cả", which switches to all products.
  4. **Order snapshot:**
     - Ordering one Lạnh and one Nóng cup of the same product creates two items with `temperature` cold/hot, `volume_ml` 500/360 and `unit_price` from the menu override of that type, or the base price when it is empty.
     - Sweetness and ice edited in the cart are in the order.
  5. **Sold out and hidden:**
     - A type switched to Hết shows struck through with "Hết" and no +.
     - Ordering it returns `409 PRODUCT_UNAVAILABLE`, and the cart drops only that type's lines.
     - A product with no type is not on the customer page.
  6. **Migration on tiendouong:**
     - Every pre-deploy pair is one product with both types, its categories and menus are the union, and the hot partner rows are gone.
     - Single products have one type with the same price, ml and availability.
     - Old orders render as before on the seller board, the order page and reports.
  7. **Gates:** `make test`, `make lint`, `make build`, `make size` and `make e2e` pass.

## Phases

| # | Phase | Status | Effort | Depends on |
|---|-------|--------|--------|------------|
| 1 | [DB migration, models, fixtures, seed](./phase-01-db-migration.md) | completed | 0.5d | — |
| 2 | [API: products and types, customer menu, menus, orders](./phase-02-api.md) | completed | 1d | 1 |
| 3 | [Web seller: Bảng giá, Chi tiết, menu prices](./phase-03-web-seller.md) | completed | 1d | 2 (contract) |
| 4 | [Web customer: category home, filtered list, steppers, cart](./phase-04-web-customer.md) | completed | 1d | 2 (contract) |
| 5 | [E2E, docs, backup and deploy to tiendouong](./phase-05-e2e-docs-deploy.md) | completed | 0.5d | 1–4 |

Phases 3 and 4 touch disjoint feature folders and may run in parallel once the phase 2 DTOs are fixed. Both edit `apps/web/src/mocks/db.ts`: phase 3 owns the seller part and phase 4 the customer part, so merge carefully or run them one after the other.

## API contract (fixed in phase 2, consumed by 3 and 4)

```jsonc
// Variant (seller and customer). Order: cold first, then hot.
{ "temperature": "cold" | "hot", "volume_ml": 500 | null, "price": 25000, "available": true, "has_ice": true }

// GET /api/seller/products → { products: [SellerProduct] }
{ "id", "name", "image_url", "has_sweet", "sort", "menu_ids": [], "category_ids": [], "variants": [Variant] }

// POST /api/seller/products            {name, image_url?, has_sweet?, sort?, menu_ids?, category_ids?} → 201 SellerProduct (no variants)
// PUT  /api/seller/products/{id}       same body, full replace of product fields; menu_ids/category_ids omitted = keep
// PUT  /api/seller/products/{id}/variants/{temperature}   {volume_ml (1..5000, required), price (0..10 000 000), has_ice?, available?} → 200/201 SellerProduct
// PATCH /api/seller/products/{id}/variants/{temperature}/availability  {available} → 200 SellerProduct
// DELETE /api/seller/products/{id}/variants/{temperature} → 200 SellerProduct (also clears that type's menu prices)

// GET /api/t/{token} products[] and menu.updated products[]
{ "id", "name", "image_url", "has_sweet", "category_ids": [], "variants": [Variant /* price already menu-resolved */] }

// POST /api/t/{token}/orders items[]
{ "product_id", "temperature"?: "cold" | "hot", "qty", "sweet"?, "ice"? }
// 409 PRODUCT_UNAVAILABLE details: { product_ids: [...], items: [{ product_id, temperature }] }

// Menus: GET/PUT /api/seller/menus/{id} items[]
{ "product_id", "cold_price": null | int, "hot_price": null | int }
```

### Deployed to tiendouong (2026-12-07 20:27 +07)

- **Revision:** working tree on `7535d2c` with the variants change not yet committed, via `make homelab-up CUSTOMER=tiendouong`.
- **Inventory before:** 29 products, no paired products, no categories, 51 `menu_items` with no menu price, 23 orders (last on 2026-10-22).
- **Rehearsal** on a restore of the backup: migrated to version 10 cleanly. 29 products with 29 variants, none without a variant, 51 `menu_items`, no dangling rows. Available (29) and ice (25) counts match the live data.
- **Live:**
  - Migration at version 10, not dirty. 29 products, 29 variants, 51 `menu_items`, 23 orders.
  - The API health endpoint and the web root return 200.
  - The served chunks contain the Bảng giá, variant routes, "Tìm trong tất cả" and "Tách 1 ly".
  - The API logs show no errors.
- **Backup:** `~/backups/sidecup/sidecup-tiendouong-before-variants-20261207-2025.dump`. Rollback images are tagged `:before-variants`.
- **Rollback:** follow the 000010 runbook note: stop `api`, restore the dump, re-tag the images, then run `up -d --no-build`.
- **Not done:** the phone walk-through and a test order (left to the owner, to avoid a fake order on the live board). Old products have no ml; the seller fills it in on Bảng giá.

## Risks

- **Data merge is irreversible in practice.** The down migration cannot split merged products. Mitigation: a pre-deploy `pg_dump`, a rehearsal on a restored copy with before/after counts (phase 5), and rollback by restoring the dump plus the `:before-variants` images.
- **Open customer pages break on the new payload** until they reload. Mitigation: deploy outside opening hours. The web client treats a malformed product (no `variants` array) as empty, so an old cached bundle is the only casualty.
- **Customers skip the cart options** and order the default sweetness and ice. Accepted with design C. The cart shows the options inline on every line, so nothing is hidden behind a tap.
- **Bundle budget:** the new customer views replace `product-sheet.tsx` and `product-groups.ts`, so the net size should shrink. `make size` gates it.

## Rollback

Restore the pre-deploy dump with the API stopped (`docs/runbook.md#sao-lưu`), then redeploy the images tagged `:before-variants`. Do not run `000010` down in production: it keeps one type per product and loses the hot price of merged pairs.
