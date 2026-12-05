---
phase: 4
title: "E2E and docs"
status: in-progress
priority: P1
effort: "3h"
dependencies: [2, 3]
---

# Phase 4: E2E and docs

## Goal

- Prove acceptance cases 1–2 end to end against the real API, DB and WebSocket.
- Record the new contract and the `000009` release in the owning docs.

## E2E (`apps/web/e2e/pairing.spec.ts`)

- **Fixtures (`e2e/fixtures.ts`):** add `seller.createProduct(data)` and `seller.addToMenu(menuId, productIds)` helpers only if `setupTable` cannot be reused directly. Otherwise create the hot product with `this.req.post("/api/seller/products", { data: { …, temperature: "hot", volume_ml: 360, has_ice: false, menu_ids: [table.menuId] } })`. Use `uniq()` names so runs never collide.
- **Scenario:**
  1. Use `table.tea` as the cold product: set its volume to 500 through the API. Create a hot product with a different name (`uniq("Trà nóng")`) at 360 ml in the same menu.
  2. The customer opens `/t/<token>`. Before pairing, two cards are present.
  3. **Pair:** the seller opens `/seller/products`, edits the tea, picks the hot product in "Ghép với món nóng" and saves. The row shows "Ghép với: … (nóng)".
  4. **One card:** the customer page updates through `menu.updated` (timeout 20 s, as in `categories.spec.ts`). There is one card for the pair, with sub-line "❄️ 500ml · 🔥 360ml", and searching the hot product's folded name returns that single card.
  5. **Nóng:** open the card. "Lạnh · 500ml" has `aria-pressed=true`. Choose Nóng; the Đá group disappears. Add.
     - Toast check: the toast shows "(nóng · 360ml)".
  6. **Lạnh:** open again. Lạnh is preselected. Add.
  7. **Order:** place the order. `seller.ordersOf(partnerId)` holds two items:
     - `{product_id: hot.id, temperature: "hot", volume_ml: 360, ice: null}`;
     - `{product_id: tea.id, temperature: "cold", volume_ml: 500}`.

     The seller board article shows both "Nóng · 360ml" and "Lạnh · 500ml".
- **Cleanup:** none needed. The `table` fixture runs `setupTable()` per test (`e2e/fixtures.ts:165`), so every test gets fresh products and menu, and `uniq()` names keep runs apart. Products cannot be deleted anyway.

## Docs

- **`docs/api.md`:**
  - **Seller products row:** body gains `paired_product_id?`, with the tri-state semantics. The view gains `paired_product_id`. List the `422` cases from phase 2 and note that pair changes broadcast `menu.updated`.
  - **Customer `GET /api/t/:token`:** describe the nullable `group_id` per product. Explain that the web shows a group with both members present as one card, and that a member may be outside this menu.
  - **WebSocket table:** no shape change beyond the product field; mention `group_id` only if that table lists product fields.
- **`docs/runbook.md` → "Cập nhật phiên bản":** add a `000009_product_pairs` note.
  - It only adds `group_id` and an index; no product changes, and all products start unpaired.
  - Back up each customer DB first.
  - Rollback: restore the dump and redeploy the `:before-pairing` images. Do not run the down migration in production, because it drops every pair.
  - After deploy, the seller pairs products in the form.
- **`docs/acceptance-p0.md`:** add rows for acceptance cases 1–7 with their automated tests:
  - integration: `app/TestProductPairing`, `app/TestProductPairingValidation`, `app/TestPairingBroadcastsMenuUpdate`, `app/TestOrderBothTemperaturesOfPair`;
  - web: `web/customer-menu/product-groups.test.ts`, `web/customer-menu/page.test.tsx`, `web/admin-products/page.test.tsx`;
  - e2e: `e2e/pairing.spec.ts`.
- **`docs/design.md`:**
  - **"Màu và hình khối":** option buttons (Loại, Độ ngọt, Đá) use the temperature colour of the selected product, through the `--temp-*` tokens, with their AA ratios. A sold-out option shows a dashed border, strikethrough and "Hết".
  - **"Chuyển động" or a short toast note:** the customer add toast is visual only and auto-hides after 3 s; the `role="status"` line is the announcement.
- **`prd.md`:** extend the P0 menu line: a pair of hot and cold products shows as one item with a Lạnh/Nóng choice.

## Files

- **Create:** `apps/web/e2e/pairing.spec.ts`.
- **Modify:** `apps/web/e2e/fixtures.ts` (only if a helper is needed), `docs/api.md`, `docs/runbook.md`, `docs/acceptance-p0.md`, `docs/design.md`, `prd.md`.

## Steps

1. Write the spec. Run `make e2e` until it is green, and confirm `categories.spec.ts` still passes after the Choice restyle.
2. Update the docs. Verify every test name cited exists (`grep -rn "func TestProductPairing" apps/api`, etc.) and that the links resolve.
3. Final gate: `make test`, `make lint`, web `typecheck`/`test`/`build`, `make size`, and `make e2e`.

## Validation

- `make e2e` passes, including the new spec.
- The docs claims match the code and test names.

## Risks

- **WebSocket timing:** use the same 20 s timeout as `categories.spec.ts`. The polling fallback is 15 s.
- **Leftover pairs in the e2e DB:** pairs made by failed runs stay in the database, but they only touch that run's unique products and menu, so other specs never see them.

> Implementation done; unit, lint, typecheck and build checks pass. The integration suite (`make test`) and/or `make e2e` have not run yet: Docker/Postgres does not start on the development machine. Run them on a machine with Postgres before calling this phase complete.
