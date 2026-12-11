package promo

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestOrderDiscount(t *testing.T) {
	pct := mustRule(t, "order_discount", `{"type":"percent","value":10,"max_amount":30000}`)
	conds, err := DecodeConditions(json.RawMessage(`[{"kind":"min_subtotal","amount":200000}]`))
	require.NoError(t, err)

	got := evalRule(pct, prices([2]int64{190000, 1}), conds...)
	assert.False(t, got.Eligible, "a")
	assert.Equal(t, "Mua thêm 10.000đ để dùng ưu đãi", got.Hint)
	assert.Equal(t, int64(30000), evalRule(pct, prices([2]int64{400000, 1}), conds...).OrderDiscount, "b")
	assert.Equal(t, int64(20000), evalRule(pct, prices([2]int64{200000, 1}), conds...).OrderDiscount, "c")

	amount := mustRule(t, "order_discount", `{"type":"amount","value":50000}`)
	assert.Equal(t, int64(30000), evalRule(amount, prices([2]int64{40000, 1})).OrderDiscount, "d")

	_, err = DecodeRule("order_discount", 1, json.RawMessage(`{"type":"amount","value":50000,"max_amount":1}`))
	var pe *Error
	require.ErrorAs(t, err, &pe)
	assert.Equal(t, "config.max_amount", pe.Field)
}
