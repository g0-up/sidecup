-- products.archived_at: người bán xoá món khỏi Bảng giá thì món được lưu trữ chứ không xoá dòng.
-- NULL = món đang dùng. Món đã lưu trữ không hiện ở Bảng giá, không nằm trong menu nào và khách không
-- đặt được; đơn cũ giữ tên và giá ghi cứng trong orders.items, chiến dịch đang nhắc tới món vẫn đọc được tên.
-- Không có trigger hay function (xem 000001).

ALTER TABLE products ADD COLUMN archived_at timestamptz;
