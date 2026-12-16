package orders

import (
	"encoding/json"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"sidecup/api/internal/platform/apperr"
)

func ptr(s string) *string { return &s }

func intPtr(v int) *int { return &v }

var (
	tea = Priced{ProductID: uuid.New(), Name: "Trà đá", Temperature: "cold", Price: 15000, HasSweet: true, HasIce: true,
		Available: true}
	water  = Priced{ProductID: uuid.New(), Name: "Nước suối", Temperature: "cold", Price: 10000, Available: true}
	soldOu = Priced{ProductID: uuid.New(), Name: "Sinh tố bơ", Temperature: "cold", Price: 35000, HasSweet: true,
		HasIce: true}
	cacaoCold = Priced{ProductID: cacaoID, Name: "Cacao", Temperature: "cold", VolumeML: intPtr(500), Price: 25000,
		HasSweet: true, HasIce: true, Available: true}
	cacaoHot = Priced{ProductID: cacaoID, Name: "Cacao", Temperature: "hot", VolumeML: intPtr(360), Price: 22000,
		HasSweet: true, Available: true}
	cacaoID = uuid.New()
	banhMi  = Priced{ProductID: uuid.New(), Name: "Bánh mì", Temperature: "none", Price: 30000, Available: true}
)

func catalog(extra ...Priced) Catalog {
	c := Catalog{}
	for _, p := range append([]Priced{tea, water, soldOu, cacaoCold, cacaoHot}, extra...) {
		c.Add(p)
	}
	return c
}

func TestMergeLinesMergesSameOptionsAndDefaults(t *testing.T) {
	items, total, err := MergeLines([]LineReq{
		{ProductID: tea.ProductID, Qty: 1},
		{ProductID: tea.ProductID, Qty: 2, Sweet: ptr("medium"), Ice: ptr("normal")}, // trùng mặc định → gộp
		{ProductID: tea.ProductID, Qty: 1, Sweet: ptr("less")},
		{ProductID: water.ProductID, Qty: 2},
	}, catalog())
	require.NoError(t, err)
	require.Len(t, items, 3)
	assert.Equal(t, 3, items[0].Qty)
	assert.Equal(t, "medium", *items[0].Sweet)
	assert.Equal(t, "normal", *items[0].Ice)
	assert.Equal(t, int64(45000), items[0].LineTotal)
	assert.Equal(t, "less", *items[1].Sweet)
	assert.Nil(t, items[2].Sweet, "món không có tuỳ chọn thì không gán mặc định")
	assert.Equal(t, int64(45000+15000+20000), total)
	assert.Equal(t, "3 Trà đá (lạnh), 1 Trà đá (lạnh, ít ngọt), 2 Nước suối (lạnh)", items.Summary())
}

func TestMergeLinesLimitsItemsPerOrder(t *testing.T) {
	coffee := Priced{ProductID: uuid.New(), Name: "Cà phê sữa", Temperature: "cold", VolumeML: intPtr(500), Price: 25000,
		HasIce: true, Available: true}
	tooMany := func(lines ...LineReq) {
		t.Helper()
		_, _, err := MergeLines(lines, catalog(banhMi, coffee))
		e, ok := apperr.As(err)
		require.True(t, ok)
		assert.Equal(t, 422, e.Status)
		assert.Equal(t, map[string]string{"items": "Tối đa 50 món mỗi đơn"}, e.Details["fields"])
	}

	items, _, err := MergeLines([]LineReq{{ProductID: tea.ProductID, Qty: 15}, {ProductID: tea.ProductID, Qty: 6}}, catalog())
	require.NoError(t, err, "không còn trần 20 mỗi dòng")
	assert.Equal(t, 21, items[0].Qty)

	_, _, err = MergeLines([]LineReq{{ProductID: banhMi.ProductID, Qty: 50}}, catalog(banhMi))
	require.NoError(t, err)

	tooMany(LineReq{ProductID: banhMi.ProductID, Qty: 30}, LineReq{ProductID: coffee.ProductID, Qty: 21})
	tooMany(LineReq{ProductID: banhMi.ProductID, Qty: 1 << 62}, LineReq{ProductID: banhMi.ProductID, Qty: 1 << 62})
}

func TestMergeLinesFoodHasNoTemperature(t *testing.T) {
	for _, temperature := range []*string{nil, ptr("none")} {
		items, total, err := MergeLines([]LineReq{{ProductID: banhMi.ProductID, Temperature: temperature, Qty: 2}}, catalog(banhMi))
		require.NoError(t, err)
		require.Len(t, items, 1)
		assert.Nil(t, items[0].Temperature)
		assert.Nil(t, items[0].VolumeML)
		assert.Nil(t, items[0].Sweet)
		assert.Nil(t, items[0].Ice)
		assert.Equal(t, int64(60000), total)
	}

	_, _, err := MergeLines([]LineReq{
		{ProductID: banhMi.ProductID, Qty: 1, Sweet: ptr("less")}, {ProductID: banhMi.ProductID, Qty: 1, Ice: ptr("none")},
	}, catalog(banhMi))
	e, ok := apperr.As(err)
	require.True(t, ok)
	assert.Equal(t, map[string]string{
		"items[0].sweet": "Món này không có tuỳ chọn độ ngọt", "items[1].ice": "Món này không có tuỳ chọn đá",
	}, e.Details["fields"])

	soldOutFood := banhMi
	soldOutFood.Available = false
	_, _, err = MergeLines([]LineReq{{ProductID: banhMi.ProductID, Qty: 1}}, catalog(soldOutFood))
	e, ok = apperr.As(err)
	require.True(t, ok)
	assert.Equal(t, "PRODUCT_UNAVAILABLE", e.Code)
}

func TestOrderItemsLines(t *testing.T) {
	coffee := Priced{ProductID: uuid.New(), Name: "Cà phê sữa", Temperature: "cold", VolumeML: intPtr(500), Price: 25000,
		HasIce: true, Available: true}
	items, total, err := MergeLines([]LineReq{
		{ProductID: banhMi.ProductID, Qty: 1}, {ProductID: coffee.ProductID, Temperature: ptr("cold"), Qty: 1},
	}, catalog(banhMi, coffee))
	require.NoError(t, err)
	assert.Equal(t, int64(55000), total)
	assert.Equal(t, "1 Bánh mì, 1 Cà phê sữa (lạnh, 500ml)", items.Summary())
	assert.Equal(t, []string{"1 Bánh mì: 30.000đ", "1 Cà phê sữa (lạnh, 500ml): 25.000đ"}, items.Lines())
}

func TestMergeLinesRejectsOptionsOnUnsupportedProduct(t *testing.T) {
	_, _, err := MergeLines([]LineReq{{ProductID: water.ProductID, Qty: 1, Ice: ptr("none")}}, catalog())
	e, ok := apperr.As(err)
	require.True(t, ok)
	assert.Equal(t, map[string]string{"items[0].ice": "Món này không có tuỳ chọn đá"}, e.Details["fields"])
}

func TestMergeLinesCollectsAllUnavailable(t *testing.T) {
	hidden := uuid.New()
	_, _, err := MergeLines([]LineReq{
		{ProductID: soldOu.ProductID, Qty: 1}, {ProductID: tea.ProductID, Qty: 1}, {ProductID: hidden, Qty: 1}, {ProductID: soldOu.ProductID, Qty: 2},
	}, catalog())
	e, ok := apperr.As(err)
	require.True(t, ok)
	assert.Equal(t, 409, e.Status)
	assert.Equal(t, "PRODUCT_UNAVAILABLE", e.Code)
	assert.Equal(t, []string{soldOu.ProductID.String(), hidden.String()}, e.Details["product_ids"])
	assert.Equal(t, []unavailableItem{
		{ProductID: soldOu.ProductID.String()}, {ProductID: hidden.String()}, {ProductID: soldOu.ProductID.String()},
	}, e.Details["items"])
}

// Một món hai loại: mỗi loại một dòng riêng, mỗi dòng ghi cứng loại, dung tích và giá lúc đặt.
func TestMergeLinesSnapshotsTemperatureAndVolume(t *testing.T) {
	items, total, err := MergeLines([]LineReq{
		{ProductID: cacaoID, Temperature: ptr("hot"), Qty: 2, Sweet: ptr("less")},
		{ProductID: cacaoID, Temperature: ptr("cold"), Qty: 1, Ice: ptr("none")},
		{ProductID: cacaoID, Temperature: ptr("hot"), Qty: 1, Sweet: ptr("less")},
	}, catalog())
	require.NoError(t, err)
	require.Len(t, items, 2)
	assert.Equal(t, "hot", *items[0].Temperature)
	assert.Equal(t, 360, *items[0].VolumeML)
	assert.Equal(t, 3, items[0].Qty)
	assert.Equal(t, int64(22000), items[0].UnitPrice)
	assert.Equal(t, "cold", *items[1].Temperature)
	assert.Equal(t, int64(25000), items[1].UnitPrice)
	assert.Equal(t, int64(3*22000+25000), total)
	assert.Equal(t, "3 Cacao (nóng, 360ml, ít ngọt), 1 Cacao (lạnh, 500ml, không đá)", items.Summary())

	// Loại đổi dung tích sau khi đặt không đổi dòng đã ghi.
	*cacaoHot.VolumeML = 500
	defer func() { *cacaoHot.VolumeML = 360 }()
	assert.Equal(t, 360, *items[0].VolumeML)
}

func TestMergeLinesRejectsIceOnHotVariant(t *testing.T) {
	_, _, err := MergeLines([]LineReq{{ProductID: cacaoID, Temperature: ptr("hot"), Qty: 1, Ice: ptr("less")}}, catalog())
	e, ok := apperr.As(err)
	require.True(t, ok)
	assert.Equal(t, map[string]string{"items[0].ice": "Món này không có tuỳ chọn đá"}, e.Details["fields"])
}

// Client cũ không gửi loại: món một loại vẫn đặt được, món hai loại phải chọn.
func TestMergeLinesTemperatureOmitted(t *testing.T) {
	items, _, err := MergeLines([]LineReq{{ProductID: tea.ProductID, Qty: 1}}, catalog())
	require.NoError(t, err)
	assert.Equal(t, "cold", *items[0].Temperature)

	_, _, err = MergeLines([]LineReq{{ProductID: tea.ProductID, Qty: 1}, {ProductID: cacaoID, Qty: 1}}, catalog())
	e, ok := apperr.As(err)
	require.True(t, ok)
	assert.Equal(t, 422, e.Status)
	assert.Equal(t, map[string]string{"items[1].temperature": "Chọn loại lạnh hoặc nóng"}, e.Details["fields"])
}

// Loại không có hoặc hết: chỉ loại đó vào lỗi, kèm loại khách đã chọn.
func TestMergeLinesUnavailableVariant(t *testing.T) {
	hotOut := cacaoHot
	hotOut.Available = false
	_, _, err := MergeLines([]LineReq{
		{ProductID: cacaoID, Temperature: ptr("cold"), Qty: 1},
		{ProductID: cacaoID, Temperature: ptr("hot"), Qty: 1},
		{ProductID: tea.ProductID, Temperature: ptr("hot"), Qty: 1},
	}, catalog(hotOut))
	e, ok := apperr.As(err)
	require.True(t, ok)
	assert.Equal(t, "PRODUCT_UNAVAILABLE", e.Code)
	assert.Equal(t, []string{cacaoID.String(), tea.ProductID.String()}, e.Details["product_ids"])
	assert.Equal(t, []unavailableItem{
		{ProductID: cacaoID.String(), Temperature: ptr("hot")}, {ProductID: tea.ProductID.String(), Temperature: ptr("hot")},
	}, e.Details["items"])
}

// Đơn đặt trước khi có loại món: JSON không có khoá mới, tóm tắt như trước, ghi lại cũng không thêm khoá.
func TestOldOrderItemsKeepSummaryAndShape(t *testing.T) {
	raw := `[{"product_id":"` + tea.ProductID.String() + `","name":"Trà đá","unit_price":15000,"qty":2,"sweet":"less","ice":"none","line_total":30000}]`
	var items OrderItems
	require.NoError(t, items.Scan(raw))
	assert.Nil(t, items[0].Temperature)
	assert.Nil(t, items[0].VolumeML)
	assert.Equal(t, "2 Trà đá (ít ngọt, không đá)", items.Summary())
	v, err := items.Value()
	require.NoError(t, err)
	assert.NotContains(t, v, "temperature")
	assert.NotContains(t, v, "volume_ml")
	assert.Nil(t, items[0].Toppings)
	assert.NotContains(t, v, "toppings")
}

// Topping dùng trong test. Thứ tự menu (Trân châu đen, Nha đam, Cơm thêm) cố ý khác thứ tự mã, để thấy
// dòng đơn ghi topping theo thứ tự menu còn khoá gộp sắp theo mã.
var (
	pearl = PricedTopping{ID: uuid.MustParse("cccccccc-0000-4000-8000-000000000001"), Name: "Trân châu đen", Price: 7000}
	aloe  = PricedTopping{ID: uuid.MustParse("aaaaaaaa-0000-4000-8000-000000000002"), Name: "Nha đam", Price: 5000}
	rice  = PricedTopping{ID: uuid.MustParse("bbbbbbbb-0000-4000-8000-000000000003"), Name: "Cơm thêm", Price: 0}

	milkTea = Priced{ProductID: uuid.New(), Name: "Trà sữa", Temperature: "cold", VolumeML: intPtr(500), Price: 25000,
		HasSweet: true, HasIce: true, Available: true, Toppings: []PricedTopping{pearl, aloe, rice}}
)

func top(t PricedTopping, qty int) ToppingReq { return ToppingReq{ID: t.ID, Qty: qty} }

// Ví dụ nghiệm thu: Trà sữa 25.000đ, mỗi ly 2 Trân châu đen (7.000đ) và 1 Nha đam (5.000đ), 2 ly = 88.000đ.
func TestMergeLinesToppingsAcceptanceExample(t *testing.T) {
	items, total, err := MergeLines([]LineReq{
		{ProductID: milkTea.ProductID, Qty: 2, Toppings: []ToppingReq{top(aloe, 1), top(pearl, 2)}},
	}, catalog(milkTea))
	require.NoError(t, err)
	require.Len(t, items, 1)
	assert.Equal(t, int64(25000), items[0].UnitPrice, "giá món không gồm topping, để ưu đãi chỉ tính trên giá món")
	assert.Equal(t, []OrderTopping{
		{ID: pearl.ID, Name: "Trân châu đen", Price: 7000, Qty: 2},
		{ID: aloe.ID, Name: "Nha đam", Price: 5000, Qty: 1},
	}, items[0].Toppings, "ghi theo thứ tự menu, không theo thứ tự gửi lên")
	assert.Equal(t, int64(88000), items[0].LineTotal)
	assert.Equal(t, int64(88000), total)
	assert.Equal(t, int64(19000), items[0].ToppingsPrice())
}

func TestMergeLinesToppingsFreeAndMaxQty(t *testing.T) {
	items, total, err := MergeLines([]LineReq{
		{ProductID: milkTea.ProductID, Qty: 3, Toppings: []ToppingReq{top(rice, MaxToppingQty)}},
	}, catalog(milkTea))
	require.NoError(t, err)
	assert.Equal(t, []OrderTopping{{ID: rice.ID, Name: "Cơm thêm", Price: 0, Qty: 10}}, items[0].Toppings)
	assert.Equal(t, int64(75000), total, "topping 0đ không đổi tiền")
}

// Topping không tính vào giới hạn số món của đơn.
func TestMergeLinesToppingsDoNotCountAsItems(t *testing.T) {
	_, total, err := MergeLines([]LineReq{
		{ProductID: milkTea.ProductID, Qty: MaxItemsPerOrder, Toppings: []ToppingReq{top(pearl, 10), top(aloe, 10)}},
	}, catalog(milkTea))
	require.NoError(t, err)
	assert.Equal(t, int64((25000+70000+50000)*50), total)
}

// Các ca gộp dòng dưới đây có ca cùng tên trong apps/web/src/features/customer-menu/cart.test.ts và
// offers.test.ts: hai bên phải gộp và tách dòng giống nhau, nếu không báo giá lệch với giỏ.
func TestMergeLinesToppingMergeKey(t *testing.T) {
	line := func(qty int, tops ...ToppingReq) LineReq {
		return LineReq{ProductID: milkTea.ProductID, Qty: qty, Toppings: tops}
	}
	cases := []struct {
		name  string
		lines []LineReq
		// Số lượng từng dòng sau khi gộp.
		want []int
	}{
		{"cùng bộ topping thì gộp", []LineReq{line(1, top(pearl, 2)), line(2, top(pearl, 2))}, []int{3}},
		{"khác số lượng topping thì tách", []LineReq{line(1, top(pearl, 2)), line(1, top(pearl, 1))}, []int{1, 1}},
		{"khác topping thì tách", []LineReq{line(1, top(pearl, 1)), line(1, top(aloe, 1))}, []int{1, 1}},
		{"có topping và không topping thì tách", []LineReq{line(1), line(1, top(pearl, 1)), line(2)}, []int{3, 1}},
		{"thứ tự gửi khác nhau vẫn gộp", []LineReq{
			line(1, top(pearl, 2), top(aloe, 1)), line(1, top(aloe, 1), top(pearl, 2)),
		}, []int{2}},
		{"mã trùng trong một dòng được cộng rồi mới so", []LineReq{
			line(1, top(pearl, 1), top(pearl, 1)), line(1, top(pearl, 2)),
		}, []int{2}},
		{"toppings rỗng như không gửi", []LineReq{line(1, []ToppingReq{}...), line(1)}, []int{2}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			items, _, err := MergeLines(tc.lines, catalog(milkTea))
			require.NoError(t, err)
			got := make([]int, len(items))
			for i, it := range items {
				got[i] = it.Qty
			}
			assert.Equal(t, tc.want, got)
		})
	}

	t.Run("khác ngọt đá thì tách dù cùng topping", func(t *testing.T) {
		items, _, err := MergeLines([]LineReq{
			{ProductID: milkTea.ProductID, Qty: 1, Sweet: ptr("less"), Toppings: []ToppingReq{top(pearl, 1)}},
			{ProductID: milkTea.ProductID, Qty: 1, Toppings: []ToppingReq{top(pearl, 1)}},
		}, catalog(milkTea))
		require.NoError(t, err)
		assert.Len(t, items, 2)
	})
}

// Khoá gộp sắp theo mã topping, không theo thứ tự menu: người bán đổi thứ tự topping thì khoá không đổi.
func TestToppingSignatureIgnoresMenuOrder(t *testing.T) {
	a := []OrderTopping{{ID: pearl.ID, Qty: 2}, {ID: aloe.ID, Qty: 1}}
	b := []OrderTopping{{ID: aloe.ID, Qty: 1}, {ID: pearl.ID, Qty: 2}}
	want := "aaaaaaaa-0000-4000-8000-000000000002:1,cccccccc-0000-4000-8000-000000000001:2"
	assert.Equal(t, want, toppingSignature(a))
	assert.Equal(t, want, toppingSignature(b))
	assert.Empty(t, toppingSignature(nil))
	assert.NotEqual(t, toppingSignature(a), toppingSignature([]OrderTopping{{ID: pearl.ID, Qty: 1}, {ID: aloe.ID, Qty: 2}}))

	reordered := milkTea
	reordered.Toppings = []PricedTopping{aloe, rice, pearl}
	lines := []LineReq{{ProductID: milkTea.ProductID, Qty: 1, Toppings: []ToppingReq{top(pearl, 2), top(aloe, 1)}}}
	before, _, err := MergeLines(lines, catalog(milkTea))
	require.NoError(t, err)
	after, _, err := MergeLines(lines, catalog(reordered))
	require.NoError(t, err)
	assert.Equal(t, toppingSignature(before[0].Toppings), toppingSignature(after[0].Toppings))
	assert.Equal(t, "Nha đam", after[0].Toppings[0].Name, "dòng đơn ghi theo thứ tự menu mới")
}

func TestMergeLinesToppingQtyOverLimit(t *testing.T) {
	// Từng phần tử hợp lệ (binder đã chặn ngoài 1–10), nhưng cùng một mã cộng lại vượt 10.
	_, _, err := MergeLines([]LineReq{
		{ProductID: tea.ProductID, Qty: 1},
		{ProductID: milkTea.ProductID, Qty: 1, Toppings: []ToppingReq{top(aloe, 1), top(pearl, 6), top(aloe, 2), top(pearl, 5)}},
	}, catalog(milkTea))
	e, ok := apperr.As(err)
	require.True(t, ok)
	assert.Equal(t, 422, e.Status)
	assert.Equal(t, map[string]string{"items[1].toppings[1].qty": "Mỗi topping tối đa 10 phần cho một món"}, e.Details["fields"],
		"lỗi ghi ở vị trí đầu tiên của mã đó")

	items, _, err := MergeLines([]LineReq{
		{ProductID: milkTea.ProductID, Qty: 1, Toppings: []ToppingReq{top(pearl, 6), top(pearl, 4)}},
	}, catalog(milkTea))
	require.NoError(t, err, "cộng lại đúng 10 thì được")
	assert.Equal(t, 10, items[0].Toppings[0].Qty)
}

// Topping tắt, đã lưu trữ hoặc không gắn với món đều không có trong Priced.Toppings của món.
func TestMergeLinesToppingUnavailable(t *testing.T) {
	// Bánh mì chỉ gắn Nha đam; Trà đá không gắn topping nào.
	banhMiAloe := banhMi
	banhMiAloe.Toppings = []PricedTopping{aloe}
	gone := uuid.New()
	_, _, err := MergeLines([]LineReq{
		{ProductID: milkTea.ProductID, Temperature: ptr("cold"), Qty: 1, Toppings: []ToppingReq{top(pearl, 1), {ID: gone, Qty: 1}}},
		{ProductID: banhMiAloe.ProductID, Qty: 1, Toppings: []ToppingReq{top(aloe, 1), top(pearl, 2)}},
		{ProductID: tea.ProductID, Temperature: ptr("cold"), Qty: 1, Toppings: []ToppingReq{top(pearl, 1), top(pearl, 1)}},
		{ProductID: tea.ProductID, Temperature: ptr("cold"), Qty: 2, Sweet: ptr("less"), Toppings: []ToppingReq{top(pearl, 3)}},
	}, catalog(milkTea, banhMiAloe))
	e, ok := apperr.As(err)
	require.True(t, ok)
	assert.Equal(t, 409, e.Status)
	assert.Equal(t, "TOPPING_UNAVAILABLE", e.Code)
	assert.Equal(t, "Có topping vừa hết, vui lòng xem lại giỏ", e.Message)
	assert.Equal(t, []string{gone.String(), pearl.ID.String()}, e.Details["topping_ids"], "không trùng, theo thứ tự gặp")
	assert.Equal(t, []unavailableTopping{
		{ProductID: milkTea.ProductID.String(), Temperature: ptr("cold"), ToppingID: gone.String()},
		// Trân châu đen hợp lệ ở Trà sữa nên chỉ có cặp của Bánh mì và Trà đá; hai dòng Trà đá chung một cặp.
		{ProductID: banhMiAloe.ProductID.String(), ToppingID: pearl.ID.String()},
		{ProductID: tea.ProductID.String(), Temperature: ptr("cold"), ToppingID: pearl.ID.String()},
	}, e.Details["items"])

	body, err := json.Marshal(e.Details["items"])
	require.NoError(t, err)
	assert.Contains(t, string(body), `{"product_id":"`+banhMiAloe.ProductID.String()+`","temperature":null,"topping_id":"`+pearl.ID.String()+`"}`)
}

// Món hết và topping hết cùng lúc: báo món trước, khách bỏ món xong mới tới topping.
func TestMergeLinesProductUnavailableBeforeTopping(t *testing.T) {
	_, _, err := MergeLines([]LineReq{
		{ProductID: soldOu.ProductID, Qty: 1},
		{ProductID: tea.ProductID, Qty: 1, Toppings: []ToppingReq{top(pearl, 1)}},
	}, catalog(milkTea))
	e, ok := apperr.As(err)
	require.True(t, ok)
	assert.Equal(t, "PRODUCT_UNAVAILABLE", e.Code)
}

func TestOrderItemLabelWithToppings(t *testing.T) {
	item := OrderItem{Name: "Trà sữa", Qty: 1, Temperature: ptr("cold"), VolumeML: intPtr(500), Sweet: ptr("medium"), Ice: ptr("normal")}
	assert.Equal(t, "1 Trà sữa (lạnh, 500ml)", item.Label())

	item.Toppings = []OrderTopping{{Name: "Trân châu đen", Price: 7000, Qty: 2}, {Name: "Nha đam", Price: 5000, Qty: 1}}
	assert.Equal(t, "1 Trà sữa (lạnh, 500ml) [Trân châu đen ×2 + Nha đam]", item.Label())

	item.Qty = 2
	assert.Equal(t, "2 Trà sữa (lạnh, 500ml) [mỗi món: Trân châu đen ×2 + Nha đam]", item.Label())

	food := OrderItem{Name: "Cơm gà", Qty: 1, Toppings: []OrderTopping{{Name: "Cơm", Qty: 1}}}
	assert.Equal(t, "1 Cơm gà [Cơm]", food.Label(), "đồ ăn không có ngoặc tròn")
}

// Dấu phẩy chỉ ngăn giữa các dòng; topping trong một dòng nối bằng " + ".
func TestOrderItemsSummaryAndLinesWithToppings(t *testing.T) {
	items, total, err := MergeLines([]LineReq{
		{ProductID: milkTea.ProductID, Qty: 2, Toppings: []ToppingReq{top(pearl, 2), top(aloe, 1)}},
		{ProductID: tea.ProductID, Qty: 1, Sweet: ptr("less")},
	}, catalog(milkTea))
	require.NoError(t, err)
	assert.Equal(t, int64(88000+15000), total)
	assert.Equal(t, "2 Trà sữa (lạnh, 500ml) [mỗi món: Trân châu đen ×2 + Nha đam], 1 Trà đá (lạnh, ít ngọt)", items.Summary())
	assert.Equal(t, []string{
		"2 Trà sữa (lạnh, 500ml) [mỗi món: Trân châu đen ×2 + Nha đam]: 88.000đ",
		"1 Trà đá (lạnh, ít ngọt): 15.000đ",
	}, items.Lines())
}

// Dòng không có topping giữ đúng dạng JSON cũ; dòng có topping ghi đủ mã, tên, giá, số lượng.
func TestOrderItemsToppingsJSONShape(t *testing.T) {
	items, _, err := MergeLines([]LineReq{
		{ProductID: tea.ProductID, Qty: 1},
		{ProductID: milkTea.ProductID, Qty: 1, Toppings: []ToppingReq{top(aloe, 3)}},
	}, catalog(milkTea))
	require.NoError(t, err)
	v, err := items.Value()
	require.NoError(t, err)
	var rows []map[string]any
	require.NoError(t, json.Unmarshal([]byte(v.(string)), &rows))
	assert.NotContains(t, rows[0], "toppings")
	assert.Equal(t, []any{map[string]any{"id": aloe.ID.String(), "name": "Nha đam", "price": float64(5000), "qty": float64(3)}},
		rows[1]["toppings"])

	var back OrderItems
	require.NoError(t, back.Scan(v))
	assert.Equal(t, items, back)
}
