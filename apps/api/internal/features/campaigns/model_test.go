package campaigns

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"sidecup/api/internal/features/partners"
)

func TestScheduleEmptyIsNull(t *testing.T) {
	v, err := Schedule(nil).Value()
	require.NoError(t, err)
	assert.Nil(t, v)
	assert.True(t, Schedule(nil).Promo() == nil)

	var s Schedule
	require.NoError(t, s.Scan(nil))
	assert.Empty(t, s)

	full := Schedule{{Days: []int{1}, From: "11:00", To: "13:00"}}
	assert.NotNil(t, full.Promo())
	v, err = full.Value()
	require.NoError(t, err)
	want, _ := partners.OpenHours(full).Value()
	assert.Equal(t, want, v)
}

func TestJSONArrayEmptyIsBrackets(t *testing.T) {
	v, err := JSONArray(nil).Value()
	require.NoError(t, err)
	assert.Equal(t, "[]", v)
	v, err = JSONArray("null").Value()
	require.NoError(t, err)
	assert.Equal(t, "[]", v)
	b, err := JSONObject(nil).MarshalJSON()
	require.NoError(t, err)
	assert.Equal(t, "{}", string(b))
}
