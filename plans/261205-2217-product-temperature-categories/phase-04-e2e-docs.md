---
phase: 4
title: "E2E and docs"
status: completed
priority: P1
effort: "3h"
dependencies: [2, 3]
---

# Phase 4: E2E and docs

## Goal

The browser flows prove the contract end to end. Docs describe the new API fields, the categories endpoints, the customer behaviour and the 000008 release.

## Files to Create / Modify

- **Modify** `apps/web/e2e/fixtures.ts`. Add helpers to `SellerApi`:
  - `createCategory(name, sort)`;
  - `updateProduct(id, patch)`, unless one exists.

  Products created by `setupTable` default to `cold`.
- **Create** `apps/web/e2e/categories.spec.ts`:
  1. **Seller flow, customer page open:**
     - Open the customer page first.
     - Go to "Danh mục" and create "Trà" (thứ tự 1) and "Món mới" (thứ tự 0).
     - Edit the tea product: tick both categories, set Loại = Nóng, Dung tích = 360.
     - Check that "Có đá" is disabled.
     - Save.
     - The open customer page updates through `menu.updated` (timeout 20 s, as in `menus.spec.ts`): chips "Món mới" and "Trà" appear in that order, the tea shows in both sections with "Nóng · 360ml", and the water is under "Khác".
  2. **Search:**
     - Type the tea name without diacritics and spaces; exactly one matching button shows.
     - Clear the search; the sections are back.
  3. **Order snapshot:**
     - Place an order for the hot tea; its sheet has no ice choice.
     - `seller.ordersOf(partnerId)[0].items[0]` has `temperature: "hot"` and `volume_ml: 360`.
     - The seller board card shows "Nóng · 360ml".
  4. **Delete:**
     - Delete "Món mới" (with confirmation).
     - The customer page drops that chip, and the tea remains under "Trà".
- **Modify** `docs/api.md`:
  - The categories endpoints.
  - The product fields `temperature`, `volume_ml` and `category_ids`, and the rule that a hot product forces `has_ice=false`.
  - The customer menu `categories` and the per-product fields.
  - The `menu.updated` payload.
  - The order item `temperature`/`volume_ml` (absent on older orders).
- **Modify** `docs/acceptance-p0.md`: add acceptance lines for the badge, categories, search and order labels.
- **Modify** `prd.md`: update the P0 menu line to mention categories, search and the hot/cold type with volume.
- **Modify** `docs/runbook.md`, adding a release note for `000008`:
  - Back up first.
  - The migration is additive.
  - Rollback is restore-and-redeploy (`:before-categories` image tags).
  - A read-only post-deploy check:
    ```sql
    SELECT name, temperature, volume_ml FROM products
    WHERE name ILIKE '%(nóng)%' OR name ~* '\d+\s*ml' ORDER BY sort, name;
    ```
    The seller then fixes the type and volume by hand.

## Verification

- Run `make e2e` with the AppArmor override from the last session if postgres misbehaves (`user: "70:70"`, `security_opt: apparmor=unconfined`; scratch compose override, repo unchanged). Run Chromium at minimum; WebKit is blocked by missing host libraries.
- The full regression is `make test`, `make lint`, and web `typecheck`/`test`/`build`.
- Docs links resolve, and every field named in the docs exists in the DTOs.

## Risks

- **`menu.updated` delay:** it arrives within about 2 s over WebSocket, with a 15 s polling fallback. Keep the 20 s timeout used in `menus.spec.ts`.
- **Locator collisions:** a product shows in two sections, so locators should scope to the section (`getByRole("region", { name: "Trà" })`) or use `.first()` with intent. Give each section `role="region"` and `aria-labelledby`.
