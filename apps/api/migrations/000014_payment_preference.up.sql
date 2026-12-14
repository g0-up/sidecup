-- orders.payment_preference là cách trả mà khách chọn trên trang đơn: 'cod' (trả khi nhận) hoặc
-- 'transfer' (chuyển khoản ngay qua VietQR). Đây chỉ là ý định của khách, không ràng buộc cách thu:
-- cách thu thật vẫn nằm ở payment_method, do người bán ghi khi chuyển sang `paid`.
-- NULL nghĩa là khách chưa chọn; đơn cũ giữ NULL. Khách chỉ chọn một lần, khi đơn còn mở (orders.Writer).
-- Không có trigger hay function (xem 000001).

ALTER TABLE orders
    ADD COLUMN payment_preference text CHECK (payment_preference IN ('cod', 'transfer'));
