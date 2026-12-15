-- Mất dữ liệu: bỏ tên, địa chỉ khách và số phút người bán hẹn trên mọi đơn.
-- Lùi phiên bản ở production thì khôi phục bản sao lưu, không chạy file này (docs/runbook.md).

ALTER TABLE orders
    DROP COLUMN eta_minutes,
    DROP COLUMN customer_address,
    DROP COLUMN customer_name;
