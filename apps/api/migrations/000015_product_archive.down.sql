-- Mất dữ liệu: bỏ dấu lưu trữ nên các món người bán đã xoá hiện lại ở Bảng giá (chưa nằm trong menu nào).
-- Lùi phiên bản ở production thì khôi phục bản sao lưu, không chạy file này (docs/runbook.md).

ALTER TABLE products DROP COLUMN archived_at;
