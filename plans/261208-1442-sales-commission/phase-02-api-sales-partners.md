---
phase: 2
title: "API: sales CRUD and café assignment"
status: pending
priority: P1
effort: "0.5d"
dependencies: [1]
---

# Phase 2: API — sales CRUD and café assignment

## Goal

The owner can list, create and edit sales, assign a sale with a per-café rate in the café form, and cannot turn off a café whose sale is active.

## Files

- Create `apps/api/internal/features/sales/{dto.go, repository.go, service.go, handler.go}` following `features/menus` (unique-name mapping) and `features/partners` (no delete, `active`).
- Modify `apps/api/internal/features/partners/{dto.go, service.go, repository.go}`.
- Modify `apps/api/internal/app/router.go` (construct `sales` handler, `RegisterSeller`).
- Create `apps/api/internal/app/sales_integration_test.go`; extend `admin_integration_test.go` for partner cases if that is where partner tests live.

## Requirements

### Sales endpoints (`/api/seller`, cookie auth)

| Method | Path | Body / result |
|---|---|---|
| GET | `/sales` | `{sales:[View]}`, active first, then name (`vi` collation is not available; sort by `lower(name)` like partners) |
| POST | `/sales` | `{name, payout_period, active?}` → `201 View` |
| GET | `/sales/{id}` | `View` or `404 SALE_NOT_FOUND` "Không tìm thấy sale" |
| PUT | `/sales/{id}` | same body as POST → `View` |

- `View = {id, name, payout_period, active, partners:[{id, name, active, sale_commission_rate}], created_at, updated_at}`. `partners` are the cafés currently linked (`partners.sale_id = id`), sorted by name, rate as float like `partners.View`.
- `name` trimmed, 1..100 → `422 fields.name` "Không được để trống" / "Tên sale tối đa 100 ký tự". Duplicate (case-insensitive) → map pg `23505` on `sales_name_lower_key` to `fields.name` "Đã có sale tên này". Reuse the `isPgError` pattern from `menus/service.go` (move it to a shared helper only if a third copy would appear).
- `payout_period ∈ {week, month}` (validator `oneof`).
- `active=false` is always allowed. Cafés keep their link; see phase 3 for the snapshot rule.
- `updated_at` set on update.

### Partner changes

- `UpsertReq` gains `SaleID *uuid.UUID json:"sale_id"` and `SaleCommissionRate *float64 json:"sale_commission_rate" validate:"omitempty,gte=0,lte=1"`.
- `View` gains `sale_id` (nullable), `sale_commission_rate` (nullable float), `sale_name` (nullable, for the list) and `sale_active` (nullable bool, for the form hint). Fill them with one `LEFT JOIN sales` in `repo.List` / `repo.Get`, or a second query keyed by ids; keep `ToView` pure.
- Validation in `apply` + service (inside the existing transaction):
  - Both empty → clear both. Exactly one set → `fields.sale_commission_rate` "Nhập % cho sale" (or `fields.sale_id` when only the rate is set: "Chọn sale").
  - Rate: same rule as the café rate (0..1, `rate.Equal(rate.Round(4))`, same message).
  - `sale_id` must exist → `fields.sale_id` "Sale không tồn tại". It must be active **unless** it equals the café's current `sale_id` (keeping an existing link to a turned-off sale is allowed) → `fields.sale_id` "Sale đã tắt, chọn sale khác".
- Deactivation guard in `Update`: when the stored row is `active=true`, the request has `active=false`, and the resulting `sale_id` points to an active sale → `422 fields.active` "Quán đang gán cho sale {name}. Tắt sale hoặc bỏ chọn sale trước khi ngừng hợp tác." Read the sale with `SELECT … FOR SHARE` inside the transaction so a concurrent sale reactivation cannot slip through.
- `Updates` map gains `sale_id` and `sale_commission_rate` (write `nil` to clear; gorm `Updates` with a map writes NULL).
- No new sale link on an inactive café: when the resulting `active=false` and the request's `sale_id` is non-null and differs from the stored `sale_id` (always the case on create) → `422 fields.sale_id` "Quán đã ngừng hợp tác, không gán sale được. Bật lại quán trước." Keeping the link that an inactive café already has (its sale was turned off first) stays allowed, so later edits of that café do not fail. Removing the sale (`sale_id:null`) is always allowed.
- The deactivation guard is per café: turning one café off after removing its sale does not touch the sale or its other cafés, which keep earning sale commission.
- `Create` accepts the same sale fields and applies the rule above (an inactive new café cannot get a sale).

## Tasks

- [x] `sales` package: model (phase 1), dto + validator tags, repository (`List` with partners, `Get`, `Create`, `Update`), service with name error mapping, handler, router wiring.
- [x] Partner dto/view/repository/service changes above.
- [x] Integration tests:
  - create/list/update sale; duplicate name with different case → 422 `fields.name`;
  - partner with sale + rate; rate without sale and sale without rate → 422; 5 decimals → 422; inactive sale on a new link → 422; keeping a link to a now-inactive sale while editing other fields → 200;
  - same sale at two cafés with different rates appears in `GET /sales` with both rates;
  - deactivate café with active sale → 422 `fields.active` naming the sale; after `PUT /sales/{id} {active:false}` → 200; with `sale_id:null` in the same request → 200 and the sale's other café is still active and still linked;
  - inactive café + new `sale_id` → 422 `fields.sale_id`; create with `active:false` + sale → 422; inactive café keeping its existing (inactive) sale link while renaming → 200.

## Verification

- `cd apps/api && go test ./internal/app/ -run 'Sale|Partner' && go test ./...`
- `make lint` (golangci-lint) passes.

## Risk and rollback

- The partner PUT is a full replace, so the web form must always send `sale_id`/`sale_commission_rate` (null when none), otherwise saving an unrelated field would clear the link. The API treats missing as null by design (same as `menu_id` today), and phase 4 sends both fields every time. The e2e fixture that creates partners without sale fields keeps working because "none" is the default.
