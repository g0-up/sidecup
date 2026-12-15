-- orders.customer_name, orders.customer_address: tên và địa chỉ khách tự nhập ở giỏ hàng, đều không bắt buộc
-- (NULL = khách bỏ trống). Chỉ người bán thấy, như customer_phone.
-- orders.eta_minutes: số phút người bán hẹn lúc nhận đơn; NULL với đơn chưa nhận và đơn cũ, khi đó
-- trang đơn dùng settings.eta_minutes.
-- Không có trigger hay function (xem 000001).

ALTER TABLE orders
    ADD COLUMN customer_name text,
    ADD COLUMN customer_address text,
    ADD COLUMN eta_minutes integer CHECK (eta_minutes BETWEEN 1 AND 60);
