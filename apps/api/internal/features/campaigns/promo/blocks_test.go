package promo

import (
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
)

func TestAdjustmentDiscount(t *testing.T) {
	cases := []struct {
		typ         string
		value, unit int64
		want        int64
	}{
		{"free", 0, 30000, 30000},
		{"percent", 20, 35000, 7000},
		{"percent", 15, 33333, 4999},
		{"amount", 50000, 30000, 30000},
		{"fixed_price", 20000, 40000, 20000},
		{"fixed_price", 20000, 15000, 0},
	}
	for _, tc := range cases {
		a := Adjustment{Type: tc.typ, Value: tc.value}
		assert.Equal(t, tc.want, a.Discount(tc.unit), "%s %d trên %d", tc.typ, tc.value, tc.unit)
	}
}

func TestItemGroupMatch(t *testing.T) {
	p, c := uuid.New(), uuid.New()
	line := Line{ProductID: p, CategoryIDs: []uuid.UUID{uuid.New(), c}}
	assert.True(t, ItemGroup{All: true}.Match(line))
	assert.True(t, ItemGroup{ProductIDs: []uuid.UUID{p}}.Match(line))
	assert.True(t, ItemGroup{CategoryIDs: []uuid.UUID{c}}.Match(line))
	assert.False(t, ItemGroup{ProductIDs: []uuid.UUID{uuid.New()}, CategoryIDs: []uuid.UUID{uuid.New()}}.Match(line))

	assert.Error(t, ItemGroup{All: true, ProductIDs: []uuid.UUID{p}}.Validate("config.group"))
	assert.Error(t, ItemGroup{}.Validate("config.group"))
	assert.NoError(t, ItemGroup{CategoryIDs: []uuid.UUID{c}}.Validate("config.group"))

	names := Names{Products: map[uuid.UUID]string{p: "Trà đào"}, Categories: map[uuid.UUID]string{c: "Nước"}}
	assert.Equal(t, "món bất kỳ", ItemGroup{All: true}.Label(names))
	assert.Equal(t, "Trà đào, Nước", ItemGroup{ProductIDs: []uuid.UUID{p}, CategoryIDs: []uuid.UUID{c}}.Label(names))
	assert.Equal(t, "món được chọn", ItemGroup{ProductIDs: []uuid.UUID{uuid.New()}}.Label(names))
}

func TestAdjustmentPhrase(t *testing.T) {
	assert.Equal(t, "miễn phí", Adjustment{Type: "free"}.Phrase())
	assert.Equal(t, "giảm 20%", Adjustment{Type: "percent", Value: 20}.Phrase())
	assert.Equal(t, "giảm 5.000đ", Adjustment{Type: "amount", Value: 5000}.Phrase())
	assert.Equal(t, "đồng giá 20.000đ", Adjustment{Type: "fixed_price", Value: 20000}.Phrase())
}
