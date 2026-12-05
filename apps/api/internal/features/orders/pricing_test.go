package orders

import (
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"sidecup/api/internal/platform/apperr"
)

func ptr(s string) *string { return &s }

var (
	tea    = Priced{ID: uuid.New(), Name: "Trà đá", Price: 15000, HasSweet: true, HasIce: true, Available: true}
	water  = Priced{ID: uuid.New(), Name: "Nước suối", Price: 10000, Available: true}
	soldOu = Priced{ID: uuid.New(), Name: "Sinh tố bơ", Price: 35000, HasSweet: true, HasIce: true}
)

func catalog() map[uuid.UUID]Priced {
	return map[uuid.UUID]Priced{tea.ID: tea, water.ID: water, soldOu.ID: soldOu}
}

func TestMergeLinesMergesSameOptionsAndDefaults(t *testing.T) {
	items, total, err := MergeLines([]LineReq{
		{ProductID: tea.ID, Qty: 1},
		{ProductID: tea.ID, Qty: 2, Sweet: ptr("medium"), Ice: ptr("normal")}, // trùng mặc định → gộp
		{ProductID: tea.ID, Qty: 1, Sweet: ptr("less")},
		{ProductID: water.ID, Qty: 2},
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
	assert.Equal(t, "3 Trà đá, 1 Trà đá (ít ngọt), 2 Nước suối", items.Summary())
}

func TestMergeLinesQtyLimitAppliesAfterMerge(t *testing.T) {
	_, _, err := MergeLines([]LineReq{{ProductID: tea.ID, Qty: 15}, {ProductID: tea.ID, Qty: 6}}, catalog())
	e, ok := apperr.As(err)
	require.True(t, ok)
	assert.Equal(t, "VALIDATION", e.Code)
	assert.Contains(t, e.Details["fields"], "items[1].qty")

	_, _, err = MergeLines([]LineReq{{ProductID: tea.ID, Qty: 20}}, catalog())
	assert.NoError(t, err)
}

func TestMergeLinesRejectsOptionsOnUnsupportedProduct(t *testing.T) {
	_, _, err := MergeLines([]LineReq{{ProductID: water.ID, Qty: 1, Ice: ptr("none")}}, catalog())
	e, ok := apperr.As(err)
	require.True(t, ok)
	assert.Equal(t, map[string]string{"items[0].ice": "Món này không có tuỳ chọn đá"}, e.Details["fields"])
}

func TestMergeLinesCollectsAllUnavailable(t *testing.T) {
	hidden := uuid.New()
	_, _, err := MergeLines([]LineReq{
		{ProductID: soldOu.ID, Qty: 1}, {ProductID: tea.ID, Qty: 1}, {ProductID: hidden, Qty: 1}, {ProductID: soldOu.ID, Qty: 2},
	}, catalog())
	e, ok := apperr.As(err)
	require.True(t, ok)
	assert.Equal(t, 409, e.Status)
	assert.Equal(t, "PRODUCT_UNAVAILABLE", e.Code)
	assert.Equal(t, []string{soldOu.ID.String(), hidden.String()}, e.Details["product_ids"])
}

func intPtr(v int) *int { return &v }

// Hai món cùng tên khác loại và dung tích: hai dòng riêng, mỗi dòng ghi cứng loại và dung tích lúc đặt.
func TestMergeLinesSnapshotsTemperatureAndVolume(t *testing.T) {
	hot := Priced{ID: uuid.New(), Name: "Cacao bạc hà", Price: 25000, HasSweet: true, Available: true,
		Temperature: "hot", VolumeML: intPtr(360)}
	cold := Priced{ID: uuid.New(), Name: "Cacao bạc hà", Price: 25000, HasSweet: true, HasIce: true, Available: true,
		Temperature: "cold", VolumeML: intPtr(500)}
	items, _, err := MergeLines([]LineReq{
		{ProductID: hot.ID, Qty: 2, Sweet: ptr("less")},
		{ProductID: cold.ID, Qty: 1, Ice: ptr("none")},
	}, map[uuid.UUID]Priced{hot.ID: hot, cold.ID: cold})
	require.NoError(t, err)
	require.Len(t, items, 2)
	assert.Equal(t, "hot", *items[0].Temperature)
	assert.Equal(t, 360, *items[0].VolumeML)
	assert.Equal(t, "cold", *items[1].Temperature)
	assert.Equal(t, "2 Cacao bạc hà (nóng, 360ml, ít ngọt), 1 Cacao bạc hà (lạnh, 500ml, không đá)", items.Summary())

	// Món đổi dung tích sau khi đặt không đổi dòng đã ghi.
	*hot.VolumeML = 500
	assert.Equal(t, 360, *items[0].VolumeML)
}

func TestMergeLinesRejectsIceOnHotProduct(t *testing.T) {
	hot := Priced{ID: uuid.New(), Name: "Cacao", Price: 25000, HasSweet: true, Available: true, Temperature: "hot"}
	_, _, err := MergeLines([]LineReq{{ProductID: hot.ID, Qty: 1, Ice: ptr("less")}}, map[uuid.UUID]Priced{hot.ID: hot})
	e, ok := apperr.As(err)
	require.True(t, ok)
	assert.Equal(t, map[string]string{"items[0].ice": "Món này không có tuỳ chọn đá"}, e.Details["fields"])
}

// Đơn đặt trước khi có loại món: JSON không có khoá mới, tóm tắt như trước, ghi lại cũng không thêm khoá.
func TestOldOrderItemsKeepSummaryAndShape(t *testing.T) {
	raw := `[{"product_id":"` + tea.ID.String() + `","name":"Trà đá","unit_price":15000,"qty":2,"sweet":"less","ice":"none","line_total":30000}]`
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
