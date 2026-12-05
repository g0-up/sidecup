---
phase: 2
title: "API: menus feature, partner menu, product menus, customer pricing"
status: completed
priority: P1
effort: "1d"
dependencies: [1]
---

# Phase 2: API — menus feature, partner menu, product menus, customer pricing

## Goal

Seller endpoints to list, create, read, update, delete and duplicate menus; partners require a `menu_id`; products can set their menu membership; the customer menu and order pricing use the partner's menu with price overrides.

## Contract

```text
GET    /api/seller/menus                 200 {menus: [{id, name, item_count, partner_count, created_at, updated_at}]}  sorted by lower(name)
POST   /api/seller/menus                 body {name, items?: [{product_id, price: int|null}]}       201 MenuDetail
GET    /api/seller/menus/:id             200 MenuDetail
PUT    /api/seller/menus/:id             body {name, items: [{product_id, price: int|null}]}        200 MenuDetail  (items replaced)
DELETE /api/seller/menus/:id             204; 409 MENU_IN_USE "Menu đang được quán dùng, đổi menu cho quán trước"
POST   /api/seller/menus/:id/duplicate   body {name}                                                201 MenuDetail
MenuDetail = {id, name, items: [{product_id, price|null}], partners: [{id, name}], created_at, updated_at}
```

- Errors: unknown menu → `404 MENU_NOT_FOUND` "Không tìm thấy menu". `name` trimmed; blank → `fields.name` "Không được để trống"; > 100 → validator; duplicate (case-insensitive, also caught from the unique index) → `fields.name` "Đã có menu tên này". Unknown `product_id` → `fields.items` "Có món không tồn tại". Duplicate `product_id` in `items` → keep the last. `price` `0..10000000` (same bound as products) → `fields.items` "Giá phải từ 0 đến 10.000.000".
- Partners: `UpsertReq.MenuID uuid.UUID validate:"required"`; unknown → `fields.menu_id` "Menu không tồn tại". `View` has `menu_id`; `hidden_product_ids` removed from request and view.
- Products: `UpsertReq.MenuIDs *[]uuid.UUID json:"menu_ids"`; `nil` = unchanged; set = exact membership (insert missing with `price` NULL, delete unlisted, keep overrides of kept rows). Unknown → `fields.menu_ids` "Có menu không tồn tại". `View.MenuIDs []uuid.UUID json:"menu_ids"` (always an array). `GET /api/seller/products` returns `menu_ids` for each product (one extra query, grouped).

## Files to Create / Modify

- Create: `apps/api/internal/features/menus/{dto.go, repository.go, service.go, handler.go}` (model from phase 1). Pattern: `handler.go` (Gin) → `service.go` (no Gin) → repository, like `partners`.
- Create: `apps/api/internal/features/menus/service_test.go` for pure helpers (name normalisation, item dedupe) if any are extracted.
- Modify: `apps/api/internal/features/menu/repository.go` — `VisibleProducts` joins `menu_items` and `partners`, selects `COALESCE(mi.price, p.price) AS price`; update the `Table.Products` comment.
- Modify: `apps/api/internal/features/partners/{dto.go, repository.go, service.go}` — drop `HiddenByPartner`, `ReplaceHidden`, `CountProducts`, `checkProducts`; add menu existence check; persist `menu_id` in create and in the `Updates` map.
- Modify: `apps/api/internal/features/products/{dto.go, service.go}` — `menu_ids` read/write inside a transaction (`db.WithTx`), broadcast stays `BroadcastAll`.
- Modify: `apps/api/internal/features/orders/pricing.go` — comment only ("món trong menu của quán, giá đã áp giá menu").
- Modify: `apps/api/internal/app/router.go` — `menusH := menus.NewHandler(menus.NewService(d.DB, menuCast))`; `menusH.RegisterSeller(seller)`.
- Modify: `apps/api/cmd/api/seed.go` — after products, put every seeded product into "Menu chung" (`INSERT … SELECT … ON CONFLICT DO NOTHING`) and set "Quán test" `menu_id` to it; keep idempotent.
- Modify: `apps/api/internal/app/admin_integration_test.go` — replace hidden-product assertions; add menu tests.
- Modify: `apps/api/internal/app/orders_integration_test.go` — rename `TestMenuFiltersHiddenAndRecordsPageViews` (line 45) to `TestMenuShowsOnlyPartnerMenuAndRecordsPageViews`; the order-rejection case at line 196 keeps `f.Hidden` as "product not in this menu"; add price override cases.

## Tasks & Steps

1. `menus` repository: `List` (with `COUNT` subqueries for items and partners), `Get`, `Items(menuID)`, `Partners(menuID)`, `ReplaceItems(tx, menuID, items)`, `CountProducts(tx, ids)`, `InUse(tx, id)`, `Delete(tx, id)`.
2. `menus` service:
   - `Create`, `Update`: normalise name, validate items, run in `db.WithTx`; map Postgres unique violation on `menus_name_lower_key` (code `23505`) to the `fields.name` error so races give the same message.
   - `Delete`: in tx, `SELECT … FOR UPDATE` the menu, refuse if any partner references it.
   - `Duplicate(ctx, id, name)`: in one tx, load source (404 if missing), insert new menu, `INSERT INTO menu_items (menu_id, product_id, price) SELECT ?, product_id, price FROM menu_items WHERE menu_id = ?`. No broadcast (no partner uses it).
   - `Update` calls `menuCast.BroadcastAll(ctx)` after commit (only pages of partners using this menu change, but the broadcaster re-reads every open page; keep it simple).
3. `menus` handler: routes in the Contract; `httpx.ParamUUID` with `MENU_NOT_FOUND`; `httpx.Created` for POST/duplicate; `c.Status(204)` for DELETE.
4. Partners: wire `menu_id` through `apply`, `Create`, `Update`, `ToView`; keep `BroadcastPartner` after update (menu change shows instantly).
5. Products: in `Create`/`Update`, when `MenuIDs != nil`, validate and sync membership in the same tx as the product write; `List` and returned views include `menu_ids`.
6. `VisibleProducts`:
   ```go
   tx.Table("products AS p").
     Select("p.id, p.name, COALESCE(mi.price, p.price) AS price, p.image_url, p.has_sweet, p.has_ice, p.available, p.sort, p.created_at, p.updated_at").
     Joins("JOIN menu_items mi ON mi.product_id = p.id").
     Joins("JOIN partners pa ON pa.menu_id = mi.menu_id").
     Where("pa.id = ?", partnerID).Order("p.sort, p.name").Scan(&ps)
   ```
7. Integration tests (`internal/app`, using the harness and phase-1 fixtures):
   - `TestMenusCRUD`: create with items + one override → detail matches; list shows counts; rename to an existing name in different case → 422 `fields.name`; blank → 422; unknown product → 422 `fields.items`; negative price → 422; delete unused → 204; delete in use → 409 `MENU_IN_USE`; unknown id → 404.
   - `TestMenuDuplicate`: source with 2 items (one override) and one partner → copy has same items and overrides, `partners: []`; update copy, source unchanged; duplicate name → 422 and no menu created (count unchanged); empty source → empty copy; unknown source → 404.
   - `TestPartnerMenuAssignment`: create partner without `menu_id` → 422; unknown → 422 `fields.menu_id`; switching menu changes `GET /api/t/:token` products and pushes `menu.updated` over WS.
   - `TestProductMenuIDs`: create with `menu_ids` → membership; update without `menu_ids` → unchanged; update with `[]` → removed from all; kept membership keeps its override.
   - Customer pricing: override 20.000 on Tea (catalog 15.000) → `GET /api/t/:token` price 20.000; order total uses 20.000 and `items[].unit_price` = 20.000; catalog price change to 16.000 does not change the override; clearing override (`price: null`) shows 16.000; ordering a product outside the menu → same error as today for hidden products.
   - Sold-out product in menu: listed with `available: false`; order rejected as today.
8. Run `make test` and `make lint`.

## Verification

- `cd apps/api && TEST_DATABASE_URL=... go test ./...` green.
- `make lint` green.
- Manual: `make dev`, `make seed`, `curl` the endpoints with a seller cookie; open `http://localhost:5173/t/DEVTEST001` and see the 18 seeded products.

## Risks

- `Scan` into `products.Product` with an aliased `price` column: confirm GORM maps by column name (it does for `Scan` with `column:` tags); a unit-level integration assertion covers it.
- Partners referencing a deleted menu cannot happen (FK without cascade + `MENU_IN_USE` check); the FK is the final guard.
