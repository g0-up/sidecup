package testdb

import (
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

// Fixture dùng raw SQL để testdb không import package feature (tránh vòng import trong test nội bộ).

type PartnerOpts struct {
	Name      string
	Rate      string // numeric, ví dụ "0.1500"
	Period    string
	OpenHours string // JSON
	Inactive  bool
	MenuID    *uuid.UUID // nil = tạo menu riêng (trống) cho quán
}

func SeedPartner(t testing.TB, gdb *gorm.DB, o PartnerOpts) uuid.UUID {
	t.Helper()
	if o.Name == "" {
		o.Name = "Quán test"
	}
	if o.Rate == "" {
		o.Rate = "0.1500"
	}
	if o.Period == "" {
		o.Period = "week"
	}
	if o.OpenHours == "" {
		o.OpenHours = `[{"days":[1,2,3,4,5,6,7],"from":"00:00","to":"23:59"}]`
	}
	var menuID uuid.UUID
	if o.MenuID != nil {
		menuID = *o.MenuID
	} else {
		menuID = SeedMenu(t, gdb, "Menu "+o.Name+" "+uuid.NewString()[:8])
	}
	var id uuid.UUID
	require.NoError(t, gdb.Raw(`INSERT INTO partners (name, commission_rate, payout_period, open_hours, active, menu_id)
		VALUES (?, ?::numeric, ?, ?::jsonb, ?, ?) RETURNING id`, o.Name, o.Rate, o.Period, o.OpenHours, !o.Inactive, menuID).Row().Scan(&id))
	return id
}

func SeedMenu(t testing.TB, gdb *gorm.DB, name string) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	require.NoError(t, gdb.Raw(`INSERT INTO menus (name) VALUES (?) RETURNING id`, name).Row().Scan(&id))
	return id
}

func PartnerMenu(t testing.TB, gdb *gorm.DB, partnerID uuid.UUID) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	require.NoError(t, gdb.Raw(`SELECT menu_id FROM partners WHERE id = ?`, partnerID).Row().Scan(&id))
	return id
}

// ShowProduct thêm món vào menu của quán (giá gốc).
func ShowProduct(t testing.TB, gdb *gorm.DB, partnerID, productID uuid.UUID) {
	t.Helper()
	require.NoError(t, gdb.Exec(`INSERT INTO menu_items (menu_id, product_id)
		SELECT menu_id, ? FROM partners WHERE id = ?`, productID, partnerID).Error)
}

// SetMenuPrice đặt giá riêng của món trong menu (thêm món vào menu nếu chưa có).
func SetMenuPrice(t testing.TB, gdb *gorm.DB, menuID, productID uuid.UUID, price int64) {
	t.Helper()
	require.NoError(t, gdb.Exec(`INSERT INTO menu_items (menu_id, product_id, price) VALUES (?, ?, ?)
		ON CONFLICT (menu_id, product_id) DO UPDATE SET price = EXCLUDED.price`, menuID, productID, price).Error)
}

type ProductOpts struct {
	Name        string
	Price       int64
	NoSweet     bool
	NoIce       bool
	Unavailable bool
	Sort        int
	Hot         bool // món nóng: luôn không có đá
	VolumeML    *int
}

func SeedProduct(t testing.TB, gdb *gorm.DB, o ProductOpts) uuid.UUID {
	t.Helper()
	if o.Name == "" {
		o.Name = "Trà đá"
	}
	temperature := "cold"
	if o.Hot {
		temperature = "hot"
	}
	var id uuid.UUID
	require.NoError(t, gdb.Raw(`INSERT INTO products (name, price, has_sweet, has_ice, available, sort, temperature, volume_ml)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`, o.Name, o.Price, !o.NoSweet, !o.NoIce && !o.Hot, !o.Unavailable, o.Sort,
		temperature, o.VolumeML).Row().Scan(&id))
	return id
}

// PairProducts ghép hai món thành một cặp (cùng group_id mới) và trả group_id đó.
func PairProducts(t testing.TB, gdb *gorm.DB, a, b uuid.UUID) uuid.UUID {
	t.Helper()
	group := uuid.New()
	require.NoError(t, gdb.Exec(`UPDATE products SET group_id = ? WHERE id IN (?, ?)`, group, a, b).Error)
	return group
}

func SeedCategory(t testing.TB, gdb *gorm.DB, name string, sort int) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	require.NoError(t, gdb.Raw(`INSERT INTO categories (name, sort) VALUES (?, ?) RETURNING id`, name, sort).Row().Scan(&id))
	return id
}

// TagProduct gắn món vào danh mục.
func TagProduct(t testing.TB, gdb *gorm.DB, productID, categoryID uuid.UUID) {
	t.Helper()
	require.NoError(t, gdb.Exec(`INSERT INTO product_categories (product_id, category_id) VALUES (?, ?)`, productID, categoryID).Error)
}

func SeedQR(t testing.TB, gdb *gorm.DB, partnerID uuid.UUID, token, table string) string {
	t.Helper()
	require.NoError(t, gdb.Exec(`INSERT INTO qr_codes (token, partner_id, table_label) VALUES (?, ?, ?)`, token, partnerID, table).Error)
	return token
}

func SetBank(t testing.TB, gdb *gorm.DB, bin, account, name string) {
	t.Helper()
	require.NoError(t, gdb.Exec(`UPDATE settings SET bank_bin = ?, bank_account = ?, bank_account_name = ? WHERE id = 1`, bin, account, name).Error)
}
