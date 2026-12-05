//go:build integration

package db_test

import (
	"sort"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm/schema"

	"sidecup/api/internal/features/categories"
	"sidecup/api/internal/features/menu"
	"sidecup/api/internal/features/menus"
	"sidecup/api/internal/features/notifications"
	"sidecup/api/internal/features/orders"
	"sidecup/api/internal/features/partners"
	"sidecup/api/internal/features/products"
	"sidecup/api/internal/features/qrcodes"
	"sidecup/api/internal/features/reports"
	"sidecup/api/internal/features/settings"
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
	assert.Equal(t, uint(9), v)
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

// Một nhóm có tối đa một món mỗi loại; món không ghép (group_id NULL) không bao giờ đụng nhau.
func TestProductGroupAllowsOneProductPerTemperature(t *testing.T) {
	gdb := testdb.Open(t)
	coldA := testdb.SeedProduct(t, gdb, testdb.ProductOpts{Name: "Cacao lạnh"})
	coldB := testdb.SeedProduct(t, gdb, testdb.ProductOpts{Name: "Cacao lạnh 2"})
	hot := testdb.SeedProduct(t, gdb, testdb.ProductOpts{Name: "Cacao nóng", Hot: true})

	var nulls int
	require.NoError(t, gdb.Raw(`SELECT count(*) FROM products WHERE id IN (?, ?, ?) AND group_id IS NULL`,
		coldA, coldB, hot).Row().Scan(&nulls))
	assert.Equal(t, 3, nulls, "món mới tạo không ghép")

	group := testdb.PairProducts(t, gdb, coldA, hot)
	err := gdb.Exec(`UPDATE products SET group_id = ? WHERE id = ?`, group, coldB).Error
	var pgErr *pgconn.PgError
	require.ErrorAs(t, err, &pgErr)
	assert.Equal(t, "23505", pgErr.Code)
	assert.Equal(t, "products_group_temperature_key", pgErr.ConstraintName)

	// Món lạnh thứ hai vẫn ghép được ở nhóm khác: ràng buộc chỉ tính trong từng nhóm.
	hot2 := testdb.SeedProduct(t, gdb, testdb.ProductOpts{Name: "Trà gừng nóng", Hot: true})
	other := testdb.PairProducts(t, gdb, coldB, hot2)
	assert.NotEqual(t, group, other)
}

// TestModelsMatchSchema bắt lệch giữa struct GORM và migration (không dùng AutoMigrate).
func TestModelsMatchSchema(t *testing.T) {
	gdb := testdb.Open(t)
	models := []any{
		&partners.Partner{}, &menus.Menu{}, &menus.Item{}, &products.Product{}, &qrcodes.QRCode{},
		&categories.Category{}, &categories.ProductCategory{},
		&orders.Order{}, &orders.Event{}, &reports.Adjustment{}, &menu.PageView{},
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
