-- Ưu đãi (chiến dịch) do người bán tạo và gán cho từng quán. Một đơn dùng tối đa một ưu đãi.
-- campaigns.config thuộc về loại (kind) và được đọc theo config_version; conditions và limits là mảng
-- [{"kind": ...}] đọc bằng registry của gói promo.
-- orders.campaign_snapshot lưu nguyên chiến dịch lúc đặt, nên sửa hay xoá chiến dịch không đổi đơn cũ.
-- Đơn có ưu đãi phải trả tối thiểu 10.000đ sau giảm (orders_min_payable_check).
-- orders.subtotal là tổng trước giảm; total = subtotal - discount_total. Đơn cũ có subtotal = total.
-- Không có trigger hay function (xem 000001).

CREATE TABLE campaigns (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name           text NOT NULL CHECK (length(btrim(name)) > 0 AND length(name) <= 80),
    description    text NOT NULL DEFAULT '' CHECK (length(description) <= 300),
    active         boolean NOT NULL DEFAULT false,
    kind           text NOT NULL CHECK (kind ~ '^[a-z][a-z_]{0,39}$'),
    config_version int NOT NULL CHECK (config_version >= 1),
    config         jsonb NOT NULL CHECK (jsonb_typeof(config) = 'object'),
    conditions     jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(conditions) = 'array'),
    limits         jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(limits) = 'array'),
    starts_at      timestamptz,
    ends_at        timestamptz,
    schedule       jsonb CHECK (schedule IS NULL OR jsonb_typeof(schedule) = 'array'),
    deleted_at     timestamptz,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT campaigns_window_check CHECK (starts_at IS NULL OR ends_at IS NULL OR starts_at < ends_at)
);

CREATE TABLE campaign_partners (
    campaign_id uuid NOT NULL REFERENCES campaigns (id),
    partner_id  uuid NOT NULL REFERENCES partners (id),
    PRIMARY KEY (campaign_id, partner_id)
);
CREATE INDEX campaign_partners_partner_id_idx ON campaign_partners (partner_id);

ALTER TABLE orders ADD COLUMN subtotal bigint;
UPDATE orders SET subtotal = total;
ALTER TABLE orders
    ALTER COLUMN subtotal SET NOT NULL,
    ADD COLUMN campaign_id uuid REFERENCES campaigns (id),
    ADD COLUMN campaign_snapshot jsonb,
    ADD CONSTRAINT orders_discount_check CHECK (
        discount_total >= 0 AND discount_total <= subtotal AND total = subtotal - discount_total),
    ADD CONSTRAINT orders_campaign_snapshot_check CHECK (
        (campaign_id IS NULL) = (campaign_snapshot IS NULL)
        AND (campaign_snapshot IS NULL OR jsonb_typeof(campaign_snapshot) = 'object')),
    ADD CONSTRAINT orders_campaign_discount_check CHECK ((campaign_id IS NULL) = (discount_total = 0)),
    ADD CONSTRAINT orders_min_payable_check CHECK (campaign_id IS NULL OR total >= 10000);
CREATE INDEX orders_campaign_created_idx ON orders (campaign_id, created_at) WHERE campaign_id IS NOT NULL;
