package promo

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestConditionMinSubtotalAndItems(t *testing.T) {
	conds, err := DecodeConditions(json.RawMessage(`[{"kind":"min_subtotal","amount":200000},{"kind":"min_items","count":3}]`))
	require.NoError(t, err)
	require.Len(t, conds, 2)

	ok, hint := conds[0].Check(prices([2]int64{190000, 1}))
	assert.False(t, ok)
	assert.Equal(t, "Mua thêm 10.000đ để dùng ưu đãi", hint)
	ok, _ = conds[0].Check(prices([2]int64{200000, 1}))
	assert.True(t, ok)

	ok, hint = conds[1].Check(prices([2]int64{10000, 2}))
	assert.False(t, ok)
	assert.Equal(t, "Thêm 1 món nữa để dùng ưu đãi", hint)

	_, err = DecodeConditions(json.RawMessage(`[{"kind":"min_subtotal","amount":0}]`))
	var pe *Error
	require.ErrorAs(t, err, &pe)
	assert.Equal(t, "conditions[0].amount", pe.Field)
	_, err = DecodeConditions(json.RawMessage(`[{"kind":"min_items","count":3,"x":1}]`))
	assert.Error(t, err)
}

func TestFormatVND(t *testing.T) {
	assert.Equal(t, "1.234.567đ", formatVND(1234567))
	assert.Equal(t, "10.000đ", formatVND(10000))
	assert.Equal(t, "0đ", formatVND(0))
	assert.Equal(t, "999đ", formatVND(999))
}
