package orders

import (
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

func TestMergeLinesQtyLimitAppliesAfterMerge(t *testing.T) {
	_, _, err := MergeLines([]LineReq{{ProductID: tea.ProductID, Qty: 15}, {ProductID: tea.ProductID, Qty: 6}}, catalog())
	e, ok := apperr.As(err)
	require.True(t, ok)
	assert.Equal(t, "VALIDATION", e.Code)
	assert.Contains(t, e.Details["fields"], "items[1].qty")

	_, _, err = MergeLines([]LineReq{{ProductID: tea.ProductID, Qty: 20}}, catalog())
	assert.NoError(t, err)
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
}
