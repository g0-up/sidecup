package orders

import (
	"encoding/json"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"sidecup/api/internal/features/menu"
	"sidecup/api/internal/features/menudiscounts"
	"sidecup/api/internal/features/products"
	"sidecup/api/internal/features/settings"
	"sidecup/api/internal/features/toppings"
)

func menuTable() menu.Table {
	milk := menu.MenuProduct{
		Product: products.Product{ID: uuid.New(), Name: "Trà sữa", Kind: "drink", HasSweet: true},
		Variants: []products.Variant{
			{Temperature: "cold", Price: 25000, Available: true, HasIce: true},
			{Temperature: "hot", Price: 1000, Available: true},
		},
		Toppings: []toppings.Topping{{ID: uuid.New(), Name: "Trân châu đen", Price: 7000, Active: true}},
	}
	milk.Variants[0].ProductID, milk.Variants[1].ProductID = milk.ID, milk.ID
	return menu.Table{Products: []menu.MenuProduct{milk}}
}

func TestCatalogOfAppliesMenuDiscount(t *testing.T) {
	table := menuTable()
	pid := table.Products[0].ID

	plain := catalogOf(table, nil)
	assert.Equal(t, int64(25000), plain[pid]["cold"].Price)
	assert.Zero(t, plain[pid]["cold"].ListPrice, "không có đợt thì không có giá gốc")

	md := &menudiscounts.Active{ID: uuid.New(), Name: "Khai trương", Percent: 5}
	c := catalogOf(table, md)
	assert.Equal(t, int64(24000), c[pid]["cold"].Price, "25.000 × 95% = 23.750, làm tròn lên 24.000")
	assert.Equal(t, int64(25000), c[pid]["cold"].ListPrice)
	assert.Equal(t, int64(1000), c[pid]["hot"].Price, "giảm không đổi giá thì giữ giá gốc")
	assert.Zero(t, c[pid]["hot"].ListPrice, "giá không đổi thì không gạch giá")
	assert.Equal(t, int64(7000), c[pid]["cold"].Toppings[0].Price, "topping không giảm")
}

func TestMergeLinesKeepsListPrice(t *testing.T) {
	table := menuTable()
	p := table.Products[0]
	md := &menudiscounts.Active{ID: uuid.New(), Name: "Khai trương", Percent: 10}
	cold := "cold"
	top := []ToppingReq{{ID: p.Toppings[0].ID, Qty: 1}}
	items, total, err := MergeLines([]LineReq{
		{ProductID: p.ID, Temperature: &cold, Qty: 1, Toppings: top},
		{ProductID: p.ID, Temperature: &cold, Qty: 2, Toppings: top},
	}, catalogOf(table, md))
	require.NoError(t, err)
	require.Len(t, items, 1, "hai dòng cùng lựa chọn gộp làm một")
	assert.Equal(t, int64(22500), items[0].UnitPrice)
	assert.Equal(t, int64(25000), items[0].ListPrice)
	assert.Equal(t, int64((22500+7000)*3), total, "thành tiền theo giá bán, topping giữ giá")
	assert.Equal(t, int64(2500*3), MenuDiscountOf(items))
}

func TestMenuDiscountOfSkipsLinesWithoutListPrice(t *testing.T) {
	assert.Zero(t, MenuDiscountOf(nil))
	assert.Equal(t, int64(2000), MenuDiscountOf(OrderItems{
		{UnitPrice: 24000, ListPrice: 25000, Qty: 2},
		{UnitPrice: 10000, Qty: 3},
	}))
}

func TestCheckMoneyMenuDiscount(t *testing.T) {
	mdID := uuid.New()
	valid := func() *Order {
		return &Order{
			Items: OrderItems{
				{UnitPrice: 24000, ListPrice: 25000, Qty: 2, LineTotal: 48000},
				{UnitPrice: 10000, Qty: 1, LineTotal: 10000},
			},
			Subtotal: 58000, Total: 58000, MenuDiscountTotal: 2000,
			MenuDiscountSnapshot: &MenuDiscountSnapshot{ID: mdID, Name: "Khai trương", Percent: 5},
		}
	}
	require.NoError(t, checkMoney(valid()))
	cases := []struct {
		name   string
		mutate func(o *Order)
	}{
		{"giá gốc bằng giá bán", func(o *Order) { o.Items[0].ListPrice = 24000; o.MenuDiscountTotal = 0 }},
		{"giá gốc thấp hơn giá bán", func(o *Order) { o.Items[0].ListPrice = 23000; o.MenuDiscountTotal = -2000 }},
		{"tổng giảm khác các dòng", func(o *Order) { o.MenuDiscountTotal = 3000 }},
		{"có giảm mà thiếu snapshot", func(o *Order) { o.MenuDiscountSnapshot = nil }},
		{"có snapshot mà không giảm", func(o *Order) {
			o.Items[0].ListPrice = 0
			o.MenuDiscountTotal = 0
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			o := valid()
			tc.mutate(o)
			assert.Error(t, checkMoney(o))
		})
	}
}

func TestOrderViewMenuDiscount(t *testing.T) {
	body, err := json.Marshal(ToPublic(Order{Items: OrderItems{{UnitPrice: 15000, Qty: 1, LineTotal: 15000}}},
		settings.Settings{}, false))
	require.NoError(t, err)
	var old map[string]any
	require.NoError(t, json.Unmarshal(body, &old))
	assert.Contains(t, old, "menu_discount")
	assert.Nil(t, old["menu_discount"], "đơn cũ không có giảm toàn menu")
	assert.NotContains(t, old["items"].([]any)[0], "list_price")

	o := Order{
		Items:             OrderItems{{UnitPrice: 24000, ListPrice: 25000, Qty: 2, LineTotal: 48000}},
		MenuDiscountTotal: 2000, MenuDiscountSnapshot: &MenuDiscountSnapshot{ID: uuid.New(), Name: "Khai trương", Percent: 5},
	}
	v := ToSeller(o)
	assert.Equal(t, &MenuDiscountView{Name: "Khai trương", Percent: 5, Amount: 2000}, v.MenuDiscount)
	body, err = json.Marshal(v)
	require.NoError(t, err)
	assert.Contains(t, string(body), `"list_price":25000`)
	assert.Contains(t, string(body), `"menu_discount":{"name":"Khai trương","percent":5,"amount":2000}`)
}
