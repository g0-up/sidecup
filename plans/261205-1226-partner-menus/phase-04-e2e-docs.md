---
phase: 4
title: "E2E and docs"
status: completed
priority: P2
effort: "4h"
dependencies: [2, 3]
---

# Phase 4: E2E and docs

## Goal

Playwright proves the menu flow end to end against the real stack, existing specs keep passing with the new partner contract, and docs describe menus instead of hidden products.

## Files to Create / Modify

- Modify: `apps/web/e2e/fixtures.ts` — `SellerApi.setupTable` creates products first, then a menu `uniq("Menu E2E")` with both products, then the partner with `menu_id`. Add `createMenu`, `duplicateMenu`, `setMenuPrice` helpers; return `menuId` in `Table`.
- Create: `apps/web/e2e/menus.spec.ts`.
- Modify: `docs/api.md` — new "Menu" section with the phase-2 contract; partner body `menu_id` replaces `hidden_product_ids` (line 124); product body/view `menu_ids`; customer menu note: price is the menu price when set.
- Modify: `docs/acceptance-p0.md` — P0-2 row (line 25) "Chỉ món trong menu của quán xuất hiện, giá theo menu" mapped to the renamed test; line 101 "món ẩn" → "menu"; add rows for menu CRUD/duplicate tests.
- Modify: `prd.md` — P0-2 criterion "Món nằm trong danh sách ẩn của quán đó không xuất hiện" → "Chỉ món trong menu gắn với quán xuất hiện, với giá của menu đó"; mention menus in the "Màn người bán" component row.
- Modify: `docs/runbook.md` — release note: `000007_menus` converts hidden products into menus; back up each customer DB before `make homelab-up-all`; down migration loses menu prices, restore from backup instead.
- Modify: `docs/README.md` — add `menus` to the features list under `internal/features/` and `admin-menus` under `src/features/`.

## Tasks & Steps

1. Update `setupTable`; run the existing suite (`make e2e`) to prove nothing else depended on implicit visibility.
2. `menus.spec.ts`:
   - Seller sets a menu price 20.000 on Trà đá in the table's menu via the UI (`/seller/menus/:id`), saves; customer page shows 20.000; placing an order shows total 20.000 on the seller board.
   - Seller duplicates the menu from the list ("Nhân bản"), keeps the prefilled name with a unique suffix, sees the copy with the same override; removes Nước suối from the copy and assigns the copy to the partner in the partner form; customer page (still open) updates without reload and no longer shows Nước suối.
   - Deleting the original menu works once no partner uses it; deleting the copy in use shows "Menu đang được quán dùng…".
3. Update docs listed above; check every link and the claims against the code (`grep -rn "hidden" docs prd.md` returns nothing relevant).

## Verification

- `make e2e` green on Chromium and WebKit.
- `make test && make lint` green.
- `grep -rn "hidden_product" apps docs prd.md` returns no hits outside migrations `000001`/`000007`.
