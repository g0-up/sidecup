-- Mất dữ liệu: bỏ danh mục, liên kết món–danh mục, loại món và dung tích. Đơn cũ vẫn giữ khoá
-- "temperature"/"volume_ml" trong items (JSONB), code cũ bỏ qua.
-- Lùi phiên bản ở production thì khôi phục bản sao lưu, không chạy file này (docs/runbook.md).

DROP TABLE product_categories;
DROP TABLE categories;
ALTER TABLE products DROP COLUMN volume_ml, DROP COLUMN temperature;
