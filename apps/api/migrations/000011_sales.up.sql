-- Sale: người giới thiệu quán, không có tài khoản và không đăng nhập. Mỗi quán có tối đa một sale,
-- tỷ lệ hoa hồng của sale đặt riêng cho từng quán (partners.sale_commission_rate).
-- Lúc đơn chuyển sang `paid`, hoa hồng sale được ghi cứng trên đơn (orders.sale_*) cạnh hoa hồng quán,
-- chỉ khi sale của quán đang hoạt động. Đơn đã thu tiền trước migration này không có hoa hồng sale.
-- Điều chỉnh (adjustments) thuộc đúng một quán hoặc một sale.
-- Không có trigger hay function (xem 000001).

CREATE TABLE sales (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name          text NOT NULL CHECK (length(btrim(name)) > 0 AND length(name) <= 100),
    payout_period text NOT NULL DEFAULT 'month' CHECK (payout_period IN ('week', 'month')),
    active        boolean NOT NULL DEFAULT true,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX sales_name_lower_key ON sales (lower(name));

ALTER TABLE partners
    ADD COLUMN sale_id uuid REFERENCES sales (id),
    ADD COLUMN sale_commission_rate numeric(5,4) CHECK (sale_commission_rate BETWEEN 0 AND 1),
    ADD CONSTRAINT partners_sale_rate_check CHECK ((sale_id IS NULL) = (sale_commission_rate IS NULL));
CREATE INDEX partners_sale_id_idx ON partners (sale_id) WHERE sale_id IS NOT NULL;

ALTER TABLE orders
    ADD COLUMN sale_id uuid REFERENCES sales (id),
    ADD COLUMN sale_commission_rate numeric(5,4),
    ADD COLUMN sale_commission_amount bigint,
    ADD CONSTRAINT orders_sale_snapshot_check CHECK (
        (sale_id IS NULL AND sale_commission_rate IS NULL AND sale_commission_amount IS NULL)
        OR (status = 'paid' AND sale_id IS NOT NULL AND sale_commission_rate IS NOT NULL AND sale_commission_amount IS NOT NULL));
CREATE INDEX orders_sale_paid_at_idx ON orders (sale_id, paid_at) WHERE sale_id IS NOT NULL;

ALTER TABLE adjustments
    ALTER COLUMN partner_id DROP NOT NULL,
    ADD COLUMN sale_id uuid REFERENCES sales (id),
    ADD CONSTRAINT adjustments_target_check CHECK (num_nonnulls(partner_id, sale_id) = 1);
CREATE INDEX adjustments_sale_created_at_idx ON adjustments (sale_id, created_at) WHERE sale_id IS NOT NULL;
