---
phase: 4
title: "Web customer: category home, filtered list, steppers, cart"
status: completed
priority: P1
effort: "1d"
dependencies: [2]
---

# Phase 4: Web customer

## Goal

Implement the buyer side of the mockup:

- a home screen with search and category tiles;
- a category-filtered list with scoped search;
- one stepper row per type;
- a cart that edits sweetness and ice per line.

The product sheet and the pair grouping go away.

## Requirements

### Types and API (`features/customer-menu/api.ts`)

- `MenuVariant{temperature, volume_ml, price, available, has_ice}`.
- `MenuProduct{id, name, image_url, has_sweet, category_ids, variants}`.
- `CreateOrderLine` gains `temperature`.
- `MenuUpdate.products` uses the same type.
- A product whose `variants` is missing or empty is dropped where the menu is read (`use-menu.ts`), so a bad payload cannot crash the page.

### Cart (`cart.ts`, `hooks/use-cart.ts`, `submit.ts`)

- `CartLine` gains `temperature` and `volumeMl`.
- `sameKey` compares product, temperature, sweet and ice.
- **New actions:**
  - `setOptions(index, sweet, ice)`: after the change, merge the line into an identical one if there is one, summing qty and clamping at `MAX_QTY`.
  - `split(index)`: takes 1 off a line with qty > 1 and inserts a copy with qty 1 right after it. This copy is allowed to be identical until its options change.
  - `decrementVariant(productId, temperature)`: lowers the last line of that type, or removes it at qty 1.
- **Changed actions:**
  - `removeProducts` becomes `removeVariants(items: {productId, temperature}[])`.
  - `unavailableIds` becomes `unavailableVariants`: a type that is missing or unavailable.
  - `refreshPrices` looks up the price, name and ml per type.
- `qtyOf(state, productId, temperature)` feeds the row stepper.
- **Persistence:** sessionStorage lines without `temperature` (saved by the old bundle) are dropped on load.
- **Submit:** `submit.ts` sends `temperature`.

### Browse views (`components/`)

- **`menu-browser.tsx`** owns the view state: `home` | `{category: id | "all"}`, and the query. Use local state, no router change: the back button inside the page returns to `home`.
- **`category-home.tsx`:**
  - A search input "Tìm món…" across all products. When the query is non-empty, show a flat result list in place of the tiles.
  - The tile grid: two columns, each tile with the category name and its product count, plus "Tất cả món" with the total.
  - Categories with no visible product are not shown (the API already omits them). Products with no category count toward an "Khác" tile, which keeps today's naming.
- **`category-list.tsx`:**
  - "‹ Danh mục" (44 px).
  - Chips: reuse `category-bar.tsx`, adapted from scroll-to-section to select-filter. Use `aria-pressed`.
  - Search placeholder "Tìm trong {tên danh mục}…".
  - The list is filtered to the category. When a scoped search finds nothing and other categories have matches, show "Có N món ở danh mục khác" with the button "Tìm trong tất cả", which switches the view to `all` and keeps the query.
- **`product-card.tsx` + `variant-row.tsx`:**
  - The card has the name, the image when any product has an image (keep the existing rule), and one row per type in API order.
  - Row text: "❄️ Lạnh · 500ml", the price (`formatVND`) and the stepper.
  - Colours: `text-temp-cold` on `bg-temp-cold-bg`, and the hot equivalents.
  - Stepper: − (only when qty > 0), the count and +.
    - Buttons are 44 px with labels "Thêm 1 {tên} lạnh" and "Bớt 1 {tên} lạnh".
    - Reuse `qty-stepper.tsx` if it fits.
  - A sold-out type is struck through, reads "Hết" (`text-destructive`) and has no +. A product with every type sold out is dimmed.
  - + dispatches `add` with `sweet = has_sweet ? "medium" : null` and `ice = has_ice ? "normal" : null`. It bumps the cart count, shows the toast "Đã thêm 1 {tên} (lạnh · 500ml)" (existing `added-toast.tsx`) and sets the `role="status"` text.
- **`search.ts`:** matches the normalised name plus the type words ("lanh", "nong") of the product's types. Keep the existing diacritic folding. The grouping helper works on `MenuProduct` directly.
- **Removals:**
  - Delete `product-groups.ts` and `product-groups.test.ts`.
  - Delete `components/product-sheet.tsx` and `components/product-list.tsx`, or fold the latter into `category-list.tsx`.
  - Remove the sheet wiring from `page.tsx`.

### Cart sheet (`components/cart-sheet.tsx`)

- Each line has:
  - the name and a type line ("Lạnh · 500ml" in the type colour);
  - a qty stepper;
  - segmented buttons for Độ ngọt (Ít ngọt / Vừa / Ngọt) when the product has sweetness, and Đá (Không đá / Ít đá / Đá bình thường) when the type has ice;
  - "Tách 1 ly để chọn khác" when qty > 1.
- Option buttons keep the existing navy selected style with a check mark and fixed width (`docs/design.md`).
- Changing options dispatches `setOptions`. A merged line keeps focus on the surviving line's control.
- The "Đặt nước" CTA and the phone/note fields are unchanged.

### Page (`page.tsx`)

- On `409 PRODUCT_UNAVAILABLE`, read `details.items` (fall back to `product_ids`, meaning every type of those products), dispatch `removeVariants` and keep the existing message.
- On `menu.updated`, refresh prices per type, and mark lines whose type disappeared or sold out, as today.

### Shared

- `shared/lib/product-badge.ts` is unchanged (`badgeText` still serves order lines).
- `shared/api/orders.ts` and the order page show snapshots and do not change.
- `src/mocks/customer-handlers.ts` and the customer part of `src/mocks/db.ts` serve `variants` and check `temperature` on order lines. They return `items` in `PRODUCT_UNAVAILABLE`.

## Files

- **Modify:**
  - `apps/web/src/features/customer-menu/{api.ts,cart.ts,cart.test.ts,search.ts,search.test.ts,submit.ts,submit.test.ts,page.tsx,page.test.tsx}`
  - `apps/web/src/features/customer-menu/hooks/{use-cart.ts,use-menu.ts}`
  - `apps/web/src/features/customer-menu/components/{menu-browser,category-bar,cart-sheet,qty-stepper}.tsx`
  - `apps/web/src/mocks/{customer-handlers.ts,db.ts}`
- **Create:** `apps/web/src/features/customer-menu/components/{category-home,category-list,product-card,variant-row}.tsx`.
- **Delete:**
  - `apps/web/src/features/customer-menu/product-groups.ts` and `product-groups.test.ts`
  - `apps/web/src/features/customer-menu/components/product-sheet.tsx`
  - `apps/web/src/features/customer-menu/components/product-list.tsx` if folded

## Validation

- **`cart.test.ts`:**
  - Same product, different temperature: two lines.
  - `setOptions` merging into an existing line.
  - `split` then `setOptions`.
  - `decrementVariant` removes the last line at qty 1.
  - `removeVariants` leaves the other type.
  - Old sessionStorage lines are dropped.
- **`search.test.ts`:** "nong" matches only products with a hot type; folding of diacritics.
- **`page.test.tsx`** (rewrite the sheet cases):
  - The home shows tiles with counts.
  - Tapping a tile filters the list.
  - Scoped search with the cross-category fallback.
  - + on the Lạnh row shows the toast and stepper 1.
  - The cart changes sweetness, and the order body has `temperature` and the chosen `sweet`.
  - `409` with `items` removes only that type.
  - A product without variants is not rendered.
- `make test-web`, typecheck, lint and `make size` (customer route ≤ 120 KB gzip) pass.
- Check at 360 px and 390 px:
  - no horizontal scroll;
  - every control is ≥ 44 px;
  - IME typing in search is not interrupted (do not remount the input on each keystroke).

## Risks

- **IME and focus:** switching views must not remount the search input while typing. Keep the input element stable across the result and tile states, as the mockup's fix did.
- **Cart complexity:** line identity is the index, and merges shift indexes. Return focus to the surviving line explicitly and test it.
