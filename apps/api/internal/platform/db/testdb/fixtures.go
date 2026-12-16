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
	SaleID    *uuid.UUID // sale phụ trách; cần SaleRate đi kèm
	SaleRate  string     // numeric, ví dụ "0.0500"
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
	var saleRate *string
	if o.SaleID != nil {
		saleRate = &o.SaleRate
	}
	var id uuid.UUID
	require.NoError(t, gdb.Raw(`INSERT INTO partners (name, commission_rate, payout_period, open_hours, active, menu_id,
		sale_id, sale_commission_rate)
		VALUES (?, ?::numeric, ?, ?::jsonb, ?, ?, ?, ?::numeric) RETURNING id`,
		o.Name, o.Rate, o.Period, o.OpenHours, !o.Inactive, menuID, o.SaleID, saleRate).Row().Scan(&id))
	return id
}

type SaleOpts struct {
	Name     string
	Period   string // mặc định "month"
	Inactive bool
}

func SeedSale(t testing.TB, gdb *gorm.DB, o SaleOpts) uuid.UUID {
	t.Helper()
	if o.Name == "" {
		o.Name = "Sale test " + uuid.NewString()[:8]
	}
	if o.Period == "" {
		o.Period = "month"
	}
	var id uuid.UUID
	require.NoError(t, gdb.Raw(`INSERT INTO sales (name, payout_period, active) VALUES (?, ?, ?) RETURNING id`,
		o.Name, o.Period, !o.Inactive).Row().Scan(&id))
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

// SetMenuPrice đặt giá riêng của một loại ("cold", "hot" hoặc "none") trong menu (thêm món vào menu nếu chưa có).
func SetMenuPrice(t testing.TB, gdb *gorm.DB, menuID, productID uuid.UUID, temperature string, price int64) {
	t.Helper()
	col := map[string]string{"cold": "cold_price", "hot": "hot_price", "none": "price"}[temperature]
	require.NotEmpty(t, col, "loại không hợp lệ: %q", temperature)
	require.NoError(t, gdb.Exec(`INSERT INTO menu_items (menu_id, product_id, `+col+`) VALUES (?, ?, ?)
		ON CONFLICT (menu_id, product_id) DO UPDATE SET `+col+` = EXCLUDED.`+col, menuID, productID, price).Error)
}

type ProductOpts struct {
	Name    string
	NoSweet bool
	Sort    int
	// Food = đồ ăn: không có độ ngọt, loại mặc định là "none" (VariantOpts{None: true}).
	Food bool
	// Variants rỗng = một loại lạnh mặc định (VariantOpts{}); NoVariants = món chưa có loại nào.
	Variants   []VariantOpts
	NoVariants bool
}

// VariantOpts mặc định: loại lạnh, 500 ml, giá 0, đang bán, có đá.
type VariantOpts struct {
	Hot         bool // loại nóng: luôn không có đá
	None        bool // loại của đồ ăn: không dung tích, không đá
	Price       int64
	VolumeML    int // 0 = 500
	NoIce       bool
	Unavailable bool
}

func SeedProduct(t testing.TB, gdb *gorm.DB, o ProductOpts) uuid.UUID {
	t.Helper()
	if o.Name == "" {
		o.Name = "Trà đá"
	}
	kind := "drink"
	if o.Food {
		kind = "food"
	}
	var id uuid.UUID
	require.NoError(t, gdb.Raw(`INSERT INTO products (name, kind, has_sweet, sort) VALUES (?, ?, ?, ?) RETURNING id`,
		o.Name, kind, !o.NoSweet && !o.Food, o.Sort).Row().Scan(&id))
	if o.NoVariants {
		return id
	}
	if len(o.Variants) == 0 {
		o.Variants = []VariantOpts{{None: o.Food}}
	}
	for _, v := range o.Variants {
		SeedVariant(t, gdb, id, v)
	}
	return id
}

// SeedVariant thêm một loại cho món có sẵn.
func SeedVariant(t testing.TB, gdb *gorm.DB, productID uuid.UUID, v VariantOpts) {
	t.Helper()
	if v.None {
		require.NoError(t, gdb.Exec(`INSERT INTO product_variants (product_id, temperature, price, available)
			VALUES (?, 'none', ?, ?)`, productID, v.Price, !v.Unavailable).Error)
		return
	}
	temperature := "cold"
	if v.Hot {
		temperature = "hot"
	}
	if v.VolumeML == 0 {
		v.VolumeML = 500
	}
	require.NoError(t, gdb.Exec(`INSERT INTO product_variants (product_id, temperature, volume_ml, price, available, has_ice)
		VALUES (?, ?, ?, ?, ?, ?)`, productID, temperature, v.VolumeML, v.Price, !v.Unavailable, !v.NoIce && !v.Hot).Error)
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

// ToppingOpts mặc định: tên "Trân châu đen", giá 0, đang bật.
type ToppingOpts struct {
	Name     string
	Price    int64
	Sort     int
	Inactive bool
}

func SeedTopping(t testing.TB, gdb *gorm.DB, o ToppingOpts) uuid.UUID {
	t.Helper()
	if o.Name == "" {
		o.Name = "Trân châu đen"
	}
	var id uuid.UUID
	require.NoError(t, gdb.Raw(`INSERT INTO toppings (name, price, sort, active) VALUES (?, ?, ?, ?) RETURNING id`,
		o.Name, o.Price, o.Sort, !o.Inactive).Row().Scan(&id))
	return id
}

// LinkTopping gắn topping vào món.
func LinkTopping(t testing.TB, gdb *gorm.DB, productID, toppingID uuid.UUID) {
	t.Helper()
	require.NoError(t, gdb.Exec(`INSERT INTO product_toppings (product_id, topping_id) VALUES (?, ?)`, productID, toppingID).Error)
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
