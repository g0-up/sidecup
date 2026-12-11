package promo

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestBuyGet(t *testing.T) {
	teaFree := buyGetV1{Buy: Slot{groupT, 2}, Get: Slot{groupT, 1}, Adjustment: Adjustment{Type: "free"}, Repeat: true}
	noRepeat := teaFree
	noRepeat.Repeat = false
	anyWater := buyGetV1{Buy: Slot{groupAll, 1}, Get: Slot{groupW, 1}, Adjustment: Adjustment{Type: "fixed_price", Value: 20000}}

	t.Run("1", func(t *testing.T) {
		got := evalRule(teaFree, cart(lineSpec{30000, 3, catTea}))
		assert.Equal(t, int64(30000), got.Discount())
		assert.Equal(t, []LineDiscount{{0, 30000}}, got.Lines)
	})
	t.Run("1b", func(t *testing.T) {
		c := cart(lineSpec{30000, 3, catTea}, lineSpec{10000, 1, catTea})
		got := evalRule(teaFree, c)
		assert.Equal(t, int64(30000), got.Discount())
		assert.Equal(t, []LineDiscount{{0, 30000}}, got.Lines)
		assert.Equal(t, int64(70000), c.Subtotal()-got.Discount())
	})
	t.Run("2", func(t *testing.T) {
		got := evalRule(teaFree, cart(lineSpec{30000, 2, catTea}, lineSpec{30000, 1, catTea}))
		assert.Equal(t, []LineDiscount{{1, 30000}}, got.Lines)
	})
	t.Run("2b", func(t *testing.T) {
		assert.Equal(t, int64(60000), evalRule(teaFree, cart(lineSpec{30000, 6, catTea})).Discount())
	})
	t.Run("2c", func(t *testing.T) {
		assert.Equal(t, int64(30000), evalRule(noRepeat, cart(lineSpec{30000, 6, catTea})).Discount())
	})
	t.Run("2d", func(t *testing.T) {
		// Ba ly giá khác nhau: ly rẻ nhất được tặng.
		got := evalRule(teaFree, cart(lineSpec{30000, 1, catTea}, lineSpec{25000, 1, catTea}, lineSpec{20000, 1, catTea}))
		assert.Equal(t, []LineDiscount{{2, 20000}}, got.Lines)
	})
	t.Run("3", func(t *testing.T) {
		got := evalRule(anyWater, cart(lineSpec{30000, 1, catFood}, lineSpec{40000, 1, catWater}))
		assert.Equal(t, []LineDiscount{{1, 20000}}, got.Lines)
	})
	t.Run("3b", func(t *testing.T) {
		got := evalRule(anyWater, cart(lineSpec{40000, 1, catWater}))
		assert.False(t, got.Eligible)
		assert.Contains(t, got.Hint, "đồng giá 20.000đ")
	})
}

func TestBuyGetDecode(t *testing.T) {
	r := mustRule(t, "buy_get", `{"buy":{"group":{"all":true},"qty":2},"get":{"group":{"all":true},"qty":1},
		"adjustment":{"type":"free"},"repeat":true}`)
	assert.Equal(t, 2, r.(buyGetV1).Buy.Qty)

	_, err := DecodeRule("buy_get", 1, json.RawMessage(`{"buy":{"group":{"all":true},"qty":2},"adjustment":{"type":"free"}}`))
	var pe *Error
	require.ErrorAs(t, err, &pe)
	assert.Equal(t, "config.get.qty", pe.Field)

	_, err = DecodeRule("buy_get", 1, json.RawMessage(`{"buy":{"group":{"all":true},"qty":2},"get":{"group":{"all":true},"qty":1},
		"adjustment":{"type":"free"},"selection":"cheapest"}`))
	require.ErrorAs(t, err, &pe)
	assert.Equal(t, "config", pe.Field)
}
