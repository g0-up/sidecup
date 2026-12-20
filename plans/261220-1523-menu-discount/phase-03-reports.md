---
phase: 3
title: "Báo cáo chủ quán"
status: completed
priority: P2
effort: "0.25d"
dependencies: [2]
---

# Phase 3: Báo cáo chủ quán

## Mục tiêu

Báo cáo hoa hồng theo quán, và bản xuất gửi chủ quán qua Zalo, hiện riêng tổng giảm toàn menu và số đơn được giảm. Doanh thu (`SUM(total)`) và hoa hồng giữ nguyên công thức.

## File

- Sửa `apps/api/internal/features/reports/dto.go`: `CommissionLine`, `CommissionTotal`
- Sửa `apps/api/internal/features/reports/repository.go`: các câu SUM quanh dòng 38 và 137
- Sửa `apps/api/internal/features/reports/export.go`: `ExportText`
- Sửa test của reports: repository/integration và export
- Sửa `apps/web/src/features/admin-reports/`: `api.ts` (kiểu) và các component bảng; cùng `page.test.tsx`

## Các bước

- [x] Thêm `MenuDiscountTotal int64 json:"menu_discount_total"` và `MenuDiscountCount int json:"menu_discount_count"` vào cả `CommissionLine` và `CommissionTotal`.
- [x] Repository: trên đúng tập đơn đã thu dùng để tính doanh thu, thêm `COALESCE(SUM(menu_discount_total),0)` và `COUNT(*) FILTER (WHERE menu_discount_total > 0)`. Không đổi điều kiện WHERE.
- [x] `ExportText`: ngay sau dòng "Đơn đã thu tiền … Doanh thu …", in thêm `Giảm giá toàn menu: −{FormatVND(total)} ({n} đơn)`, chỉ khi tổng lớn hơn 0.
- [x] Web admin-reports: thêm cột "Giảm toàn menu" (hiện `−X` và số đơn, hoặc "—" khi bằng 0) cho từng dòng và dòng tổng.

## Kiểm chứng

- `cd apps/api && ak host gate -- go test ./internal/features/reports/...` gồm:
  - kỳ có đơn giảm và không giảm trộn lẫn cho ra tổng và số đơn đúng;
  - đơn chưa thu hoặc không giao được không tính vào;
  - bản xuất có dòng mới khi lớn hơn 0 và giữ nguyên chữ cũ khi bằng 0.
- `cd apps/web && ak host gate -- pnpm vitest run src/features/admin-reports`

## Rủi ro và rollback

- Có thể một test so chuỗi xuất cũ đúng từng ký tự: khi tổng bằng 0, chuỗi không đổi nên test đó vẫn qua.
- Rollback: revert commit. Không có migration.
