---
phase: 3
title: "Web: categories screen, product form, customer menu, order labels"
status: completed
priority: P1
effort: "9h"
dependencies: [2]
---

# Phase 3: Web

## Goal

- The seller manages categories, and sets each product's type, volume and categories.
- The customer browses by category chips and sections, and can search.
- Every order line shows temperature and volume.

## Shared helper

`src/shared/lib/product-badge.ts`:

```ts
export type Temperature = "hot" | "cold";
export function badgeText(t: Temperature | null | undefined, volumeMl: number | null | undefined): string
// "Nóng · 360ml", "Lạnh", "" when both are missing (old order lines)
export const TEMP_ICON = { hot: "🔥", cold: "❄️" } as const;
```

The customer list, the seller product row and `itemOptions` all use it, so the wording lives in one place.

## Changes

### 1. Shared order labels

In `src/shared/api/orders.ts`:

- `OrderItem` gains `temperature?: Temperature | null` and `volume_ml?: number | null`.
- `itemOptions` puts the temperature/volume text first, so it reads "Nóng · 360ml · Ít ngọt".
- `order-items.tsx` and `order-card.tsx` pick this up without changes. Add a test in an existing orders test, or a small new test next to `orders.ts`, that covers:
  - an old line, which keeps today's text;
  - a hot 360ml line.

### 2. Seller categories (new `src/features/admin-categories/`)

- **`api.ts`:** `categoriesKey`, `listCategories`, `createCategory`, `updateCategory`, `deleteCategory`. Follow `admin-menus/api.ts`.
- **`pages/list.tsx`:** a table/stacked list with Tên, Thứ tự, Số món, a Sửa button, and Xoá behind a confirmation dialog: "Xoá danh mục X? Các món vẫn còn, chỉ bỏ khỏi danh mục này."
  - **Empty state:** "Chưa có danh mục. Thêm danh mục để khách tìm món nhanh hơn."
  - **Add/edit:** one dialog with Tên (required, ≤ 50 characters) and Thứ tự (a number, default 0, hint "Số nhỏ hiện trước").
    - A 422 `fields.name` error shows inside the dialog, as `MenuNameDialog` does.
  - **On success:** invalidate `categoriesKey` and `productsKey`.
- **Routing:** a route in `src/app/routes/seller.tsx`, with `/seller/categories` lazily loaded like `menus`.
- **Nav:** add "Danh mục" to `NAV` in `src/app/seller-layout.tsx`, between "Món" and "Menu".

### 3. Product form and row

**`admin-products/api.ts`:** `Product` and the input type gain `temperature`, `volume_ml` and `category_ids`.

**`components/product-form.tsx`:**

- **New fields:** zod adds `temperature: z.enum(["hot","cold"])`, `volume_ml`, and `category_ids: z.array(z.string())`. Add the three names to `FIELDS` so server 422s map to them.
  - `volume_ml` is an optional integer from 1 to 5000. An empty input becomes `null`. The error message is "Dung tích từ 1 đến 5000 ml".
- **Loại:** a radio group, "Lạnh" or "Nóng". The default is `product?.temperature ?? "cold"`.
  - Choosing Nóng sets `has_ice=false` and disables the "Có đá" checkbox, with the hint "Món nóng không có đá".
  - Switching back to Lạnh re-enables the checkbox but leaves it unticked.
- **Dung tích (ml):** a numeric input with `inputMode="numeric"` and the placeholder "VD: 500".
- **Danh mục:** a checkbox list, copied from the `menu_ids` block. Load it from `listCategories`.
  - If there are no categories, show the link "Thêm danh mục" to `/seller/categories`.
  - While categories are loading, do not send `category_ids`. This mirrors the save-guard idea of `menu_ids`. Check how `menu_ids` handles that today and follow it.

**`components/product-row.tsx`:** show `TEMP_ICON + badgeText` under the name.

### 4. Customer menu

**`api.ts`:**

- `MenuProduct` gains `temperature`, `volume_ml` and `category_ids`.
- `Menu` gains `categories: {id, name}[]`.
- `MenuUpdate` gains `categories?`.

**`hooks/use-menu.ts`:** merge `categories: upd.categories ?? s.menu.categories`.

**`search.ts`** (pure functions, with tests):

- `fold(s)`: NFD, strip combining marks, map `đ` to `d`, lowercase, and remove whitespace.
- `matches(p, query)` folds `p.name + badgeText(...)` and checks it includes the folded query.
- `groupByCategory(products, categories)` returns `{id, name, products}[]`:
  - Categories come in the given order, each holding its products in menu order.
  - A trailing `{id: "other", name: "Khác"}` holds the uncategorised products and is omitted when empty.
  - Categories left empty are dropped.
  - When `categories` is empty, return a single group with `id: "all"` and no heading.

**`components/category-bar.tsx`:**

- A horizontally scrollable `nav` of chip buttons, `sticky top-0`, sitting under the header.
- The `aria-label` is "Danh mục". The active chip has `aria-current="true"`, and each chip is at least 44 px tall.
- Clicking a chip scrolls its section into view with `scrollIntoView({block: "start"})`.
- Each section has `scroll-margin-top` equal to the bar height.
- **Active chip:** use an `IntersectionObserver` on the section headings when one is available. Guard it with `typeof IntersectionObserver !== "undefined"`.

**`page.tsx`:**

- Add a search input above the list: `type="search"`, `aria-label="Tìm món"`, the placeholder "Tìm món…", and a clear button.
- **With a query:** show a flat `ProductList` of the matching products, each once.
  - With no results, show "Không tìm thấy món phù hợp".
  - Hide the category bar while searching.
- **Without a query:** show the `CategoryBar` (only when there are at least two groups), then one section per group. Each section has an `h2` heading and a `ProductList`. The `"all"` group has no heading.

**`components/product-list.tsx`:**

- Show the badge line under the name: "🔥 Nóng · 360ml", then the price. Keep "Hết món" as is.
- Keep `aria-label="Menu"` only on the flat list. Sections pass `aria-labelledby` pointing at their heading, so the existing tests keep finding the right list.

**`components/product-sheet.tsx`:** show the badge under the title. The ice choice already follows `has_ice`.

**The cart is unchanged**, because lines are keyed by product id.

### 5. Mocks

- **`src/mocks/admin-handlers.ts`:**
  - Add category CRUD over an in-memory list. A duplicate name returns 422 `fields.name`.
  - Products carry `temperature`, `volume_ml` and `category_ids`.
- **`src/mocks/db.ts` and `customer-handlers.ts`:**
  - Add sample categories, for example "Cà phê" and "Trà".
  - Include one hot product with a volume, and one product in two categories.
  - Return `categories` in the menu response.
- **`src/mocks/seller-handlers.ts`:** add one order line with `temperature`/`volume_ml` to an order.

## Tests (vitest)

- **`search.test.ts`:**
  - `fold`: "Cà phê" matches "ca phe", "CA PHE" and "caphe"; "ca cao" matches "Cacao"; "đ" matches "d".
  - `groupByCategory`: multi-category, "Khác", empty-category drop, no-categories → `"all"`.
- **`customer-menu/page.test.tsx`:**
  - The sections render with headings.
  - A product appears in two sections.
  - Typing "ca cao" shows the flat list with no duplicates; clearing it restores the sections.
  - Typing "nóng" shows only the hot products.
  - The badge text is visible.
  - Clicking a chip calls `scrollIntoView`, mocked on `Element.prototype`.
- **`admin-products/page.test.tsx`:**
  - Choosing Nóng disables and unticks "Có đá".
  - The volume 6000 shows an error and is not sent.
  - The category checkboxes send `category_ids`.
- **`admin-categories/pages/list.test.tsx`:**
  - Creating a category works.
  - A duplicate name shows the error in the dialog.
  - Deleting a category asks for confirmation and removes the row.
- **Orders labels:** an old line keeps today's text; a new line has "Nóng · 360ml" first.

## Verification

- `pnpm -C apps/web typecheck`, `pnpm -C apps/web test` and `pnpm -C apps/web lint` (if defined) pass.
- `pnpm -C apps/web build` and its size budget pass.
  - The build directory was root-owned last time. If `EACCES` recurs, build into a scratch `outDir` or fix the ownership with the user's consent, and do not skip the budget silently.

## Risks

- **Sticky offset:** the header height differs when the ordering banner shows. Measure the bar with a ref and set the CSS variable `--bar-h` instead of hard-coding it.
- **Over-matching:** removing whitespace in `fold` can over-match short queries ("ca" matches many things). This is acceptable for a menu of about 30–50 items.
