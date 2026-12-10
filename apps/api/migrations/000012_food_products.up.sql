-- Đồ ăn: món có products.kind = 'food' và đúng một loại 'none' (một giá, không dung tích, không đá).
-- Mọi món cũ thành đồ uống ('drink'); loại, giá và đơn cũ không đổi. Luật "đồ ăn chỉ có loại none,
-- đồ uống chỉ có cold/hot" nằm ở service vì CHECK không đọc được bảng khác.
-- menu_items.price là giá riêng của loại 'none' trong menu (NULL = giá Bảng giá).
-- Không có trigger hay function (xem 000001).

ALTER TABLE products
    ADD COLUMN kind text NOT NULL DEFAULT 'drink' CHECK (kind IN ('drink', 'food'));

ALTER TABLE product_variants
    DROP CONSTRAINT product_variants_temperature_check,
    ADD CONSTRAINT product_variants_temperature_check CHECK (temperature IN ('cold', 'hot', 'none')),
    ADD CONSTRAINT product_variants_none_check CHECK (temperature <> 'none' OR (volume_ml IS NULL AND NOT has_ice));

ALTER TABLE menu_items
    ADD COLUMN price bigint CHECK (price IS NULL OR price >= 0);
