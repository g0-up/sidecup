-- Cặp món nóng–lạnh: hai món cùng group_id hiện cho khách thành một thẻ có chọn Lạnh/Nóng.
-- Không chuyển dữ liệu: mọi món cũ không ghép (group_id NULL).
ALTER TABLE products ADD COLUMN group_id uuid NULL;

-- Một nhóm có tối đa một món mỗi loại (một lạnh, một nóng).
CREATE UNIQUE INDEX products_group_temperature_key
    ON products (group_id, temperature) WHERE group_id IS NOT NULL;
