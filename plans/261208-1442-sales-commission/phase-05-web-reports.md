---
phase: 5
title: "Web: reports by sale and adjustments"
status: pending
priority: P1
effort: "0.5d"
dependencies: [3, 4]
---

# Phase 5: Web — reports by sale and adjustments

## Goal

Match mockup C: the Hoa hồng tab can show "Theo quán" (today) or "Theo sale", with expandable per-café rows, and adjustments can target a café or a sale.

## Files

- Modify `apps/web/src/features/admin-reports/{api.ts, period.ts, page.tsx}`.
- Modify `components/{report-filters.tsx, adjustment-form.tsx, adjustment-list.tsx}`.
- Create `components/sale-commission-table.tsx` + `.test.tsx`.
- Extend `period.test.ts` for the new params.
- Modify `apps/web/src/mocks/admin-handlers.ts` (`/reports/sale-commission`, adjustments with `sale_id`).

## Requirements

- **View toggle.** A segmented control "Theo quán | Theo sale" at the top of the Hoa hồng tab, stored in the URL search param `view=sale` so reload and back keep it. Funnel tab unchanged.
- **Filters.** `ReportFilter` gains `saleId: string | null`. In sale view the first select is "Sale" ("Tất cả sale" + sales, inactive ones suffixed "(đã tắt)"), the help line says "Mỗi sale tính theo kỳ trả của sale đó (tuần: T2–CN, tháng: ngày 1 – cuối tháng)." `saleCommissionParams(f)` mirrors `commissionParams`.
- **Sale table** (`<Table stacked>`): columns Sale, Kỳ, Đơn thu tiền, Doanh thu, Hoa hồng, Điều chỉnh, Phải trả; footer "Tổng". Each sale row has a disclosure button (`aria-expanded`, `aria-controls`, label "Xem {n} quán của {sale}") that reveals sub-rows: café name, "% tại quán" (current rate, or "Đã chuyển" when `assigned=false`), đơn, doanh thu, hoa hồng. Inactive sale shows a secondary badge "Đã tắt". Empty: "Chưa có số liệu trong khoảng thời gian này."
- **Export actions** are hidden in sale view (non-goal).
- **Adjustment form.** First field is a two-option toggle "Quán | Sale"; the select below lists cafés or sales accordingly ("Chọn quán" / "Chọn sale"). Default target follows the view and the selected filter. Success toast "Đã ghi điều chỉnh {amount} cho {name}". Server `fields.order_code` message shows on the field.
- **Adjustment list.** Shows the target name with a small "Sale" badge for sale rows; filtered by `saleId` in sale view (`adjustmentParams` handles `sale_id` the same way as `partner_id`).
- Invalidate `reportsKey` after an adjustment (already the case).

## Tasks

- [x] API client: `getSaleCommission`, types `SaleCommissionLine`, `SaleCommissionPartner`, `SaleCommissionReport`; `Adjustment` nullable partner fields + sale fields; `AdjustmentInput` with `partner_id?`/`sale_id?`.
- [x] Period helpers + tests.
- [x] Toggle, filters, sale table, adjustment form/list changes.
- [x] MSW handler computing rows from mock orders + adjustments.
- [x] Unit tests: sale table renders totals and toggles sub-rows; "Đã chuyển" label; adjustment form switches target list and posts `sale_id`.

## Verification

- `cd apps/web && pnpm test && pnpm typecheck && make lint`.
- Manual at 375 px and desktop against mockup C.

## Risk and rollback

- `page.tsx` is the only owner of filter state; keep the view toggle there to avoid a second source of truth.
