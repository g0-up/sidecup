-- Menu có tên: mỗi menu là một tập món của danh mục, mỗi món có thể có giá riêng (NULL = giá gốc).
-- Mỗi quán dùng đúng một menu; nhiều quán có thể dùng chung. Thay cơ chế ẩn món theo quán.
-- Chuyển dữ liệu giữ nguyên món mỗi quán đang hiện: quán không ẩn món nào dùng "Menu chung" (mọi món);
-- các quán có cùng bộ món ẩn dùng chung một menu "Menu <tên quán>" gồm các món còn lại.
-- Không có trigger hay function (xem 000001).

CREATE TABLE menus (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name       text NOT NULL CHECK (length(btrim(name)) > 0 AND length(name) <= 100),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX menus_name_lower_key ON menus (lower(name));

CREATE TABLE menu_items (
    menu_id    uuid NOT NULL REFERENCES menus (id) ON DELETE CASCADE,
    product_id uuid NOT NULL REFERENCES products (id),
    price      bigint CHECK (price IS NULL OR price >= 0),
    PRIMARY KEY (menu_id, product_id)
);
CREATE INDEX menu_items_product_idx ON menu_items (product_id);

ALTER TABLE partners ADD COLUMN menu_id uuid REFERENCES menus (id);

INSERT INTO menus (name) VALUES ('Menu chung');
INSERT INTO menu_items (menu_id, product_id)
SELECT m.id, p.id FROM menus m CROSS JOIN products p WHERE m.name = 'Menu chung';

-- Mỗi bộ món ẩn khác nhau thành một nhóm; tên menu lấy theo quán có (tên, id) nhỏ nhất trong nhóm.
-- Tên quán cắt còn 80 ký tự để tên menu kèm hậu tố vẫn ≤ 100. Trùng tên (kể cả với "Menu chung") thì từ nhóm
-- thứ hai thêm hậu tố là 8 ký tự đầu id quán: hậu tố số " (2)" có thể đụng tên quán thật kiểu "Cơm tấm (2)".
CREATE TEMP TABLE hidden_groups ON COMMIT DROP AS
WITH sets AS (
    SELECT partner_id, array_agg(product_id ORDER BY product_id) AS hidden
    FROM partner_hidden_products GROUP BY partner_id
), groups AS (
    SELECT s.hidden,
           (array_agg(p.name ORDER BY p.name, p.id))[1] AS first_name,
           (array_agg(p.id ORDER BY p.name, p.id))[1] AS first_id,
           min(p.created_at) AS first_created
    FROM sets s JOIN partners p ON p.id = s.partner_id
    GROUP BY s.hidden
), named AS (
    SELECT hidden, first_id, first_created, 'Menu ' || left(first_name, 80) AS base, false AS taken FROM groups
    UNION ALL
    SELECT NULL, NULL, NULL, 'Menu chung', true
), ranked AS (
    SELECT hidden, base, first_id,
           row_number() OVER (PARTITION BY lower(base) ORDER BY taken DESC, first_created, first_id) AS n,
           taken
    FROM named
)
SELECT gen_random_uuid() AS menu_id, hidden,
       CASE WHEN n = 1 THEN base ELSE base || ' (' || left(first_id::text, 8) || ')' END AS name
FROM ranked WHERE NOT taken;

INSERT INTO menus (id, name) SELECT menu_id, name FROM hidden_groups;

INSERT INTO menu_items (menu_id, product_id)
SELECT g.menu_id, p.id FROM hidden_groups g CROSS JOIN products p WHERE NOT (p.id = ANY (g.hidden));

UPDATE partners pa SET menu_id = g.menu_id
FROM (SELECT partner_id, array_agg(product_id ORDER BY product_id) AS hidden
      FROM partner_hidden_products GROUP BY partner_id) s
JOIN hidden_groups g ON g.hidden = s.hidden
WHERE pa.id = s.partner_id;

UPDATE partners SET menu_id = (SELECT id FROM menus WHERE name = 'Menu chung') WHERE menu_id IS NULL;

ALTER TABLE partners ALTER COLUMN menu_id SET NOT NULL;
CREATE INDEX partners_menu_idx ON partners (menu_id);

DROP TABLE partner_hidden_products;
