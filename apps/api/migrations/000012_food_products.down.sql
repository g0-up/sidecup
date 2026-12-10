-- Mất dữ liệu: xoá mọi món đồ ăn (chỗ trong menu xoá trước vì khoá ngoại không cascade; loại và danh mục
-- cascade theo món), loại 'none' còn sót và giá riêng của đồ ăn trong menu. Đơn đã đặt giữ nguyên vì dòng đơn là JSON chụp lại.
-- Lùi phiên bản ở production thì khôi phục bản sao lưu, không chạy file này (docs/runbook.md).

DELETE FROM menu_items WHERE product_id IN (SELECT id FROM products WHERE kind = 'food');
DELETE FROM products WHERE kind = 'food';
DELETE FROM product_variants WHERE temperature = 'none';

ALTER TABLE menu_items DROP COLUMN price;

ALTER TABLE product_variants
    DROP CONSTRAINT product_variants_none_check,
    DROP CONSTRAINT product_variants_temperature_check,
    ADD CONSTRAINT product_variants_temperature_check CHECK (temperature IN ('cold', 'hot'));

ALTER TABLE products DROP COLUMN kind;
