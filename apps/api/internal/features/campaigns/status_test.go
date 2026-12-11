package campaigns

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"sidecup/api/internal/features/campaigns/promo"
)

func TestStatus(t *testing.T) {
	now := time.Date(2026, 12, 11, 10, 0, 0, 0, time.UTC)
	past, future := now.Add(-time.Hour), now.Add(time.Hour)
	limits, err := promo.DecodeLimits(json.RawMessage(`[{"kind":"daily","max":2},{"kind":"total","max":10}]`))
	require.NoError(t, err)
	on := Campaign{Active: true}

	cases := []struct {
		name  string
		c     Campaign
		usage UsageCount
		want  string
	}{
		{"tắt", Campaign{Active: false, EndsAt: &past}, UsageCount{}, StatusOff},
		{"hết hạn", Campaign{Active: true, EndsAt: &now}, UsageCount{}, StatusExpired},
		{"chưa tới", Campaign{Active: true, StartsAt: &future}, UsageCount{}, StatusScheduled},
		{"hết lượt hôm nay", on, UsageCount{Total: 2, Today: 2}, StatusExhausted},
		{"hết lượt tổng", on, UsageCount{Total: 10, Today: 0}, StatusExhausted},
		{"đang chạy", on, UsageCount{Total: 9, Today: 1}, StatusRunning},
	}
	for _, tc := range cases {
		assert.Equal(t, tc.want, status(tc.c, tc.usage, limits, now, time.UTC), tc.name)
	}
}
