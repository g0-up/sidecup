---
phase: 2
title: "API: pairing, seller view, customer group_id"
status: in-progress
priority: P1
effort: "6h"
dependencies: [1]
---

# Phase 2: API

## Goal

- The seller pairs, re-pairs and unpairs products through the existing product create/update.
- The seller view shows the partner.
- The customer payload exposes `group_id`.
- Orders, `MergeLines`, Zalo and reports stay untouched.

## Contract

### Seller product (`/api/seller/products`)

- **`UpsertReq` gains** `PairedProductID OptionalUUID json:"paired_product_id"`. It is tri-state:
  - **omitted:** keep the current pair;
  - **`null`:** unpair;
  - **uuid:** pair with that product.
- **`OptionalUUID`** (in `products/dto.go`):
  ```go
  // OptionalUUID phân biệt trường vắng (Set=false), null (Set=true, ID=nil) và một id.
  type OptionalUUID struct {
      Set bool
      ID  *uuid.UUID
  }
  ```
  - `UnmarshalJSON` sets `Set = true`. A JSON `null` leaves `ID` nil. Otherwise it decodes a `uuid.UUID`.
  - A bad uuid returns `&json.UnmarshalTypeError{Value: "string", Type: reflect.TypeOf(uuid.UUID{})}`. Then `encoding/json` fills `Field` and `httpx.BindJSON` turns it into `422 fields.paired_product_id` "Sai kiểu dữ liệu".
  - Confirm both behaviours with `products/dto_test.go`: decoding through `json.Decoder` with `DisallowUnknownFields` gives `Set=false` when omitted, `Set=true, ID=nil` on null, and the id when present. A bad string yields an `UnmarshalTypeError` with `Field == "paired_product_id"`.
- **`View` gains** `PairedProductID *uuid.UUID json:"paired_product_id"`, which is `null` when the product is unpaired. `ToView` takes the partner id as a new argument.
- **Errors**, all `422` and all in Vietnamese:

  | Case | Field | Message |
  |---|---|---|
  | Target id is the product itself | `paired_product_id` | "Không thể ghép món với chính nó" |
  | Target does not exist | `paired_product_id` | "Món ghép không tồn tại" |
  | Target has the same temperature | `paired_product_id` | "Chỉ ghép được món nóng với món lạnh" |
  | Target is paired with another product | `paired_product_id` | "Món này đã ghép với món khác" |
  | Unique index `products_group_temperature_key` hit (race) | `paired_product_id` | "Món này đã ghép với món khác" |
  | Kept partner (field omitted, or the same id) has the new temperature | `temperature` | "Món đang ghép với món khác loại; bỏ ghép trước khi đổi loại" |

### Customer menu (`GET /api/t/:token`, `menu.updated`)

- `menu.ProductView` gains `GroupID *uuid.UUID json:"group_id"`, which is `null` when unpaired.
- `VisibleProducts` adds `p.group_id` to its select list (`menu/repository.go:65-73`).
- `catalogViews` copies the field. It is the single builder used by both `GET` and the broadcaster, so `menu.updated` gets the field with no edit in `broadcaster.go`.
- The payload sends `group_id` even when the partner is outside this partner's menu. The web treats a group with one present member as a single product.

## Pairing algorithm

Put it in `products/repository.go` (queries) and `products/service.go` (rules), as `syncPair(ctx, tx, p *Product, prevGroup *uuid.UUID, req)`. Call it inside the existing transaction of `Create` and `Update`.

1. **Lock rows before writing.** At the start of the transaction:
   - In `Update`, this replaces the plain `s.get`.
   - In `Create`, it runs before the `INSERT`.

   Lock the product itself, the requested target and the current partner in one query, `ORDER BY id FOR UPDATE`. Write it as a raw query next to `lockMenus` in `products/repository.go`. `lockMenus` uses `FOR KEY SHARE` without an order; this query needs both the exclusive lock and the id order.

   ```sql
   SELECT id, group_id, temperature FROM products
   WHERE id IN ? OR (group_id IS NOT NULL AND group_id = (SELECT group_id FROM products WHERE id = ?))
   ORDER BY id FOR UPDATE
   ```

   Return `errNotFound` when the product itself is missing on update.
2. **Resolve the target:**
   - field omitted: the target is the current partner (if any);
   - `null`: no target;
   - id: that id.
3. **Validate against the post-`apply` temperature** in this order: self, missing, same temperature (split by whether the target is the kept partner, which gives the `temperature` error, or a new one, which gives `paired_product_id`), then already paired elsewhere (`target.group_id` set and different from `prevGroup`).
4. **Write:**
   - **No target:** if `prevGroup` is set, `UPDATE products SET group_id = NULL WHERE group_id = prevGroup`.
   - **Target is the current partner:** no change.
   - **New target:**
     1. Clear `prevGroup` as above. That releases the old partner.
     2. Set a fresh `uuid.New()` on both ids with one `UPDATE … WHERE id IN (self, target)`.

   Set `updated_at = now()` explicitly in these raw `UPDATE`s. `autoUpdateTime` (`products/model.go:28`) only applies to GORM model updates, not raw SQL.
5. **Map errors:** map a `23505` on `products_group_temperature_key` to the race error. Follow `isPgError` in `menus/service.go`.
6. **Broadcast:** `Create` and `Update` already call `BroadcastAll` after commit. The partner's change happens in the same transaction, so one broadcast covers both.

## Seller view

- **`List`:** build `group → []id` from the already loaded products and set each product's partner from it. No extra query.
- **`view(ctx, tx, p)`:** one query, `SELECT id FROM products WHERE group_id = ? AND id <> ?`, run only when `p.GroupID != nil`.
- **`SetAvailability`:** its returned view goes through `view` and gets the partner too. It never changes pairs.

## Files

- **Modify:**
  - Products: `apps/api/internal/features/products/{dto,service,repository}.go`.
  - Customer menu: `apps/api/internal/features/menu/{service,repository}.go`.
- **Create:**
  - `apps/api/internal/features/products/dto_test.go` (new; the package has only `image_test.go`).
  - `apps/api/internal/app/pairing_integration_test.go`.

## Steps

1. `OptionalUUID` + unit test.
2. `PairedProductID` in `UpsertReq` and `View`; `ToView` signature; partner in `List` and `view`.
3. Locking query, `syncPair`, and the error mapping. Wire it into `Create` and `Update`.
4. Customer `group_id`: select list, `ProductView`, `catalogViews`.
5. Integration tests in `pairing_integration_test.go`, using the harness from `categories_integration_test.go` and `menus_integration_test.go`:
   - **`TestProductPairing`:**
     - Create cold A (500 ml) and hot B (360 ml) in one menu.
     - `PUT A {…, paired_product_id: B}`; A's view shows B, and `GET /products` shows B paired with A.
     - `GET /api/t/:token` shows the same non-null `group_id` on both.
     - `PUT A` without the field keeps the pair. `PUT B {paired_product_id: null}` unpairs both.
   - **`TestProductPairingValidation`:**
     - These return `422 fields.paired_product_id`: same temperature, already paired with C, unknown uuid, self, and the string `"x"`.
     - Changing A's temperature to hot while keeping the pair returns `422 fields.temperature`.
     - Changing the temperature together with `paired_product_id: null` succeeds.
     - **Re-pair:** pair A with B, then pair A with D. B ends unpaired and D is paired with A.
     - **Create with a pair:** `POST` with `paired_product_id` returns the pair in the view.
   - **`TestPairingBroadcastsMenuUpdate`:**
     - With a customer WebSocket open, pairing pushes `menu.updated` where both products carry the same `group_id`, and unpairing pushes `group_id: null`.
     - Follow `TestPartnerMenuSwitchAndMenuSavePushToCustomer`.
   - **`TestOrderBothTemperaturesOfPair`:**
     - Order one A and one B, which yields two items with `temperature` cold/500 and hot/360.
     - `ItemsSummary` contains "lạnh, 500ml" and "nóng, 360ml".
     - Unpair, then order A again; it still succeeds.
6. `gofmt`, `make lint`, then `make test`.

## Validation

- `cd apps/api && go test ./...`, the integration suite via `make test`, and `make lint` all pass.

## Risks

- **Locking `Create`:** the new product has no row yet, so only the target (and its partner, which makes it "already paired") is locked. That is enough: the unique index catches the remaining race.
- **Write order:** the self row is `UPDATE`d after the lock, so locking first does not add a second lock wait on it.
- **`updated_at` of the partner:** the seller list re-sorts by sort and name only, so the bump is cosmetic, but it keeps the "last changed" semantics truthful.

> Implementation done; unit, lint, typecheck and build checks pass. The integration suite (`make test`) and/or `make e2e` have not run yet: Docker/Postgres does not start on the development machine. Run them on a machine with Postgres before calling this phase complete.
