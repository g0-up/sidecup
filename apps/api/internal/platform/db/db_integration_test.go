//go:build integration

package db_test

import (
	"sort"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm/schema"

	"sidecup/api/internal/features/campaigns"
	"sidecup/api/internal/features/categories"
	"sidecup/api/internal/features/menu"
	"sidecup/api/internal/features/menudiscounts"
	"sidecup/api/internal/features/menus"
	"sidecup/api/internal/features/notifications"
	"sidecup/api/internal/features/orders"
	"sidecup/api/internal/features/partners"
	"sidecup/api/internal/features/products"
	"sidecup/api/internal/features/qrcodes"
	"sidecup/api/internal/features/reports"
	"sidecup/api/internal/features/sales"
	"sidecup/api/internal/features/settings"
	"sidecup/api/internal/features/toppings"
	"sidecup/api/internal/features/zalo"
	"sidecup/api/internal/platform/db"
	"sidecup/api/internal/platform/db/testdb"
)

func TestMigrateRoundTrip(t *testing.T) {
	testdb.Open(t)
	url := testdb.URL()
	require.NoError(t, db.Migrate(url, db.Down))
	v, dirty, err := db.Version(url)
	require.NoError(t, err)
	assert.Equal(t, uint(0), v)
	assert.False(t, dirty)
	require.NoError(t, db.Migrate(url, db.Up))
	v, _, err = db.Version(url)
	require.NoError(t, err)
	assert.Equal(t, uint(18), v)
}

// Chuyển món ẩn theo quán sang menu: mỗi quán vẫn hiện đúng các món như trước, tên menu không trùng.
func TestMenusMigrationKeepsVisibleProducts(t *testing.T) {
	gdb := testdb.Open(t)
	url := testdb.URL()
	t.Cleanup(func() { require.NoError(t, db.Migrate(url, db.Up)) })
	require.NoError(t, db.MigrateTo(url, 6))

	product := func(name string) string {
		var id string
		require.NoError(t, gdb.Raw(`INSERT INTO products (name, price) VALUES (?, 10000) RETURNING id`, name).Row().Scan(&id))
		return id
	}
	partner := func(name string, hidden ...string) string {
		var id string
		require.NoError(t, gdb.Raw(`INSERT INTO partners (name) VALUES (?) RETURNING id`, name).Row().Scan(&id))
		for _, p := range hidden {
			require.NoError(t, gdb.Exec(`INSERT INTO partner_hidden_products (partner_id, product_id) VALUES (?, ?)`, id, p).Error)
		}
		return id
	}
	a, b, c, d := product("A"), product("B"), product("C"), product("D")
	p1 := partner("Quán 1")
	p2 := partner("Quán 2", c)
	p3 := partner("Quán 3", c)
	p4 := partner("Quán 2", d)
	p5 := partner("chung", a, b)
	// Hậu tố số sẽ đụng tên quán thật "Cơm tấm (2)"; tên quán 100 ký tự vẫn ra tên menu ≤ 100.
	p6 := partner("Cơm tấm", a)
	p7 := partner("Cơm tấm", b)
	p8 := partner("Cơm tấm (2)", a, c)
	long := strings.Repeat("x", 100)
	p9 := partner(long, a, d)

	require.NoError(t, db.MigrateTo(url, 7))

	type menuOf struct {
		ID, Name string
		Items    []string
	}
	menuFor := func(partnerID string) menuOf {
		var m menuOf
		require.NoError(t, gdb.Raw(`SELECT m.id, m.name FROM partners p JOIN menus m ON m.id = p.menu_id WHERE p.id = ?`, partnerID).
			Row().Scan(&m.ID, &m.Name))
		require.NoError(t, gdb.Raw(`SELECT product_id FROM menu_items WHERE menu_id = ? ORDER BY product_id`, m.ID).Scan(&m.Items).Error)
		return m
	}
	ids := func(xs ...string) []string { sort.Strings(xs); return xs }

	m1, m2, m3, m4, m5 := menuFor(p1), menuFor(p2), menuFor(p3), menuFor(p4), menuFor(p5)
	assert.Equal(t, "Menu chung", m1.Name)
	assert.Equal(t, ids(a, b, c, d), m1.Items)
	assert.Equal(t, "Menu Quán 2", m2.Name)
	assert.Equal(t, ids(a, b, d), m2.Items)
	assert.Equal(t, m2.ID, m3.ID, "cùng bộ món ẩn thì dùng chung menu")
	assert.Equal(t, "Menu Quán 2 ("+p4[:8]+")", m4.Name)
	assert.Equal(t, ids(a, b, c), m4.Items)
	assert.Equal(t, "Menu chung ("+p5[:8]+")", m5.Name)
	assert.Equal(t, ids(c, d), m5.Items)
	assert.Equal(t, "Menu Cơm tấm", menuFor(p6).Name)
	assert.Equal(t, "Menu Cơm tấm ("+p7[:8]+")", menuFor(p7).Name)
	assert.Equal(t, "Menu Cơm tấm (2)", menuFor(p8).Name)
	m9 := menuFor(p9)
	assert.Equal(t, "Menu "+long[:80], m9.Name)
	assert.Equal(t, ids(b, c), m9.Items)

	var overrides, hiddenTables int64
	require.NoError(t, gdb.Raw(`SELECT count(*) FROM menu_items WHERE price IS NOT NULL`).Scan(&overrides).Error)
	assert.Zero(t, overrides)
	require.NoError(t, gdb.Raw(`SELECT count(*) FROM pg_tables WHERE tablename = 'partner_hidden_products'`).Scan(&hiddenTables).Error)
	assert.Zero(t, hiddenTables)
	var nullable string
	require.NoError(t, gdb.Raw(`SELECT is_nullable FROM information_schema.columns
		WHERE table_name = 'partners' AND column_name = 'menu_id'`).Row().Scan(&nullable))
	assert.Equal(t, "NO", nullable)

	// Lùi về 6 dựng lại đúng món ẩn từ menu.
	require.NoError(t, db.MigrateTo(url, 6))
	var hidden []string
	require.NoError(t, gdb.Raw(`SELECT p.name || ':' || pr.name FROM partner_hidden_products h
		JOIN partners p ON p.id = h.partner_id JOIN products pr ON pr.id = h.product_id
		WHERE p.id IN ? ORDER BY 1`, []string{p1, p2, p3, p4, p5}).Scan(&hidden).Error)
	assert.Equal(t, []string{"Quán 2:C", "Quán 2:D", "Quán 3:C", "chung:A", "chung:B"}, hidden)
}

func TestMenusMigrationOnEmptyDatabase(t *testing.T) {
	gdb := testdb.Open(t)
	url := testdb.URL()
	require.NoError(t, db.Migrate(url, db.Down))
	require.NoError(t, db.Migrate(url, db.Up))
	var names []string
	require.NoError(t, gdb.Raw(`SELECT name FROM menus`).Scan(&names).Error)
	assert.Equal(t, []string{"Menu chung"}, names)
	var items int64
	require.NoError(t, gdb.Raw(`SELECT count(*) FROM menu_items`).Scan(&items).Error)
	assert.Zero(t, items)
}

func TestSchemaHasNoTriggersOrFunctions(t *testing.T) {
	gdb := testdb.Open(t)
	var triggers, functions int64
	require.NoError(t, gdb.Raw(`SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal`).Scan(&triggers).Error)
	require.NoError(t, gdb.Raw(`SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
		WHERE n.nspname = 'public'`).Scan(&functions).Error)
	assert.Zero(t, triggers)
	assert.Zero(t, functions)
}

// Thêm loại món và dung tích không đổi món cũ: thành món lạnh, không dung tích, giữ has_ice;
// đơn cũ (items chưa có khoá mới) đọc ra và tóm tắt như trước.
func TestProductTemperatureMigrationKeepsProducts(t *testing.T) {
	gdb := testdb.Open(t)
	url := testdb.URL()
	t.Cleanup(func() { require.NoError(t, db.Migrate(url, db.Up)) })
	require.NoError(t, db.MigrateTo(url, 7))

	var withIce, noIce, partnerID string
	require.NoError(t, gdb.Raw(`INSERT INTO products (name, price, has_ice) VALUES ('Trà đá', 5000, true) RETURNING id`).
		Row().Scan(&withIce))
	require.NoError(t, gdb.Raw(`INSERT INTO products (name, price, has_ice) VALUES ('Cacao (nóng)', 20000, false) RETURNING id`).
		Row().Scan(&noIce))
	require.NoError(t, gdb.Raw(`WITH m AS (INSERT INTO menus (name) VALUES ('Menu test') RETURNING id)
		INSERT INTO partners (name, menu_id) SELECT 'Quán 1', id FROM m RETURNING id`).Row().Scan(&partnerID))
	oldItems := `[{"product_id":"` + withIce + `","name":"Trà đá","unit_price":5000,"qty":2,"sweet":"less","ice":"none","line_total":10000}]`
	require.NoError(t, gdb.Exec(`INSERT INTO orders (code, qr_token, partner_id, partner_name, table_label, items, total, status,
		client_id, idempotency_key) VALUES ('A1', 't', ?, 'Quán 1', 'Bàn 1', ?::jsonb, 10000, 'sent', 'c', 'k')`,
		partnerID, oldItems).Error)

	require.NoError(t, db.MigrateTo(url, 8))

	type row struct {
		Temperature string
		VolumeML    *int
		HasIce      bool
	}
	read := func(id string) row {
		var r row
		require.NoError(t, gdb.Raw(`SELECT temperature, volume_ml, has_ice FROM products WHERE id = ?`, id).
			Row().Scan(&r.Temperature, &r.VolumeML, &r.HasIce))
		return r
	}
	assert.Equal(t, row{Temperature: "cold", HasIce: true}, read(withIce))
	assert.Equal(t, row{Temperature: "cold", HasIce: false}, read(noIce))

	var o orders.Order
	require.NoError(t, gdb.First(&o, "code = 'A1'").Error)
	require.Len(t, o.Items, 1)
	assert.Nil(t, o.Items[0].Temperature)
	assert.Nil(t, o.Items[0].VolumeML)
	assert.Equal(t, "2 Trà đá (ít ngọt, không đá)", o.Items.Summary())
}

// Gộp cặp món nóng–lạnh thành một món hai loại: món lạnh còn lại mang ảnh (thiếu thì lấy của món nóng),
// hợp menu (kèm giá nóng riêng) và hợp danh mục; món đơn thành món một loại giữ nguyên giá, dung tích, còn/hết.
func TestProductVariantsMigrationMergesPairs(t *testing.T) {
	gdb := testdb.Open(t)
	url := testdb.URL()
	t.Cleanup(func() { require.NoError(t, db.Migrate(url, db.Up)) })
	require.NoError(t, db.MigrateTo(url, 9))

	product := func(cols string, args ...any) string {
		var id string
		require.NoError(t, gdb.Raw(`INSERT INTO products `+cols+` RETURNING id`, args...).Row().Scan(&id))
		return id
	}
	id := func(q string, args ...any) string {
		var v string
		require.NoError(t, gdb.Raw(q, args...).Row().Scan(&v))
		return v
	}
	pair, soloCold, soloHot := uuid.NewString(), uuid.NewString(), uuid.NewString()
	cold := product(`(name, price, has_sweet, has_ice, sort, temperature, volume_ml, group_id)
		VALUES ('Cacao', 25000, false, true, 5, 'cold', 500, ?)`, pair)
	hot := product(`(name, price, image_url, has_sweet, has_ice, sort, temperature, volume_ml, group_id)
		VALUES ('Cacao nóng', 22000, 'https://img.test/hot.webp', true, false, 2, 'hot', 360, ?)`, pair)
	soda := product(`(name, price, temperature, group_id) VALUES ('Soda', 20000, 'cold', ?)`, soloCold)
	ginger := product(`(name, price, has_ice, temperature, group_id) VALUES ('Gừng nóng', 15000, true, 'hot', ?)`, soloHot)
	tea := product(`(name, price, available, volume_ml) VALUES ('Trà đá', 5000, false, 400)`)

	shared := id(`INSERT INTO menus (name) VALUES ('Menu chung test') RETURNING id`)
	hotOnly := id(`INSERT INTO menus (name) VALUES ('Menu nóng') RETURNING id`)
	for _, it := range []struct {
		menu, product string
		price         any
	}{{shared, cold, 30000}, {shared, hot, 23000}, {hotOnly, hot, 21000}, {shared, tea, 7000}, {shared, soda, nil}} {
		require.NoError(t, gdb.Exec(`INSERT INTO menu_items (menu_id, product_id, price) VALUES (?, ?, ?)`,
			it.menu, it.product, it.price).Error)
	}
	catCold := id(`INSERT INTO categories (name) VALUES ('Cacao') RETURNING id`)
	catHot := id(`INSERT INTO categories (name) VALUES ('Đồ nóng') RETURNING id`)
	require.NoError(t, gdb.Exec(`INSERT INTO product_categories (product_id, category_id) VALUES (?, ?), (?, ?), (?, ?)`,
		cold, catCold, hot, catHot, hot, catCold).Error)

	partnerID := id(`INSERT INTO partners (name, menu_id) VALUES ('Quán 1', ?) RETURNING id`, shared)
	oldItems := `[{"product_id":"` + hot + `","name":"Cacao nóng","unit_price":23000,"qty":1,"sweet":"less","temperature":"hot","volume_ml":360,"line_total":23000}]`
	require.NoError(t, gdb.Exec(`INSERT INTO orders (code, qr_token, partner_id, partner_name, table_label, items, total, status,
		client_id, idempotency_key) VALUES ('A1', 't', ?, 'Quán 1', 'Bàn 1', ?::jsonb, 23000, 'sent', 'c', 'k')`,
		partnerID, oldItems).Error)

	require.NoError(t, db.MigrateTo(url, 10))

	type productRow struct {
		ID, Name string
		ImageURL *string
		HasSweet bool
		Sort     int
	}
	var ps []productRow
	require.NoError(t, gdb.Raw(`SELECT id, name, image_url, has_sweet, sort FROM products ORDER BY name`).Scan(&ps).Error)
	img := "https://img.test/hot.webp"
	assert.Equal(t, []productRow{
		{ID: cold, Name: "Cacao", ImageURL: &img, HasSweet: true, Sort: 2},
		{ID: ginger, Name: "Gừng nóng", HasSweet: true},
		{ID: soda, Name: "Soda", HasSweet: true},
		{ID: tea, Name: "Trà đá", HasSweet: true},
	}, ps, "món nóng của cặp bị xoá, món lạnh mang ảnh, độ ngọt và thứ tự gộp")

	type variantRow struct {
		ProductID, Temperature string
		VolumeML               *int
		Price                  int64
		Available, HasIce      bool
	}
	var vs []variantRow
	require.NoError(t, gdb.Raw(`SELECT product_id, temperature, volume_ml, price, available, has_ice FROM product_variants
		ORDER BY product_id, temperature`).Scan(&vs).Error)
	ml := func(v int) *int { return &v }
	want := []variantRow{
		{cold, "cold", ml(500), 25000, true, true},
		{cold, "hot", ml(360), 22000, true, false},
		{soda, "cold", nil, 20000, true, true},
		{ginger, "hot", nil, 15000, true, false},
		{tea, "cold", ml(400), 5000, false, true},
	}
	sort.Slice(want, func(i, j int) bool {
		return want[i].ProductID+want[i].Temperature < want[j].ProductID+want[j].Temperature
	})
	assert.Equal(t, want, vs)

	type itemRow struct {
		MenuID, ProductID   string
		ColdPrice, HotPrice *int64
	}
	var items []itemRow
	require.NoError(t, gdb.Raw(`SELECT menu_id, product_id, cold_price, hot_price FROM menu_items ORDER BY menu_id, product_id`).
		Scan(&items).Error)
	price := func(v int64) *int64 { return &v }
	wantItems := []itemRow{
		{shared, cold, price(30000), price(23000)},
		{shared, tea, price(7000), nil},
		{shared, soda, nil, nil},
		{hotOnly, cold, nil, price(21000)},
	}
	sort.Slice(wantItems, func(i, j int) bool {
		return wantItems[i].MenuID+wantItems[i].ProductID < wantItems[j].MenuID+wantItems[j].ProductID
	})
	assert.Equal(t, wantItems, items)

	var cats []string
	require.NoError(t, gdb.Raw(`SELECT category_id FROM product_categories WHERE product_id = ? ORDER BY category_id`, cold).
		Scan(&cats).Error)
	wantCats := []string{catCold, catHot}
	sort.Strings(wantCats)
	assert.Equal(t, wantCats, cats)

	var o orders.Order
	require.NoError(t, gdb.First(&o, "code = 'A1'").Error)
	require.Len(t, o.Items, 1)
	assert.Equal(t, hot, o.Items[0].ProductID.String(), "đơn cũ giữ id món nóng đã xoá")
	assert.Equal(t, "1 Cacao nóng (nóng, 360ml, ít ngọt)", o.Items.Summary(), "đơn cũ in như trước khi gộp")

	// Lùi rồi lên lại không lỗi; lùi giữ một loại mỗi món (lạnh trước).
	require.NoError(t, db.MigrateTo(url, 9))
	var back struct {
		Price       int64
		Temperature string
		Available   bool
	}
	require.NoError(t, gdb.Raw(`SELECT price, temperature, available FROM products WHERE id = ?`, cold).
		Row().Scan(&back.Price, &back.Temperature, &back.Available))
	assert.Equal(t, int64(25000), back.Price)
	assert.Equal(t, "cold", back.Temperature)
	require.NoError(t, db.MigrateTo(url, 10))
}

// Loại nóng không bao giờ có đá; mỗi món tối đa một loại mỗi nhiệt độ.
func TestProductVariantConstraints(t *testing.T) {
	gdb := testdb.Open(t)
	p := testdb.SeedProduct(t, gdb, testdb.ProductOpts{Name: "Cacao", NoVariants: true})
	err := gdb.Exec(`INSERT INTO product_variants (product_id, temperature, price, has_ice) VALUES (?, 'hot', 1, true)`, p).Error
	var pgErr *pgconn.PgError
	require.ErrorAs(t, err, &pgErr)
	assert.Equal(t, "23514", pgErr.Code)

	testdb.SeedVariant(t, gdb, p, testdb.VariantOpts{})
	err = gdb.Exec(`INSERT INTO product_variants (product_id, temperature, price) VALUES (?, 'cold', 1)`, p).Error
	require.ErrorAs(t, err, &pgErr)
	assert.Equal(t, "23505", pgErr.Code)
}

// Topping phải có tên, giá từ 0 đến 10.000.000; xoá món hoặc topping thì liên kết món–topping tự mất.
func TestToppingConstraints(t *testing.T) {
	gdb := testdb.Open(t)
	check := func(err error, constraint string) {
		t.Helper()
		var pgErr *pgconn.PgError
		require.ErrorAs(t, err, &pgErr)
		assert.Equal(t, constraint, pgErr.ConstraintName)
	}
	check(gdb.Exec(`INSERT INTO toppings (name, price) VALUES ('  ', 5000)`).Error, "toppings_name_check")
	check(gdb.Exec(`INSERT INTO toppings (name, price) VALUES ('Nha đam', -1)`).Error, "toppings_price_check")
	check(gdb.Exec(`INSERT INTO toppings (name, price) VALUES ('Nha đam', 10000001)`).Error, "toppings_price_check")

	free := testdb.SeedTopping(t, gdb, testdb.ToppingOpts{Name: "Cơm", Price: 0})
	pearl := testdb.SeedTopping(t, gdb, testdb.ToppingOpts{Name: "Trân châu đen", Price: 7000})
	// Trùng tên được phép: cùng tên khác giá là hai topping riêng.
	testdb.SeedTopping(t, gdb, testdb.ToppingOpts{Name: "Cơm", Price: 5000})

	tea := testdb.SeedProduct(t, gdb, testdb.ProductOpts{Name: "Trà sữa"})
	rice := testdb.SeedProduct(t, gdb, testdb.ProductOpts{Name: "Cơm gà", Food: true})
	testdb.LinkTopping(t, gdb, tea, pearl)
	testdb.LinkTopping(t, gdb, rice, pearl)
	testdb.LinkTopping(t, gdb, rice, free)
	check(gdb.Exec(`INSERT INTO product_toppings (product_id, topping_id) VALUES (?, ?)`, tea, pearl).Error, "product_toppings_pkey")

	links := func() int64 {
		var n int64
		require.NoError(t, gdb.Raw(`SELECT count(*) FROM product_toppings`).Scan(&n).Error)
		return n
	}
	require.Equal(t, int64(3), links())
	require.NoError(t, gdb.Exec(`DELETE FROM products WHERE id = ?`, tea).Error)
	assert.Equal(t, int64(2), links(), "xoá món thì liên kết của món mất")
	require.NoError(t, gdb.Exec(`DELETE FROM toppings WHERE id = ?`, pearl).Error)
	assert.Equal(t, int64(1), links(), "xoá topping thì liên kết của topping mất")
}

// Món cũ thành đồ uống, loại và giá giữ nguyên; loại "none" không có dung tích hay đá; lùi rồi lên lại chạy được.
func TestFoodProductsMigration(t *testing.T) {
	gdb := testdb.Open(t)
	url := testdb.URL()
	t.Cleanup(func() { require.NoError(t, db.Migrate(url, db.Up)) })
	require.NoError(t, db.MigrateTo(url, 11))

	var drink string
	require.NoError(t, gdb.Raw(`INSERT INTO products (name) VALUES ('Cà phê sữa') RETURNING id`).Row().Scan(&drink))
	require.NoError(t, gdb.Exec(`INSERT INTO product_variants (product_id, temperature, volume_ml, price, has_ice)
		VALUES (?, 'cold', 500, 25000, true)`, drink).Error)

	require.NoError(t, db.MigrateTo(url, 12))

	var kind string
	var price int64
	require.NoError(t, gdb.Raw(`SELECT p.kind, v.price FROM products p JOIN product_variants v ON v.product_id = p.id
		WHERE p.id = ?`, drink).Row().Scan(&kind, &price))
	assert.Equal(t, "drink", kind)
	assert.Equal(t, int64(25000), price)

	food := testdb.SeedProduct(t, gdb, testdb.ProductOpts{Name: "Bánh mì", Food: true, Variants: []testdb.VariantOpts{{None: true, Price: 30000}}})
	menuID := testdb.SeedMenu(t, gdb, "Menu đồ ăn")
	testdb.SetMenuPrice(t, gdb, menuID, food, "none", 28000)

	require.NoError(t, db.MigrateTo(url, 11))
	var n int64
	require.NoError(t, gdb.Raw(`SELECT count(*) FROM products WHERE id = ?`, food).Row().Scan(&n))
	assert.Zero(t, n, "down xoá đồ ăn")
	require.NoError(t, gdb.Raw(`SELECT count(*) FROM product_variants WHERE product_id = ?`, drink).Row().Scan(&n))
	assert.Equal(t, int64(1), n, "down giữ loại của đồ uống")
	require.NoError(t, db.MigrateTo(url, 12))
}

// Loại chỉ là cold/hot/none; loại "none" không có dung tích hay đá; giá riêng trong menu không âm; kind chỉ drink/food.
func TestFoodProductConstraints(t *testing.T) {
	gdb := testdb.Open(t)
	p := testdb.SeedProduct(t, gdb, testdb.ProductOpts{Name: "Bánh mì", Food: true, NoVariants: true})
	check := func(err error, constraint string) {
		t.Helper()
		var pgErr *pgconn.PgError
		require.ErrorAs(t, err, &pgErr)
		assert.Equal(t, constraint, pgErr.ConstraintName)
	}
	check(gdb.Exec(`INSERT INTO product_variants (product_id, temperature, volume_ml, price) VALUES (?, 'none', 200, 1)`, p).Error,
		"product_variants_none_check")
	// Ràng buộc "chỉ loại lạnh có đá" có từ trước cũng chặn dòng này, và Postgres kiểm CHECK theo thứ tự tên.
	check(gdb.Exec(`INSERT INTO product_variants (product_id, temperature, price, has_ice) VALUES (?, 'none', 1, true)`, p).Error,
		"product_variants_check")
	check(gdb.Exec(`INSERT INTO product_variants (product_id, temperature, price) VALUES (?, 'warm', 1)`, p).Error,
		"product_variants_temperature_check")
	check(gdb.Exec(`UPDATE products SET kind = 'snack' WHERE id = ?`, p).Error, "products_kind_check")
	menuID := testdb.SeedMenu(t, gdb, "Menu đồ ăn")
	check(gdb.Exec(`INSERT INTO menu_items (menu_id, product_id, price) VALUES (?, ?, -1)`, menuID, p).Error,
		"menu_items_price_check")
	testdb.SeedVariant(t, gdb, p, testdb.VariantOpts{None: true, Price: 30000})
}

// Quán có sale phải có tỷ lệ; hoa hồng sale chỉ ghi trên đơn `paid`; điều chỉnh thuộc đúng một quán hoặc một sale.
func TestSalesConstraints(t *testing.T) {
	gdb := testdb.Open(t)
	sale := testdb.SeedSale(t, gdb, testdb.SaleOpts{Name: "Anh Tuấn"})
	partner := testdb.SeedPartner(t, gdb, testdb.PartnerOpts{Name: "Quán Mây"})
	check := func(err error, constraint string) {
		t.Helper()
		var pgErr *pgconn.PgError
		require.ErrorAs(t, err, &pgErr)
		assert.Equal(t, constraint, pgErr.ConstraintName)
	}

	check(gdb.Exec(`INSERT INTO sales (name) VALUES ('ANH TUẤN')`).Error, "sales_name_lower_key")
	check(gdb.Exec(`UPDATE partners SET sale_id = ? WHERE id = ?`, sale, partner).Error, "partners_sale_rate_check")
	check(gdb.Exec(`UPDATE partners SET sale_commission_rate = 0.05 WHERE id = ?`, partner).Error, "partners_sale_rate_check")
	require.NoError(t, gdb.Exec(`UPDATE partners SET sale_id = ?, sale_commission_rate = 0.05 WHERE id = ?`, sale, partner).Error)

	check(gdb.Exec(`INSERT INTO adjustments (amount, reason, created_by) VALUES (1, 'x', 'seller')`).Error, "adjustments_target_check")
	check(gdb.Exec(`INSERT INTO adjustments (partner_id, sale_id, amount, reason, created_by) VALUES (?, ?, 1, 'x', 'seller')`,
		partner, sale).Error, "adjustments_target_check")
	require.NoError(t, gdb.Exec(`INSERT INTO adjustments (sale_id, amount, reason, created_by) VALUES (?, -1000, 'x', 'seller')`, sale).Error)

	check(gdb.Exec(`INSERT INTO orders (code, qr_token, partner_id, partner_name, table_label, items, total, subtotal, status,
		client_id, idempotency_key, sale_id, sale_commission_rate, sale_commission_amount)
		VALUES ('ABC123', 't', ?, 'Quán Mây', 'B1', '[]', 1000, 1000, 'sent', 'c', 'k', ?, 0.05, 50)`, partner, sale).Error,
		"orders_sale_snapshot_check")
}

// Tiền trên đơn khớp nhau (total = subtotal - discount_total); chỉ đơn có ưu đãi mới có giảm và có bản sao ưu đãi;
// đơn có ưu đãi trả tối thiểu 10.000đ; ưu đãi bắt đầu trước khi kết thúc.
func TestCampaignConstraints(t *testing.T) {
	gdb := testdb.Open(t)
	partner := testdb.SeedPartner(t, gdb, testdb.PartnerOpts{Name: "Quán Mây"})
	var cid string
	require.NoError(t, gdb.Raw(`INSERT INTO campaigns (name, kind, config_version, config)
		VALUES ('Giảm 10%', 'order_discount', 1, '{}') RETURNING id`).Row().Scan(&cid))
	check := func(err error, constraint string) {
		t.Helper()
		var pgErr *pgconn.PgError
		require.ErrorAs(t, err, &pgErr)
		assert.Equal(t, constraint, pgErr.ConstraintName)
	}
	insert := func(key string, subtotal, discount, total int64, campaign any, snapshot any) error {
		return gdb.Exec(`INSERT INTO orders (code, qr_token, partner_id, partner_name, table_label, items, subtotal,
			discount_total, total, campaign_id, campaign_snapshot, status, client_id, idempotency_key)
			VALUES (?, 't', ?, 'Quán Mây', 'B1', '[]', ?, ?, ?, ?, ?::jsonb, 'sent', 'c', ?)`,
			key, partner, subtotal, discount, total, campaign, snapshot, key).Error
	}

	check(insert("K00001", 20000, 0, 19000, nil, nil), "orders_discount_check")
	check(insert("K00002", 20000, 1000, 19000, cid, nil), "orders_campaign_snapshot_check")
	check(insert("K00003", 20000, 1000, 19000, nil, nil), "orders_campaign_discount_check")
	check(insert("K00004", 12000, 3000, 9000, cid, `{"name":"Giảm 10%"}`), "orders_min_payable_check")
	require.NoError(t, insert("K00005", 20000, 2000, 18000, cid, `{"name":"Giảm 10%"}`))

	check(gdb.Exec(`INSERT INTO campaigns (name, kind, config_version, config, starts_at, ends_at)
		VALUES ('Sai giờ', 'order_discount', 1, '{}', '2026-12-11T10:00:00Z', '2026-12-11T10:00:00Z')`).Error,
		"campaigns_window_check")
}

// Đơn cũ có tạm tính bằng tổng và không có giảm sau khi thêm ưu đãi.
func TestCampaignsMigrationBackfillsSubtotal(t *testing.T) {
	gdb := testdb.Open(t)
	url := testdb.URL()
	t.Cleanup(func() { require.NoError(t, db.Migrate(url, db.Up)) })
	partner := testdb.SeedPartner(t, gdb, testdb.PartnerOpts{Name: "Quán Mây"})
	require.NoError(t, db.MigrateTo(url, 12))

	var id string
	require.NoError(t, gdb.Raw(`INSERT INTO orders (code, qr_token, partner_id, partner_name, table_label, items, total,
		status, client_id, idempotency_key) VALUES ('OLD001', 't', ?, 'Quán Mây', 'B1', '[]', 45000, 'sent', 'c', 'k-old')
		RETURNING id`, partner).Row().Scan(&id))

	require.NoError(t, db.MigrateTo(url, 13))

	var subtotal, discount int64
	require.NoError(t, gdb.Raw(`SELECT subtotal, discount_total FROM orders WHERE id = ?`, id).Row().Scan(&subtotal, &discount))
	assert.Equal(t, int64(45000), subtotal)
	assert.Zero(t, discount)
}

// Đợt giảm toàn menu: tên 1–40 ký tự, giảm 1–99%, bắt đầu trước khi kết thúc. Đơn có phần giảm toàn menu
// thì phải có snapshot đợt và ngược lại; xoá quán thì liên kết đợt–quán tự mất.
func TestMenuDiscountConstraints(t *testing.T) {
	gdb := testdb.Open(t)
	partner := testdb.SeedPartner(t, gdb, testdb.PartnerOpts{Name: "Quán Mây"})
	check := func(err error, constraint string) {
		t.Helper()
		var pgErr *pgconn.PgError
		require.ErrorAs(t, err, &pgErr)
		assert.Equal(t, constraint, pgErr.ConstraintName)
	}
	discount := func(name string, percent int, starts, ends string) error {
		return gdb.Exec(`INSERT INTO menu_discounts (name, percent, starts_at, ends_at) VALUES (?, ?, ?, ?)`,
			name, percent, starts, ends).Error
	}
	check(discount("  ", 5, "2026-12-20T08:00:00Z", "2026-12-22T08:00:00Z"), "menu_discounts_name_check")
	check(discount(strings.Repeat("a", 41), 5, "2026-12-20T08:00:00Z", "2026-12-22T08:00:00Z"), "menu_discounts_name_check")
	check(discount("Khai trương", 0, "2026-12-20T08:00:00Z", "2026-12-22T08:00:00Z"), "menu_discounts_percent_check")
	check(discount("Khai trương", 100, "2026-12-20T08:00:00Z", "2026-12-22T08:00:00Z"), "menu_discounts_percent_check")
	check(discount("Khai trương", 5, "2026-12-22T08:00:00Z", "2026-12-22T08:00:00Z"), "menu_discounts_window_check")

	var mid string
	require.NoError(t, gdb.Raw(`INSERT INTO menu_discounts (name, percent, starts_at, ends_at)
		VALUES ('Khai trương', 5, '2026-12-20T08:00:00Z', '2026-12-22T08:00:00Z') RETURNING id`).Row().Scan(&mid))
	require.NoError(t, gdb.Exec(`INSERT INTO menu_discount_partners (menu_discount_id, partner_id) VALUES (?, ?)`, mid, partner).Error)

	insert := func(key string, menuDiscount int64, snapshot any) error {
		return gdb.Exec(`INSERT INTO orders (code, qr_token, partner_id, partner_name, table_label, items, subtotal,
			total, menu_discount_total, menu_discount_snapshot, status, client_id, idempotency_key)
			VALUES (?, 't', ?, 'Quán Mây', 'B1', '[]', 24000, 24000, ?, ?::jsonb, 'sent', 'c', ?)`,
			key, partner, menuDiscount, snapshot, key).Error
	}
	check(insert("M00001", 1000, nil), "orders_menu_discount_check")
	check(insert("M00002", 0, `{"name":"Khai trương","percent":5}`), "orders_menu_discount_check")
	check(insert("M00003", -1, `{"name":"Khai trương","percent":5}`), "orders_menu_discount_total_check")
	require.NoError(t, insert("M00004", 1000, `{"name":"Khai trương","percent":5}`))
	require.NoError(t, insert("M00005", 0, nil))

	require.NoError(t, gdb.Exec(`DELETE FROM orders`).Error)
	require.NoError(t, gdb.Exec(`DELETE FROM partners WHERE id = ?`, partner).Error)
	var n int64
	require.NoError(t, gdb.Raw(`SELECT count(*) FROM menu_discount_partners`).Scan(&n).Error)
	assert.Zero(t, n, "xoá quán thì liên kết đợt–quán mất")
}

// Đơn cũ không có phần giảm toàn menu sau migration; lùi rồi lên lại chạy được.
func TestMenuDiscountsMigrationKeepsOrders(t *testing.T) {
	gdb := testdb.Open(t)
	url := testdb.URL()
	t.Cleanup(func() { require.NoError(t, db.Migrate(url, db.Up)) })
	partner := testdb.SeedPartner(t, gdb, testdb.PartnerOpts{Name: "Quán Mây"})
	require.NoError(t, db.MigrateTo(url, 17))

	var id string
	require.NoError(t, gdb.Raw(`INSERT INTO orders (code, qr_token, partner_id, partner_name, table_label, items, subtotal,
		total, status, client_id, idempotency_key) VALUES ('OLD001', 't', ?, 'Quán Mây', 'B1', '[]', 45000, 45000, 'sent', 'c', 'k-old')
		RETURNING id`, partner).Row().Scan(&id))

	require.NoError(t, db.MigrateTo(url, 18))
	var total int64
	var snapshot *string
	require.NoError(t, gdb.Raw(`SELECT menu_discount_total, menu_discount_snapshot::text FROM orders WHERE id = ?`, id).
		Row().Scan(&total, &snapshot))
	assert.Zero(t, total)
	assert.Nil(t, snapshot)

	require.NoError(t, db.MigrateTo(url, 17))
	require.NoError(t, db.MigrateTo(url, 18))
}

// TestModelsMatchSchema bắt lệch giữa struct GORM và migration (không dùng AutoMigrate).
func TestModelsMatchSchema(t *testing.T) {
	gdb := testdb.Open(t)
	models := []any{
		&partners.Partner{}, &menus.Menu{}, &menus.Item{}, &products.Product{}, &products.Variant{}, &qrcodes.QRCode{},
		&categories.Category{}, &categories.ProductCategory{},
		&toppings.Topping{}, &toppings.ProductTopping{},
		&orders.Order{}, &orders.Event{}, &reports.Adjustment{}, &menu.PageView{}, &sales.Sale{},
		&campaigns.Campaign{}, &campaigns.CampaignPartner{},
		&menudiscounts.MenuDiscount{}, &menudiscounts.MenuDiscountPartner{},
		&settings.Settings{}, &notifications.Outbox{}, &notifications.Heartbeat{}, &zalo.Account{},
	}
	cache := &sync.Map{}
	for _, m := range models {
		s, err := schema.Parse(m, cache, gdb.NamingStrategy)
		require.NoError(t, err)
		t.Run(s.Table, func(t *testing.T) {
			cols, err := gdb.Migrator().ColumnTypes(m)
			require.NoError(t, err)
			var dbCols []string
			for _, c := range cols {
				dbCols = append(dbCols, c.Name())
			}
			var modelCols []string
			for _, f := range s.Fields {
				if f.DBName != "" {
					modelCols = append(modelCols, f.DBName)
				}
			}
			sort.Strings(dbCols)
			sort.Strings(modelCols)
			assert.Equal(t, dbCols, modelCols)

			if f := s.LookUpField("updated_at"); f != nil {
				assert.NotZero(t, f.AutoUpdateTime, "updated_at phải có autoUpdateTime")
			}
		})
	}
}

func TestGORMUpdatesBumpUpdatedAt(t *testing.T) {
	gdb := testdb.Open(t)
	id := testdb.SeedPartner(t, gdb, testdb.PartnerOpts{})
	var before partners.Partner
	require.NoError(t, gdb.First(&before, "id = ?", id).Error)
	time.Sleep(10 * time.Millisecond)
	require.NoError(t, gdb.Model(&partners.Partner{}).Where("id = ?", id).Updates(map[string]any{"name": "Quán mới"}).Error)
	var after partners.Partner
	require.NoError(t, gdb.First(&after, "id = ?", id).Error)
	assert.True(t, after.UpdatedAt.After(before.UpdatedAt))
	assert.True(t, after.CommissionRate.Equal(before.CommissionRate))
}
