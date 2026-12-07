---
phase: 3
title: "Web seller: Bảng giá, Chi tiết, menu prices"
status: completed
priority: P1
effort: "1d"
dependencies: [2]
---

# Phase 3: Web seller

## Goal

Replace the product table at `/seller/products` with the Bảng giá screen from the mockup (seller phone, "Bảng giá" tab). Strip the full form down to product fields. Give the menu editor per-type prices.

## Requirements

### API client (`features/admin-products/api.ts`)

- Types: `Variant`, `Product` (with `variants`), `ProductInput`, `VariantInput`.
- Functions:
  - `listProducts`, `createProduct`, `updateProduct`;
  - `putVariant(id, temperature, input)`, `deleteVariant(id, temperature)`, `setVariantAvailability(id, temperature, available)`.
- Each mutation returns the product view. Write it into the `productsKey` cache with `setQueryData` (map by id), so a cell updates without a refetch.

### Bảng giá (`features/admin-products/page.tsx` and new components)

- **Page:** title "Bảng giá"; tab title `Bảng giá — Gọi nước`. The subtitle reads "Chạm ô để sửa giá, ml; gạt công tắc khi hết."
- **Grouping:** products grouped by category in `categories` sort order (reuse the admin categories query). A product with several categories appears under each. Products with none go under "Chưa có danh mục", which comes last.
- **`new-product-row.tsx`:**
  - Inputs: name (required, ≤ the API limit), a category select (default: the first category, or none) and "+ Tạo".
  - It creates the product with `category_ids: [chosen]` and `menu_ids`: every menu id from `listMenus` (the default recorded in plan.md).
  - Errors are shown inline (`server-errors.ts`).
  - After create, the new row has two empty cells and focus moves to its ❄️ cell.
- **`price-row.tsx`:** name (and "Chưa bán" muted when there are no types), "Chi tiết ›" (opens the existing form dialog), and two `variant-cell.tsx`.
- **`variant-cell.tsx`:**
  - A filled cell shows `25.000đ · 500ml` coloured with `text-temp-cold`/`text-temp-hot` on the `-bg` token, plus a Switch labelled "Đang bán"/"Hết" that calls `setVariantAvailability`.
  - An empty cell is a dashed button, "+ Thêm lạnh" / "+ Thêm nóng".
  - Targets are `h-11` (sellers use phones).
- **`variant-sheet.tsx`:**
  - Use the shared `BottomSheet` if the seller side already uses it; otherwise use the admin Dialog the form uses (`product-form.tsx`).
  - Fields:
    - ml (number, default 500 cold / 360 hot for a new type);
    - Giá (number, required);
    - "Khách chọn lượng đá" (Switch, cold only, default on).
  - Validation with zod: ml 1–5000, price 0–10 000 000. The messages match the API.
  - Buttons:
    - "Thêm" (new) or "Lưu" (existing).
    - "Bỏ loại" (existing only) is `outline text-destructive`. The second step shows "Bỏ loại lạnh khỏi món?" with "Giữ lại" (focused) and a solid "Bỏ loại".
- **Removals:**
  - Delete `components/product-row.tsx` and `hooks/use-toggle-availability.ts`.
  - Replace them with a variant-availability hook if one is still useful. Otherwise call the mutation from the cell.

### Chi tiết form (`components/product-form.tsx`)

- Keep: name, image, has_sweet ("Khách chọn độ ngọt"), sort, categories, menus.
- Remove: price, available, has_ice, temperature, volume and the pairing combobox, with their zod fields and server-error mappings.
- Show a read-only line with the current types ("❄️ 500ml · 25.000đ, 🔥 360ml · 22.000đ") and the hint "Sửa giá và ml ở Bảng giá".

### Navigation

`app/seller-layout.tsx` labels `/seller/products` as "Bảng giá". The route path does not change.

### Menu editor (`features/admin-menus/pages/detail.tsx`, `api.ts`)

- The row state becomes `{in, cold: string, hot: string}`. The request sends `cold_price`/`hot_price`, parsed with the existing `parsePrice`.
- Each product row shows one price input per existing type:
  - labelled "❄️ Lạnh" / "🔥 Nóng" (`sm:sr-only` on desktop, as today);
  - placeholder is the type's base price;
  - aria-describedby is the row badge.
- A product with no types shows "Chưa có loại" and no inputs. It can still be ticked.
- Update `detail.test.tsx` and `list.test.tsx` fixtures.

### Mocks (`src/mocks/admin-handlers.ts`, `src/mocks/db.ts` seller part)

- Products carry `variants`.
- Add the three variant routes.
- Menu items use `cold_price`/`hot_price`.

## Files

- **Modify:**
  - `apps/web/src/features/admin-products/{api.ts,page.tsx,page.test.tsx,api.test.ts,server-errors.ts}`
  - `apps/web/src/features/admin-products/components/product-form.tsx`
  - `apps/web/src/features/admin-menus/{api.ts,pages/detail.tsx,pages/detail.test.tsx}`
  - `apps/web/src/app/seller-layout.tsx`
  - `apps/web/src/mocks/{admin-handlers.ts,db.ts}`
- **Create:** `apps/web/src/features/admin-products/components/{new-product-row,price-row,variant-cell,variant-sheet}.tsx`.
- **Delete:** `apps/web/src/features/admin-products/components/product-row.tsx`, `apps/web/src/features/admin-products/hooks/use-toggle-availability.ts`.

## Validation

`page.test.tsx` cases (rewrite the existing file):

- groups by category, including "Chưa có danh mục";
- creating "Bạc xỉu" in "Cà phê" sends `menu_ids` = all menus and shows two empty cells;
- tapping "+ Thêm lạnh", entering 500/25000 and Thêm sends `PUT …/variants/cold` and the cell shows "25.000đ · 500ml";
- the hot sheet has no ice switch;
- ml 0 shows an error and sends no request;
- the switch sends `PATCH …/availability` and the cell reads "Hết";
- "Bỏ loại" needs the confirm step, and "Giữ lại" keeps the type;
- Chi tiết opens the form with no price fields.

Also: `detail.test.tsx` covers per-type placeholders, sending `cold_price`/`hot_price`, and the "Chưa có loại" row.

`pnpm` typecheck, lint and `make test-web` pass. Check by hand at 360 px: no horizontal scroll, and the two cells fit side by side.

## Risks

- **Many categories × products** on one screen: plain rendering is fine at tiendouong's size (tens of products). Do not add virtualization.
- **Stale cache after a concurrent edit on another device:** react-query refetch on focus covers it. Mutations write their own result.
