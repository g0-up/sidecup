---
phase: 4
title: "Web: Sale page and café form"
status: pending
priority: P1
effort: "0.5d"
dependencies: [2]
---

# Phase 4: Web — Sale page and café form

## Goal

Match mockups A and B: a "Sale" page with create/edit/turn-off, and the café list and form aware of sales.

## Files

- Create `apps/web/src/features/admin-sales/{api.ts, routes.ts, format.ts?}`, `pages/list.tsx`, `components/sale-form.tsx`, `components/sale-form.test.tsx`.
- Modify `apps/web/src/app/routes/seller.tsx` (spread `salesRoutes`), `apps/web/src/app/seller-layout.tsx` (`NAV` gets `{ to: "/seller/sales", label: "Sale" }` right after "Quán").
- Modify `apps/web/src/features/admin-partners/{api.ts, components/partner-form.tsx, pages/list.tsx, pages/detail.tsx}` and add `components/partner-form.test.tsx` cases (or extend the existing test).
- Modify `apps/web/src/mocks/{admin-handlers.ts, db.ts?}`: `state.sales`, sales handlers, partner sale fields and the deactivation guard.

## Requirements

### Sale page (`/seller/sales`, mockup A)

- Title "Sale — Gọi nước", `h1` "Sale", subtitle "Người giới thiệu quán. Sale không đăng nhập; hoa hồng tính trên đơn đã thu tiền của các quán họ phụ trách."
- Button "Thêm sale" opens the dialog.
- `<Table stacked>` columns: Sale (name, button-styled link opening edit), Trạng thái (`Badge` "Đang hoạt động" / secondary "Đã tắt"), Kỳ trả, Quán phụ trách (chips "Quán Mây · 5%"; "Chưa có quán" muted). Active first, then name.
- Empty state: "Chưa có sale nào. Bấm “Thêm sale” để bắt đầu."
- Dialog (`sale-form.tsx`, react-hook-form + zod like the partner form): Tên sale (1..100), Kỳ trả (Theo tuần / Theo tháng, default month), switch "Đang hoạt động". Edit mode shows the assigned cafés read-only with a line "Gán hoặc bỏ quán trong form của từng quán." and a link "Quán" to `/seller/partners`.
- Turning the switch off in edit mode shows an inline note (not a blocking confirm): "Tắt sale: các đơn thu tiền từ giờ không tính hoa hồng cho sale này. Quán vẫn giữ liên kết và có thể ngừng hợp tác."
- Server `fields.name` duplicates map onto the name field via `applyServerErrors`.
- Invalidate `salesKey` and `partnersKey` after save (café view carries `sale_active`).

### Café list and detail (mockup B)

- New column "Sale" after "Hoa hồng": "{sale name} · {rate}%" or "—"; inactive sale adds "(đã tắt)" in muted text. Stacked layout: own row under the rate row.
- Detail `<dl>` gains "Sale" with the same text.

### Café form (mockup B)

- Under the rate/period row, a group "Sale phụ trách":
  - `Select` "Sale": first item "Không có sale", then active sales by name; if the café's current sale is inactive, include it as "{name} (đã tắt)".
  - When a sale is chosen: input "% cho sale" (same zod rule as the café %, required), hint "Tính trên tổng tiền đơn, cộng thêm, không trừ vào phần của quán."
  - Choosing "Không có sale" hides and clears the % field.
  - While the form's active switch is off, the select offers only "Không có sale" plus the café's existing link if that sale is already off; a hint reads "Quán đã ngừng hợp tác: bật lại quán để gán sale." Turning the switch off after picking a different sale resets the select to the stored link (or "Không có sale").
- Active switch: when the stored café is active and the chosen sale is active, the switch is disabled and a note under it reads "Quán đang gán cho sale {name}. Tắt sale hoặc chọn “Không có sale” trước khi ngừng hợp tác." with a link "Mở trang Sale". Selecting "Không có sale" enables it immediately (unsaved form state), matching the server rule.
- Server `fields.active`, `fields.sale_id`, `fields.sale_commission_rate` map to the fields (`{sale_commission_rate: "sale_commission_percent"}` alias).
- `PartnerInput` always sends `sale_id` (string or null) and `sale_commission_rate` (number or null).

### Mocks

- `state.sales` seeded with two sales (one active with two cafés at different rates, one inactive) so the dev app shows every state.
- Handlers validate like the API: duplicate name → 422; partner deactivation guard → 422 `fields.active`; new sale on an inactive café → 422 `fields.sale_id`.

## Tasks

- [x] `admin-sales` feature, route, nav item.
- [x] Partner api types, list column, detail row, form group and switch guard.
- [x] MSW handlers and seed.
- [x] Unit tests (vitest + Testing Library):
  - sale form: validation messages, duplicate name from server shows on the field;
  - partner form: % field appears only with a sale; the switch is disabled with the note when the sale is active and becomes enabled after "Không có sale"; payload sends nulls when no sale; with the switch off the select offers no new sale.

## Verification

- `cd apps/web && pnpm test && pnpm typecheck && pnpm lint` (or `make lint`).
- `pnpm dev` with MSW: walk mockup A and B flows by hand at 375 px and desktop.

## Risk and rollback

- The café dialog grows; keep the sale group compact (one row on ≥ sm: select + %).
