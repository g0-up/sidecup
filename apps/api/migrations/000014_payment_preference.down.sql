-- Mất dữ liệu: xoá lựa chọn cách trả của khách trên mọi đơn.
-- Lùi phiên bản ở production thì khôi phục bản sao lưu, không chạy file này (docs/runbook.md).

ALTER TABLE orders DROP COLUMN payment_preference;
