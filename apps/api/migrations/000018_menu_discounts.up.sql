-- Giảm giá toàn menu: người bán đặt một đợt giảm % cho cả menu của các quán trong một khung thời gian
-- (ví dụ "Khai trương −5%"). Giá bán = giá gốc giảm %, làm tròn lên bội số 500đ, không vượt giá gốc.
-- Mỗi quán có tối đa một đợt đang bật trùng thời gian; ứng dụng kiểm trong transaction khoá các dòng partners.
-- Đơn ghi cứng giá gốc từng dòng (items[].list_price), tổng phần giảm và snapshot đợt lúc đặt.
-- subtotal vẫn là tổng theo giá bán: voucher và các CHECK hiện có của orders không đổi.
-- Không có trigger hay function (xem 000001).

CREATE TABLE menu_discounts (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name       text NOT NULL CHECK (length(btrim(name)) > 0 AND char_length(name) <= 40),
    percent    smallint NOT NULL CHECK (percent BETWEEN 1 AND 99),
    starts_at  timestamptz NOT NULL,
    ends_at    timestamptz NOT NULL,
    active     boolean NOT NULL DEFAULT true,
    deleted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT menu_discounts_window_check CHECK (starts_at < ends_at)
);

CREATE TABLE menu_discount_partners (
    menu_discount_id uuid NOT NULL REFERENCES menu_discounts (id) ON DELETE CASCADE,
    partner_id       uuid NOT NULL REFERENCES partners (id) ON DELETE CASCADE,
    PRIMARY KEY (menu_discount_id, partner_id)
);
CREATE INDEX menu_discount_partners_partner_idx ON menu_discount_partners (partner_id);

ALTER TABLE orders
    ADD COLUMN menu_discount_total bigint NOT NULL DEFAULT 0 CHECK (menu_discount_total >= 0),
    ADD COLUMN menu_discount_snapshot jsonb,
    ADD CONSTRAINT orders_menu_discount_check CHECK ((menu_discount_snapshot IS NULL) = (menu_discount_total = 0));
