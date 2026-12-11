package promo

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestItemDiscount(t *testing.T) {
	pct := itemDiscountV1{Group: groupW, Adjustment: Adjustment{Type: "percent", Value: 20}}
	pctMax := pct
	pctMax.MaxQty = 1
	free := itemDiscountV1{Group: groupW, Adjustment: Adjustment{Type: "free"}}
	fixed := itemDiscountV1{Group: groupW, Adjustment: Adjustment{Type: "fixed_price", Value: 20000}}
	mixed := cart(lineSpec{35000, 1, catWater}, lineSpec{25000, 1, catWater}, lineSpec{30000, 1, catFood})

	assert.Equal(t, []LineDiscount{{0, 7000}, {1, 5000}}, evalRule(pct, mixed).Lines, "a")
	assert.Equal(t, []LineDiscount{{0, 7000}}, evalRule(pctMax, mixed).Lines, "b")
	assert.Equal(t, []LineDiscount{{0, 2000}}, evalRule(free, cart(lineSpec{12000, 1, catWater})).Lines, "c")
	assert.False(t, evalRule(free, cart(lineSpec{10000, 1, catWater})).Eligible, "d")
	assert.False(t, evalRule(fixed, cart(lineSpec{15000, 1, catWater})).Eligible, "e")
	got := evalRule(pct, cart(lineSpec{30000, 1, catFood}))
	assert.False(t, got.Eligible, "f")
	assert.Contains(t, got.Hint, "giảm 20%")

	r := mustRule(t, "item_discount", `{"group":{"all":true},"adjustment":{"type":"percent","value":10},"max_qty":2}`)
	assert.Equal(t, 2, r.(itemDiscountV1).MaxQty)
}
