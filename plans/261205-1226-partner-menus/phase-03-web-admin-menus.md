---
phase: 3
title: "Web: Menu screen, duplicate dialog, partner and product forms"
status: completed
priority: P1
effort: "1d"
dependencies: [2]
---

# Phase 3: Web — Menu screen, duplicate dialog, partner and product forms

## Goal

The seller manages menus at `/seller/menus` and `/seller/menus/:id`, duplicates a menu through a name dialog, picks a partner's menu from a select, and ticks a product's menus in the product form. Builds against MSW so it can start once the phase-2 contract is fixed.

## Files to Create / Modify

- Create: `apps/web/src/features/admin-menus/api.ts` — types `MenuSummary`, `MenuDetail`, `MenuItemInput {product_id, price: number | null}`; `menusKey`, `menuKey(id)`; `listMenus`, `getMenu`, `createMenu`, `updateMenu`, `deleteMenu`, `duplicateMenu(id, name)` via `request` from `@/shared/api/http`.
- Create: `apps/web/src/features/admin-menus/routes.ts` — `menus`, `menus/:id` (lazy, like `admin-partners/routes.ts`).
- Create: `apps/web/src/features/admin-menus/pages/list.tsx` — `Table stacked`: Tên, Số món, Số quán, actions Sửa (link), Nhân bản (dialog), Xoá (`AlertDialog` confirm; disabled with hint "Đang có quán dùng" when `partner_count > 0`; a 409 still shows the server message). "Thêm menu" opens the same name dialog in create mode, then navigates to the new menu.
- Create: `apps/web/src/features/admin-menus/pages/detail.tsx` — name input; catalog table from `listProducts` (all products, catalog `sort, name` order): checkbox "Có trong menu", tên, giá gốc (`formatVND`), ô "Giá menu" (number input, placeholder = catalog price, disabled when unchecked, empty = `null`), `Badge` "Hết món" when `!available`; "Quán đang dùng" list linking to `/seller/partners/:id`; "Lưu" sends the whole `items` list; "Nhân bản" opens the dialog. Server field errors map to the fields (`server-errors.ts` pattern from `admin-products`).
- Create: `apps/web/src/features/admin-menus/components/menu-name-dialog.tsx` — `Dialog` with one input; props `{mode: "create" | "duplicate", defaultName, onSubmit}`; duplicate default `"${name} (bản sao)"`; shows `fields.name` error inline; submit disabled while pending; on success navigate to `/seller/menus/:newId` and toast "Đã nhân bản menu" / "Đã tạo menu".
- Create: tests `apps/web/src/features/admin-menus/{pages/detail.test.tsx, components/menu-name-dialog.test.tsx}`.
- Modify: `apps/web/src/app/routes/seller.tsx` — register `menusRoutes`.
- Modify: `apps/web/src/app/seller-layout.tsx` — `NAV` gains `{ to: "/seller/menus", label: "Menu" }` after "Món".
- Modify: `apps/web/src/features/admin-partners/api.ts` — `Partner.menu_id`, `PartnerInput.menu_id`; remove `hidden_product_ids`.
- Modify: `apps/web/src/features/admin-partners/components/partner-form.tsx` (+ `partner-form.test.tsx`) — zod `menu_id: z.string().min(1, "Chọn menu")`; `Select` from `@/shared/ui/select` fed by `listMenus`; new partner defaults to the only menu if there is one, else to "Menu chung" if present, else empty; link "Quản lý menu" to `/seller/menus`. Replace `"hidden_product_ids"` in `FIELDS`.
- Delete: `apps/web/src/features/admin-partners/components/hidden-products-picker.tsx`.
- Modify: `apps/web/src/features/admin-partners/pages/detail.tsx` — replace the hidden-products row with "Menu: <name>" linking to `/seller/menus/:menu_id`.
- Modify: `apps/web/src/features/admin-products/api.ts` — `Product.menu_ids: string[]`; `ProductInput.menu_ids?: string[]`.
- Modify: `apps/web/src/features/admin-products/components/product-form.tsx` (+ `page.test.tsx`) — "Có trong menu" checkbox group from `listMenus`; new product: none ticked; edit: ticked from `product.menu_ids`; always send `menu_ids`. Invalidate `menusKey` after save (item counts change).
- Modify: `apps/web/src/mocks/admin-handlers.ts` — state `menus: {id, name, items, created_at, updated_at}[]` seeded with "Menu chung" holding all mock products; handlers for every phase-2 route including 409/422 cases; partners carry `menu_id`; products carry `menu_ids`.

## Tasks & Steps

1. API module and MSW handlers first; `pnpm typecheck` shows every remaining `hidden_product_ids` use.
2. Menu list and name dialog; wire routes and nav.
3. Menu detail with the catalog table. Keep form state as `Record<productId, {in: boolean; price: string}>`; build `items` on submit (`price === "" ? null : Number(price)`), validate `0..10_000_000` client-side with the same message as the API.
4. Partner form select and detail row; delete the picker.
5. Product form menu checkboxes.
6. Follow `docs/design.md` seller rules: 44 px targets (checkbox rows are full-height labels), stacked table under `sm` with visible labels for "Giá gốc" and "Giá menu", inputs 16 px.
7. Tests:
   - `menu-name-dialog.test.tsx`: duplicate mode prefills "`Menu chung (bản sao)`"; server 422 `fields.name` shows inline and keeps the dialog open; success calls navigate with the new id.
   - `detail.test.tsx`: unchecking disables the price input and drops the item from the PUT body; empty price sends `null`; sold-out product shows "Hết món" and can be ticked.
   - `partner-form.test.tsx`: submit without a menu shows "Chọn menu"; body contains `menu_id`, not `hidden_product_ids`.
   - products `page.test.tsx`: new product sends `menu_ids: []` by default and the ticked ids when ticked.

## Verification

- `cd apps/web && pnpm typecheck && pnpm test && pnpm lint && pnpm build`.
- `make size` still passes (no customer route touched; confirms admin code stays out of customer chunks).
- Manual with `VITE_USE_MOCK=1 pnpm dev` and with `make dev`: create, edit, duplicate, delete a menu; assign it to a partner; customer page `/t/DEVTEST001` reflects it.
- Review seller screens against `docs/review.md` at phone and desktop widths.
