-- Mất dữ liệu: xoá mọi đợt giảm giá toàn menu và phần giảm đã ghi trên đơn (tổng tiền của đơn không đổi).
-- Lùi phiên bản ở production thì khôi phục bản sao lưu, không chạy file này (docs/runbook.md).

ALTER TABLE orders
    DROP CONSTRAINT orders_menu_discount_check,
    DROP COLUMN menu_discount_snapshot,
    DROP COLUMN menu_discount_total;
DROP TABLE menu_discount_partners;
DROP TABLE menu_discounts;
