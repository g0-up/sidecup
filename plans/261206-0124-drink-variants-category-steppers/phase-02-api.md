---
phase: 2
title: "API: products and types, customer menu, menus, orders"
status: completed
priority: P1
effort: "1d"
dependencies: [1]
---

# Phase 2: API

## Goal

Expose the variant model to the seller and the customer, price orders per (product, type), and remove pairing. The contract is the "API contract" block in [plan.md](./plan.md#api-contract-fixed-in-phase-2-consumed-by-3-and-4).

## Requirements

### Products (`internal/features/products`)

- **DTOs:**
  - `View` = `{id, name, image_url, has_sweet, sort, menu_ids, category_ids, variants}`. Variants are ordered cold first, then hot.
  - `UpsertReq` drops `price`, `available`, `has_ice`, `temperature`, `volume_ml` and `paired_product_id`.
  - New `VariantReq{volume_ml int required 1..5000, price int64 0..10 000 000, has_ice bool, available *bool (nil = keep, true on create)}`.
- **Service:**
  - `List`: products plus their variants, menus and categories. Load variants in one query (no N+1, matching `menusByProduct`).
  - `Create` / `Update`: product fields and links only. Creating a product without variants is valid.
  - `PutVariant(id, temp, req)` upserts. It forces `has_ice = false` for hot, without an error, as today. It returns `201` when the type was created and `200` when updated, with the product view.
  - `SetVariantAvailability(id, temp, available)` returns `404 NOT_FOUND` when the type does not exist.
  - `DeleteVariant(id, temp)` deletes the type, sets that type's `cold_price`/`hot_price` to NULL in every `menu_items` row of the product (so a re-added type starts from its base price), and returns the view.
  - Every write calls `s.menu.BroadcastAll(ctx)`.
- **Handler (`RegisterSeller`):**
  - Add `PUT|DELETE /products/:id/variants/:temperature` and `PATCH /products/:id/variants/:temperature/availability`.
  - Remove `PATCH /products/:id/availability`.
  - A temperature other than `cold`/`hot` returns `404`.
  - An unknown product returns `404`, as `get` does.
- **Removals:**
  - Delete `pairing.go` and `pairing_test.go`.
  - Remove the pair helpers in `repository.go` (`lockPairRows`, `clearGroup`, `setGroup`, `partnerOf`) and the paired-id plumbing in `service.go` and `dto.go`.

### Customer menu (`internal/features/menu`)

- **`VisibleProducts`:** two queries.
  1. The products of the partner's menu (`products JOIN menu_items JOIN partners`), ordered by `p.sort, p.name`.
  2. The variants of those products, with `price = COALESCE(CASE v.temperature WHEN 'cold' THEN mi.cold_price ELSE mi.hot_price END, v.price)`.
  - Drop products with zero variants.
  - The categories list keeps its rule (only categories with at least one visible product), computed after the drop.
- **`ProductView`:** `{id, name, image_url, has_sweet, category_ids, variants: [{temperature, volume_ml, price, available, has_ice}]}`. Remove `price`, `available`, `has_ice`, `temperature`, `volume_ml` and `group_id`.
- `catalogViews` and the broadcaster `menu.updated` use the same view.
- **`LoadTable`:** returns the catalog keyed by `(product_id, temperature)` for order pricing.

### Menus (`internal/features/menus`)

- `ItemView`/`ItemReq` are `{product_id, cold_price *int64, hot_price *int64}`, each 0..`maxPrice` or null.
- `Items`, `ReplaceItems`, `CopyItems` and `normalize` move to the two columns. `duplicate` copies both.
- A price for a type the product lacks is stored as sent. The seller UI only shows inputs for existing types, and `DeleteVariant` clears stale ones.

### Orders (`internal/features/orders`)

- `LineReq` gains `Temperature *string` with `validate:"omitempty,oneof=cold hot"`.
- When it is omitted and the product has exactly one visible type, use that type (old clients). When it is omitted and the product has two types, return `422 VALIDATION` at `items[i].temperature` with "Chọn loại lạnh hoặc nóng".
- `Priced` becomes per variant: `{ProductID, Name, Temperature, VolumeML, Price, HasSweet, HasIce, Available}`.
- `MergeLines` keys by `(product_id, temperature, sweet, ice)`. The defaults and allowed values are unchanged. `sweet`/`ice` are dropped when the type has no such option.
- `PRODUCT_UNAVAILABLE` covers a missing product, a missing type or an unavailable type. Its details keep `product_ids` (unique) and add `items: [{product_id, temperature}]`.
- The `OrderItem` snapshot is unchanged and always sets `Temperature` and `VolumeML` (`VolumeML` may be nil for a migrated type). `Summary()` is unchanged.

### Seed and fixtures

These were done in phase 1. Fix any compile fallout here.

## Files

- **Modify:**
  - `apps/api/internal/features/products/{dto,service,repository,handler}.go`
  - `apps/api/internal/features/products/dto_test.go`
  - `apps/api/internal/features/menu/{repository,service,broadcaster}.go`
  - `apps/api/internal/features/menus/{dto,repository,service}.go`
  - `apps/api/internal/features/orders/{pricing,service}.go`
  - `apps/api/internal/features/orders/pricing_test.go`
  - `apps/api/internal/features/orders/writer_integration_test.go`
  - every menu, menus and products integration test that seeds or asserts product fields
- **Delete:** `apps/api/internal/features/products/pairing.go`, `pairing_test.go`.
- **Create:** `apps/api/internal/features/products/variants_integration_test.go`. If the package already has a service integration test file, extend it instead.

## Validation (tests to add or adapt)

- **Products:**
  - Create without variants.
  - Put cold → `201`, put again → `200`.
  - Put hot with `has_ice:true` stores false.
  - `volume_ml` 0 and 5001 → `422`.
  - Availability on a missing type → `404`.
  - Delete clears that type's menu prices.
  - A bad temperature path → `404`.
  - Each write broadcasts (fake broadcaster).
- **Menu:**
  - A product with no variants is hidden, and its only category disappears.
  - The per-type override applies to its own type only.
  - Variant order is cold, hot.
- **Orders (`pricing_test.go`):**
  - Two lines for the same product with different temperatures stay separate.
  - The same temperature with the same options merges.
  - A missing temperature with one type is accepted; with two types → `422`.
  - An unavailable type → `409` with `items`.
  - Hot lines drop `ice`.
- **Orders (`writer_integration_test.go`):** the snapshot carries temperature, volume and the menu-resolved price.
- **Menus:** round-trip `cold_price`/`hot_price`; duplicate copies both.
- `make test-api` and `make lint` pass.

## Risks

- **Load query shape:** `VisibleProducts` is on the hot path of `GET /api/t/{token}` and every broadcast. Keep it at two queries with the existing indexes. The `product_variants` PK covers `product_id` lookups.
- **Hidden callers of removed fields** (`Product.Price` and others): `go build ./...` and `go vet` find them all.

## Rollback

Revert the commit together with phase 1. The migration needs the dump restore described in phase 5.
