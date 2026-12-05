-- Loại món (nóng/lạnh) và dung tích (ml) hiện cho khách; món nóng không có đá (API ép has_ice = false).
-- Món nóng và món lạnh vẫn là hai món riêng: khách không chọn loại hay cỡ.
-- Danh mục dùng chung cho mọi quán và menu; một món thuộc nhiều danh mục, món không thuộc danh mục nào
-- hiện ở nhóm "Khác" trên trang khách. Xoá danh mục chỉ bỏ liên kết, món vẫn còn.
-- Chỉ thêm cột và bảng: món cũ thành 'cold', không dung tích, giữ nguyên has_ice.
-- Không có trigger hay function (xem 000001).

ALTER TABLE products
    ADD COLUMN temperature text NOT NULL DEFAULT 'cold' CHECK (temperature IN ('hot', 'cold')),
    ADD COLUMN volume_ml integer CHECK (volume_ml BETWEEN 1 AND 5000);

CREATE TABLE categories (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name       text NOT NULL CHECK (length(btrim(name)) > 0 AND length(name) <= 50),
    sort       integer NOT NULL DEFAULT 0 CHECK (sort BETWEEN -10000 AND 10000),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX categories_name_lower_key ON categories (lower(name));

CREATE TABLE product_categories (
    product_id  uuid NOT NULL REFERENCES products (id) ON DELETE CASCADE,
    category_id uuid NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
    PRIMARY KEY (product_id, category_id)
);
CREATE INDEX product_categories_category_idx ON product_categories (category_id);
