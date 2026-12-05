-- Mất dữ liệu: bỏ mọi cặp món nóng–lạnh; món, đơn và danh mục giữ nguyên.
-- Lùi phiên bản ở production thì khôi phục bản sao lưu, không chạy file này (docs/runbook.md).

DROP INDEX IF EXISTS products_group_temperature_key;
ALTER TABLE products DROP COLUMN IF EXISTS group_id;
