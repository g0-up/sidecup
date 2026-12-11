package promo

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestLimitDailyAndTotal(t *testing.T) {
	loc, err := time.LoadLocation("Asia/Saigon")
	require.NoError(t, err)
	ls, err := DecodeLimits(json.RawMessage(`[{"kind":"total","max":100},{"kind":"daily","max":1}]`))
	require.NoError(t, err)
	require.NoError(t, ValidateLimits(ls))

	now := time.Date(2026, 12, 11, 0, 30, 0, 0, loc)
	assert.Nil(t, ls[0].Since(now, loc))
	assert.Equal(t, int64(100), ls[0].Max())
	assert.Equal(t, "Ưu đãi đã hết lượt", ls[0].Hint())

	since := ls[1].Since(now.UTC(), loc)
	require.NotNil(t, since)
	local := since.In(loc)
	assert.Equal(t, time.Date(2026, 12, 11, 0, 0, 0, 0, loc), local)
	assert.Equal(t, time.Date(2026, 12, 10, 17, 0, 0, 0, time.UTC), since.UTC())
	assert.Equal(t, "Ưu đãi đã hết lượt hôm nay", ls[1].Hint())
}

func TestLimitValidation(t *testing.T) {
	_, err := DecodeLimits(json.RawMessage(`[{"kind":"daily","max":0}]`))
	var pe *Error
	require.ErrorAs(t, err, &pe)
	assert.Equal(t, "limits[0].max", pe.Field)
	_, err = DecodeLimits(json.RawMessage(`[{"kind":"total","max":100001}]`))
	assert.Error(t, err)

	ls, err := DecodeLimits(json.RawMessage(`[{"kind":"daily","max":1},{"kind":"daily","max":2}]`))
	require.NoError(t, err)
	require.ErrorAs(t, ValidateLimits(ls), &pe)
	assert.Equal(t, "limits[1].kind", pe.Field)
}
