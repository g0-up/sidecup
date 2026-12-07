-- Mất dữ liệu: không tách lại cặp món đã gộp. Mỗi món giữ một loại (lạnh nếu có, còn không thì nóng);
-- giá và dung tích loại còn lại bị bỏ. Món chưa có loại nào thành giá 0, hết hàng. Menu giữ một giá
-- (giá riêng của đúng loại món còn giữ; loại kia bị bỏ). Mọi món trở lại không ghép (group_id NULL).
-- Lùi phiên bản ở production thì khôi phục bản sao lưu, không chạy file này (docs/runbook.md).

ALTER TABLE products
    ADD COLUMN price       bigint  NOT NULL DEFAULT 0 CHECK (price >= 0),
    ADD COLUMN has_ice     boolean NOT NULL DEFAULT true,
    ADD COLUMN available   boolean NOT NULL DEFAULT true,
    ADD COLUMN temperature text    NOT NULL DEFAULT 'cold' CHECK (temperature IN ('hot', 'cold')),
    ADD COLUMN volume_ml   integer CHECK (volume_ml BETWEEN 1 AND 5000),
    ADD COLUMN group_id    uuid NULL;

UPDATE products p
SET price = v.price, has_ice = v.has_ice, available = v.available,
    temperature = v.temperature, volume_ml = v.volume_ml
FROM (SELECT DISTINCT ON (product_id) * FROM product_variants
      ORDER BY product_id, temperature = 'hot') v
WHERE v.product_id = p.id;

UPDATE products p SET available = false
WHERE NOT EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id);

ALTER TABLE products ALTER COLUMN price DROP DEFAULT;

CREATE UNIQUE INDEX products_group_temperature_key
    ON products (group_id, temperature) WHERE group_id IS NOT NULL;

ALTER TABLE menu_items ADD COLUMN price bigint CHECK (price IS NULL OR price >= 0);
UPDATE menu_items mi
SET price = CASE p.temperature WHEN 'cold' THEN mi.cold_price ELSE mi.hot_price END
FROM products p
WHERE p.id = mi.product_id;
ALTER TABLE menu_items DROP COLUMN cold_price, DROP COLUMN hot_price;

DROP TABLE product_variants;
