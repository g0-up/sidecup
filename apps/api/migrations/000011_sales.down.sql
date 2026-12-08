-- Mất dữ liệu: xoá mọi điều chỉnh của sale, hoa hồng sale đã ghi trên đơn, liên kết quán–sale và bảng sales.
-- Lùi phiên bản ở production thì khôi phục bản sao lưu, không chạy file này (docs/runbook.md).

DELETE FROM adjustments WHERE sale_id IS NOT NULL;
DROP INDEX adjustments_sale_created_at_idx;
ALTER TABLE adjustments
    DROP CONSTRAINT adjustments_target_check,
    DROP COLUMN sale_id,
    ALTER COLUMN partner_id SET NOT NULL;

DROP INDEX orders_sale_paid_at_idx;
ALTER TABLE orders
    DROP CONSTRAINT orders_sale_snapshot_check,
    DROP COLUMN sale_id,
    DROP COLUMN sale_commission_rate,
    DROP COLUMN sale_commission_amount;

DROP INDEX partners_sale_id_idx;
ALTER TABLE partners
    DROP CONSTRAINT partners_sale_rate_check,
    DROP COLUMN sale_id,
    DROP COLUMN sale_commission_rate;

DROP TABLE sales;
