package promo

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestBundlePrice(t *testing.T) {
	riceWater := bundlePriceV1{Slots: []Slot{{groupF, 1}, {groupW, 1}}, Price: 45000, Repeat: true}
	riceWaterOnce := riceWater
	riceWaterOnce.Repeat = false

	got := evalRule(riceWater, cart(lineSpec{35000, 1, catFood}, lineSpec{20000, 1, catFood},
		lineSpec{25000, 1, catWater}, lineSpec{15000, 1, catWater}))
	assert.Equal(t, []LineDiscount{{0, 8750}, {2, 6250}}, got.Lines, "4")
	assert.Equal(t, int64(15000), got.Discount())

	// Ca 4b là combo một ô, dựng thẳng struct vì decode đòi từ 2 ô; ca này kiểm cách chia làm tròn.
	threeTea := bundlePriceV1{Slots: []Slot{{groupT, 3}}, Price: 25000}
	assert.Equal(t, []LineDiscount{{0, 5000}}, evalRule(threeTea, cart(lineSpec{10000, 3, catTea})).Lines, "4b")

	got = evalRule(riceWaterOnce, cart(lineSpec{35000, 1, catFood}, lineSpec{25000, 1, catWater}))
	assert.Equal(t, []LineDiscount{{0, 8750}, {1, 6250}}, got.Lines, "4c")

	got = evalRule(riceWaterOnce, cart(lineSpec{20000, 1, catFood}, lineSpec{15000, 1, catWater}))
	assert.False(t, got.Eligible, "4d")
	assert.Contains(t, got.Hint, "combo 45.000đ")
}

func TestBundlePriceSplitRemainder(t *testing.T) {
	us := []Unit{{0, 10000}, {0, 10000}, {0, 10000}}
	assert.Equal(t, []int64{1666, 1666, 1668}, splitBundle(us, 25000))
	assert.Nil(t, splitBundle(us, 30000))
}

func TestBundlePriceDecode(t *testing.T) {
	r := mustRule(t, "bundle_price", `{"slots":[{"group":{"all":true},"qty":1},{"group":{"all":true},"qty":2}],"price":45000}`)
	assert.Len(t, r.(bundlePriceV1).Slots, 2)
	_, err := DecodeRule("bundle_price", 1, json.RawMessage(`{"slots":[{"group":{"all":true},"qty":1}],"price":45000}`))
	var pe *Error
	require.ErrorAs(t, err, &pe)
	assert.Equal(t, "config.slots", pe.Field)
}
