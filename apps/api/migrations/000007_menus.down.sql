-- Mất dữ liệu: dựng lại món ẩn theo quán = danh mục trừ các món trong menu của quán; mất tên menu và giá riêng.
-- Lùi phiên bản ở production thì khôi phục bản sao lưu, không chạy file này (docs/runbook.md).

CREATE TABLE partner_hidden_products (
    partner_id uuid NOT NULL REFERENCES partners (id),
    product_id uuid NOT NULL REFERENCES products (id),
    PRIMARY KEY (partner_id, product_id)
);

INSERT INTO partner_hidden_products (partner_id, product_id)
SELECT pa.id, p.id FROM partners pa CROSS JOIN products p
WHERE NOT EXISTS (SELECT 1 FROM menu_items mi WHERE mi.menu_id = pa.menu_id AND mi.product_id = p.id);

ALTER TABLE partners DROP COLUMN menu_id;
DROP TABLE menu_items;
DROP TABLE menus;
