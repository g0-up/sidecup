---
phase: 2
title: "API: product fields, categories, customer payload, order snapshot"
status: completed
priority: P1
effort: "8h"
dependencies: [1]
---

# Phase 2: API

## Goal

- Sellers can set a product's temperature and volume, and manage categories and product–category links.
- Customers receive the badge data and the used categories.
- Orders snapshot temperature and volume and print them in the summary.

## Contract

### Seller categories (`/api/seller/categories`, session auth)

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/categories` | — | `{categories: [{id, name, sort, product_count, created_at, updated_at}]}` ordered `sort, lower(name)` |
| POST | `/categories` | `{name, sort}` | `201 {category}` |
| PUT | `/categories/:id` | `{name, sort}` | `200 {category}` |
| DELETE | `/categories/:id` | — | `204`; links cascade, products stay |

- `name` is trimmed, required, and at most 50 characters. A case-insensitive duplicate returns `422 fields.name` "Đã có danh mục tên này". Catch the unique-index violation and map it the same way `menus` does. Read `menus/service.go` for the helper.
- `sort` must be from -10000 to 10000. An unknown id returns `404 CATEGORY_NOT_FOUND` "Không tìm thấy danh mục".
- Create, update and delete call `BroadcastAll`.

### Product (`/api/seller/products`)

- **`UpsertReq` gains:**
  - `Temperature string validate:"omitempty,oneof=hot cold"` (empty defaults to `cold`);
  - `VolumeML *int validate:"omitempty,gte=1,lte=5000"`;
  - `CategoryIDs *[]uuid.UUID` (nil means unchanged, matching `MenuIDs`).
- **`View` gains:** `temperature`, `volume_ml` (null when unset) and `category_ids` (always an array).
- **`apply()`:**
  - Sets `Temperature` and `VolumeML`.
  - When `Temperature == hot`, forces `HasIce = false` instead of returning an error. The UI disables the box anyway.
  - Add `temperature` and `volume_ml` to the `Updates(map…)` in `Update`.
- **Validation messages** (Vietnamese, field-keyed):
  - `volume_ml`: "Dung tích từ 1 đến 5000 ml".
  - `temperature`: "Loại món không hợp lệ".
  - Confirm how validator tag failures map to field messages today (`platform/validate` or a similar package) and follow it.
- **`category_ids` handling:** mirror `withMenus`, as `withCategories`.
  - Dedupe the ids.
  - Lock with `SELECT id FROM categories WHERE id IN ? FOR KEY SHARE` and count the rows. A count mismatch returns `422 fields.category_ids` "Có danh mục không tồn tại".
  - Then replace the links: `DELETE` the links not in the set, and `INSERT … ON CONFLICT DO NOTHING`.
  - No `updated_at` bump is needed, because no editor screen holds a category's product list.
- **`List`:** add `categoriesByProduct(ctx, tx, ids...)` to `products/repository.go`, next to `menusByProduct`, ordered by `c.sort, lower(c.name)`.

### Customer menu (`GET /api/t/:token`, `menu.updated`)

- **`ProductView`** gains `Temperature string json:"temperature"`, `VolumeML *int json:"volume_ml"` and `CategoryIDs []uuid.UUID json:"category_ids"` (always an array).
- **`View` and `UpdatePayload`** gain `Categories []CategoryView json:"categories"`, where `CategoryView{ID, Name}`. The list holds only categories with at least one product in `ps`, ordered by `sort, lower(name)`, and is always an array.
- **Query changes:**
  - Add `p.temperature, p.volume_ml` to the `VisibleProducts` select list.
  - Add one query, `categoryLinks(ctx, tx, productIDs)`:
    ```sql
    SELECT pc.product_id, c.id, c.name
    FROM product_categories pc
    JOIN categories c ON c.id = pc.category_id
    WHERE pc.product_id IN ?
    ORDER BY c.sort, lower(c.name)
    ```
  - Build both the per-product ids and the ordered used-category list from it. Do it in `menu/service.go`, and in `broadcaster.go` where `UpdatePayload` is built (line ~102). Use one helper so the two never diverge.
  - Skip the query when there are no products.

### Orders

- **`OrderItem`** gains `Temperature *string json:"temperature,omitempty"` and `VolumeML *int json:"volume_ml,omitempty"`.
- **`Priced`** gains `Temperature string` and `VolumeML *int`. Fill them at `orders/service.go:131`.
- **`MergeLines`** copies them onto new items. The grouping key stays (product, sweet, ice), because temperature and volume are fixed per product.
  - The ice check is unchanged: a hot product has `has_ice=false`, so `option()` already rejects `ice`.
  - Add a pricing test that builds a hot product in the catalog and confirms a line with `ice` gets `items[0].ice`.
- **`Summary()`** puts temperature and volume first in the parentheses, as in "2 Cacao bạc hà (nóng, 360ml, ít ngọt)".
  - `tempLabels = {"hot": "nóng", "cold": "lạnh"}`.
  - The volume renders as `fmt.Sprintf("%dml", v)`.
  - Old items with nil fields render exactly as today. Add a test for that.

### Wiring

- Create `internal/features/categories/{dto,repository,service,handler}.go` following `menus/`. Use `NewService(db, menuCast)` and `RegisterSeller(seller)` in `internal/app/router.go`.

## Files to Create / Modify

- **Create:** `apps/api/internal/features/categories/{dto,repository,service,handler}.go`.
- **Modify:**
  - Products: `apps/api/internal/features/products/{dto,service,repository}.go`.
  - Customer menu: `apps/api/internal/features/menu/{service,repository,broadcaster}.go`.
  - Orders: `apps/api/internal/features/orders/{model,pricing,pricing_test,service}.go`.
  - Wiring: `apps/api/internal/app/router.go`.
- **Tests:**
  - Create `apps/api/internal/app/categories_integration_test.go`.
  - Extend `admin_integration_test.go` (product fields) and `orders_integration_test.go` (snapshot + Zalo summary text).

## Tasks & Steps

1. Product fields and `apply()`, then a unit-level check that hot forces `has_ice=false`.
2. The categories feature: CRUD, unique-name mapping, `BroadcastAll`.
3. Product `category_ids` through `withCategories`, `categoriesByProduct`, and the view.
4. Customer payload: select columns, `categoryLinks`, a shared builder for `View` and `UpdatePayload`.
5. Order snapshot and `Summary()`, with pricing tests.
6. Integration tests:
   - **Categories:**
     - CRUD;
     - the duplicate name `"cacao"` against `"Cacao"` returns 422;
     - deleting a category keeps its product and empties its `category_ids`.
   - **Products:**
     - `temperature`/`volume_ml` round trip;
     - `volume_ml: 0` and `5001` return 422;
     - `temperature: "warm"` returns 422;
     - hot with `has_ice: true` is stored as false;
     - unknown `category_ids` returns 422;
     - an omitted `category_ids` keeps the links.
   - **Customer:**
     - `GET /api/t/:token` returns `categories` limited to used ones, in sort order;
     - a product shows `category_ids`;
     - a category with only out-of-menu products is absent.
   - **Orders:**
     - two same-name products (hot 360, cold 500) produce two items with the snapshot fields, and `ItemsSummary` contains "nóng, 360ml" and "lạnh, 500ml";
     - changing the product's volume afterwards leaves the stored order unchanged.
7. Finish with `gofmt`, `make lint`, then `make test`.

## Verification

- `cd apps/api && go test ./...`, the integration suite via `make test`, and `make lint` all pass.

## Risks

- **`VolumeML *int` validation:** the validator's `omitempty` on a pointer skips nil, so check that `0` is rejected (not treated as empty) with a test.
- **Shared payload builder:** if `menu/service.go` and `broadcaster.go` build categories separately, they drift. Keep one function.
