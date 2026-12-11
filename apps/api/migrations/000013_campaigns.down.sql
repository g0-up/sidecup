-- Mất dữ liệu: xoá mọi ưu đãi, liên kết ưu đãi–quán, phần giảm và bản sao ưu đãi trên đơn.
-- Lùi phiên bản ở production thì khôi phục bản sao lưu, không chạy file này (docs/runbook.md).

DROP INDEX orders_campaign_created_idx;
ALTER TABLE orders
    DROP CONSTRAINT orders_min_payable_check,
    DROP CONSTRAINT orders_campaign_discount_check,
    DROP CONSTRAINT orders_campaign_snapshot_check,
    DROP CONSTRAINT orders_discount_check,
    DROP COLUMN campaign_snapshot,
    DROP COLUMN campaign_id,
    DROP COLUMN subtotal;

DROP TABLE campaign_partners;
DROP TABLE campaigns;
