package main

import (
	"context"
	"fmt"

	"gorm.io/gorm"

	"sidecup/api/internal/platform/config"
	"sidecup/api/internal/platform/db"
)

// Id cố định để E2E và người dev tham chiếu được.
const (
	seedPartnerID = "00000000-0000-4000-8000-000000000001"
)

// seedCmd nạp dữ liệu mẫu (menu, quán, bàn), chạy lại nhiều lần không nhân bản (ON CONFLICT DO NOTHING). Chỉ cho dev/e2e.
func seedCmd() error {
	cfg, err := config.LoadDatabase()
	if err != nil {
		return err
	}
	if cfg.AppEnv != "dev" && cfg.AppEnv != "e2e" {
		return fmt.Errorf("seed chỉ chạy khi APP_ENV=dev hoặc e2e (đang là %q)", cfg.AppEnv)
	}
	gdb, err := db.Open(cfg.DatabaseURL, "warn")
	if err != nil {
		return err
	}
	defer func() { _ = db.Close(gdb) }()

	return db.WithTx(context.Background(), gdb, func(tx *gorm.DB) error {
		stmts := []struct {
			sql  string
			args []any
		}{
			{`INSERT INTO products (id, name, sort)
			  SELECT v.id::uuid, v.name, v.sort
			  FROM (VALUES
			      ('00000000-0000-4000-a000-000000000101', 'Cà phê đen đá', 101),
			      ('00000000-0000-4000-a000-000000000102', 'Cà phê nâu đá', 102),
			      ('00000000-0000-4000-a000-000000000103', 'Cà phê muối', 103),
			      ('00000000-0000-4000-a000-000000000104', 'Bạc xỉu', 104),
			      ('00000000-0000-4000-a000-000000000201', 'Nước sấu', 201),
			      ('00000000-0000-4000-a000-000000000202', 'Nước mơ', 202),
			      ('00000000-0000-4000-a000-000000000203', 'Nước xí muội', 203),
			      ('00000000-0000-4000-a000-000000000301', 'Sữa chua đánh đá', 301),
			      ('00000000-0000-4000-a000-000000000302', 'Sữa chua cam', 302),
			      ('00000000-0000-4000-a000-000000000303', 'Sữa chua chanh dây', 303),
			      ('00000000-0000-4000-a000-000000000304', 'Sữa chua cafe', 304),
			      ('00000000-0000-4000-a000-000000000401', 'Cam tươi', 401),
			      ('00000000-0000-4000-a000-000000000402', 'Chanh dây', 402),
			      ('00000000-0000-4000-a000-000000000501', 'Sinh tố bơ', 501),
			      ('00000000-0000-4000-a000-000000000502', 'Sinh tố mãng cầu', 502),
			      ('00000000-0000-4000-a000-000000000503', 'Sinh tố xoài', 503),
			      ('00000000-0000-4000-a000-000000000601', 'Sữa tươi trân châu đường đen', 601),
			      ('00000000-0000-4000-a000-000000000602', 'Sữa chuối trân châu đường đen', 602),
			      ('00000000-0000-4000-a000-000000000105', 'Cacao', 105),
			      ('00000000-0000-4000-a000-000000000701', 'Trà gừng', 701),
			      ('00000000-0000-4000-a000-000000000801', 'Bánh mì', 801),
			      ('00000000-0000-4000-a000-000000000802', 'Bánh flan', 802)
			  ) AS v(id, name, sort)
			  WHERE NOT EXISTS (SELECT 1 FROM products p WHERE p.name = v.name)
			  ON CONFLICT (id) DO NOTHING`, nil},
			{`UPDATE products SET kind = 'food', has_sweet = false
			  WHERE id IN ('00000000-0000-4000-a000-000000000801', '00000000-0000-4000-a000-000000000802')`, nil},
			// Món mẫu có loại lạnh; Cacao có cả lạnh và nóng, Trà gừng chỉ nóng; đồ ăn có một loại "none".
			{`INSERT INTO product_variants (product_id, temperature, volume_ml, price, has_ice)
			  SELECT p.id, v.temperature, v.volume_ml, v.price, v.has_ice
			  FROM (VALUES
			      ('00000000-0000-4000-a000-000000000101', 'cold', 500, 35000, true),
			      ('00000000-0000-4000-a000-000000000102', 'cold', 500, 35000, true),
			      ('00000000-0000-4000-a000-000000000103', 'cold', 500, 39000, true),
			      ('00000000-0000-4000-a000-000000000104', 'cold', 500, 37000, true),
			      ('00000000-0000-4000-a000-000000000201', 'cold', 500, 23000, true),
			      ('00000000-0000-4000-a000-000000000202', 'cold', 500, 23000, true),
			      ('00000000-0000-4000-a000-000000000203', 'cold', 500, 23000, true),
			      ('00000000-0000-4000-a000-000000000301', 'cold', 500, 31000, true),
			      ('00000000-0000-4000-a000-000000000302', 'cold', 500, 39000, true),
			      ('00000000-0000-4000-a000-000000000303', 'cold', 500, 39000, true),
			      ('00000000-0000-4000-a000-000000000304', 'cold', 500, 39000, true),
			      ('00000000-0000-4000-a000-000000000401', 'cold', 500, 28000, true),
			      ('00000000-0000-4000-a000-000000000402', 'cold', 500, 33000, true),
			      ('00000000-0000-4000-a000-000000000501', 'cold', 500, 45000, true),
			      ('00000000-0000-4000-a000-000000000502', 'cold', 500, 45000, true),
			      ('00000000-0000-4000-a000-000000000503', 'cold', 500, 45000, true),
			      ('00000000-0000-4000-a000-000000000601', 'cold', 500, 32000, true),
			      ('00000000-0000-4000-a000-000000000602', 'cold', 500, 38000, true),
			      ('00000000-0000-4000-a000-000000000105', 'cold', 500, 35000, true),
			      ('00000000-0000-4000-a000-000000000105', 'hot', 360, 32000, false),
			      ('00000000-0000-4000-a000-000000000701', 'hot', 300, 25000, false),
			      ('00000000-0000-4000-a000-000000000801', 'none', NULL, 25000, false),
			      ('00000000-0000-4000-a000-000000000802', 'none', NULL, 15000, false)
			  ) AS v(id, temperature, volume_ml, price, has_ice)
			  JOIN products p ON p.id = v.id::uuid
			  ON CONFLICT DO NOTHING`, nil},
			{`INSERT INTO categories (name, sort) VALUES ('Đồ ăn', 800) ON CONFLICT (lower(name)) DO NOTHING`, nil},
			{`INSERT INTO product_categories (product_id, category_id)
			  SELECT p.id, c.id FROM products p CROSS JOIN categories c
			  WHERE lower(c.name) = lower('Đồ ăn') AND p.kind = 'food' AND p.id::text LIKE '00000000-0000-4000-a000-%'
			  ON CONFLICT DO NOTHING`, nil},
			{`INSERT INTO menus (name) VALUES ('Menu chung') ON CONFLICT (lower(name)) DO NOTHING`, nil},
			{`INSERT INTO menu_items (menu_id, product_id)
			  SELECT m.id, p.id FROM menus m CROSS JOIN products p
			  WHERE lower(m.name) = 'menu chung' AND p.id::text LIKE '00000000-0000-4000-a000-%'
			  ON CONFLICT DO NOTHING`, nil},
			{`INSERT INTO partners (id, name, commission_rate, payout_period, open_hours, menu_id)
			  SELECT ?, 'Quán test', 0.1500, 'week', '[{"days":[1,2,3,4,5,6,7],"from":"11:00","to":"13:30"}]', m.id
			  FROM menus m WHERE lower(m.name) = 'menu chung'
			  ON CONFLICT (id) DO NOTHING`, []any{seedPartnerID}},
			{`INSERT INTO qr_codes (token, partner_id, table_label) VALUES
			  ('DEVTEST001', ?, 'Bàn 1'), ('DEVTEST002', ?, 'Bàn 2'), ('DEVTEST003', ?, 'Bàn 3')
			  ON CONFLICT (token) DO NOTHING`, []any{seedPartnerID, seedPartnerID, seedPartnerID}},
			{`UPDATE settings SET bank_bin = '970415', bank_account = '0123456789', bank_account_name = 'NGUYEN VAN A'
			  WHERE id = 1 AND bank_bin IS NULL`, nil},
		}
		for _, s := range stmts {
			if err := tx.Exec(s.sql, s.args...).Error; err != nil {
				return err
			}
		}
		fmt.Println("seed xong: món mẫu trong Menu chung, Quán test, bàn DEVTEST001..003")
		return nil
	})
}
