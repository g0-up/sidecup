-- Một món có tối đa hai loại phục vụ (lạnh, nóng). Giá, dung tích, còn/hết và tuỳ chọn đá chuyển từ
-- products sang product_variants; menu ghi đè giá riêng từng loại (menu_items.cold_price/hot_price).
-- Gộp dữ liệu: mỗi cặp món cùng group_id gộp vào món lạnh (giữ tên món lạnh; ảnh món lạnh, thiếu thì
-- lấy ảnh món nóng; danh mục và menu là hợp của hai món), món nóng của cặp bị xoá. Món đơn thành món
-- một loại với đúng giá, dung tích và trạng thái cũ. Đơn cũ giữ product_id cũ trong items (JSONB),
-- không join lại products nên không đổi.
-- Không có trigger hay function (xem 000001).

CREATE TABLE product_variants (
    product_id  uuid    NOT NULL REFERENCES products (id) ON DELETE CASCADE,
    temperature text    NOT NULL CHECK (temperature IN ('cold', 'hot')),
    volume_ml   integer CHECK (volume_ml BETWEEN 1 AND 5000),
    price       bigint  NOT NULL CHECK (price >= 0),
    available   boolean NOT NULL DEFAULT true,
    has_ice     boolean NOT NULL DEFAULT false,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (product_id, temperature),
    CHECK (temperature = 'cold' OR NOT has_ice)
);

-- Món còn lại sau khi gộp: món lạnh của nhóm nếu có, còn không thì chính nó.
CREATE TEMP TABLE variant_survivor ON COMMIT DROP AS
SELECT p.id AS old_id,
       COALESCE((SELECT c.id FROM products c
                 WHERE p.group_id IS NOT NULL AND c.group_id = p.group_id AND c.temperature = 'cold'),
                p.id) AS new_id
FROM products p;

INSERT INTO product_variants (product_id, temperature, volume_ml, price, available, has_ice)
SELECT s.new_id, p.temperature, p.volume_ml, p.price, p.available, p.temperature = 'cold' AND p.has_ice
FROM products p JOIN variant_survivor s ON s.old_id = p.id;

UPDATE products c
SET image_url = COALESCE(c.image_url, h.image_url),
    has_sweet = c.has_sweet OR h.has_sweet,
    sort      = LEAST(c.sort, h.sort)
FROM variant_survivor s JOIN products h ON h.id = s.old_id
WHERE s.old_id <> s.new_id AND c.id = s.new_id;

ALTER TABLE menu_items
    ADD COLUMN cold_price bigint CHECK (cold_price IS NULL OR cold_price >= 0),
    ADD COLUMN hot_price  bigint CHECK (hot_price IS NULL OR hot_price >= 0);

UPDATE menu_items mi
SET cold_price = CASE WHEN p.temperature = 'cold' THEN mi.price END,
    hot_price  = CASE WHEN p.temperature = 'hot' THEN mi.price END
FROM products p
WHERE p.id = mi.product_id;

-- Menu của món nóng bị gộp chuyển sang món còn lại, mang theo giá nóng.
INSERT INTO menu_items (menu_id, product_id, hot_price)
SELECT mi.menu_id, s.new_id, mi.hot_price
FROM menu_items mi JOIN variant_survivor s ON s.old_id = mi.product_id
WHERE s.old_id <> s.new_id
ON CONFLICT (menu_id, product_id) DO UPDATE SET hot_price = EXCLUDED.hot_price;

DELETE FROM menu_items mi USING variant_survivor s
WHERE s.old_id = mi.product_id AND s.old_id <> s.new_id;

ALTER TABLE menu_items DROP COLUMN price;

INSERT INTO product_categories (product_id, category_id)
SELECT s.new_id, pc.category_id
FROM product_categories pc JOIN variant_survivor s ON s.old_id = pc.product_id
WHERE s.old_id <> s.new_id
ON CONFLICT DO NOTHING;

DELETE FROM products WHERE id IN (SELECT old_id FROM variant_survivor WHERE old_id <> new_id);

DROP INDEX products_group_temperature_key;
ALTER TABLE products
    DROP COLUMN price,
    DROP COLUMN has_ice,
    DROP COLUMN available,
    DROP COLUMN temperature,
    DROP COLUMN volume_ml,
    DROP COLUMN group_id;
