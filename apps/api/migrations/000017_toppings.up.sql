-- Topping dùng chung cho mọi món và mọi quán: người bán tạo topping một lần rồi gắn vào từng món.
-- Bật/tắt (active) và lưu trữ (archived_at) nằm trên topping nên có hiệu lực ở mọi món đang gắn.
-- Tên không unique: hai topping cùng tên khác giá là hợp lệ (ví dụ "Cơm" của hai món khác nhau).
-- Topping của đơn ghi cứng trong orders.items (JSONB), nên bảng orders không đổi.
-- Chỉ thêm bảng. Không có trigger hay function (xem 000001).

CREATE TABLE toppings (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name        text NOT NULL CHECK (length(btrim(name)) > 0 AND length(name) <= 100),
    price       bigint NOT NULL CHECK (price BETWEEN 0 AND 10000000),
    image_url   text CHECK (image_url IS NULL OR length(image_url) <= 500),
    active      boolean NOT NULL DEFAULT true,
    sort        integer NOT NULL DEFAULT 0 CHECK (sort BETWEEN -10000 AND 10000),
    archived_at timestamptz,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE product_toppings (
    product_id uuid NOT NULL REFERENCES products (id) ON DELETE CASCADE,
    topping_id uuid NOT NULL REFERENCES toppings (id) ON DELETE CASCADE,
    PRIMARY KEY (product_id, topping_id)
);
CREATE INDEX product_toppings_topping_idx ON product_toppings (topping_id);
