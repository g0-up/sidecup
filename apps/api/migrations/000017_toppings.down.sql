-- Mất dữ liệu: xoá mọi topping và liên kết món–topping. Đơn đã đặt vẫn giữ topping ghi cứng trong orders.items.
-- Lùi phiên bản ở production thì khôi phục bản sao lưu, không chạy file này (docs/runbook.md).

DROP TABLE product_toppings;
DROP TABLE toppings;
