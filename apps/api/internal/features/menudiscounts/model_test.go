package menudiscounts

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
)

func TestSoldPrice(t *testing.T) {
	cases := []struct {
		list    int64
		percent int
		want    int64
	}{
		{25000, 5, 24000},  // 23.750 làm tròn lên 24.000
		{5000, 5, 5000},    // 4.750 làm tròn lên 5.000: bằng giá gốc, không giảm
		{29000, 10, 26500}, // 26.100 làm tròn lên 26.500
		{1000, 99, 500},    // 10 làm tròn lên 500
		{25300, 10, 23000}, // giá gốc không chia hết cho 500: 22.770 làm tròn lên 23.000
		{30000, 1, 30000},  // 29.700 làm tròn lên 30.000
		{30000, 99, 500},   // 300 làm tròn lên 500
		{20000, 50, 10000}, // vừa đúng bội số 500 thì giữ nguyên
		{400, 10, 400},     // làm tròn lên 500 vượt giá gốc thì giữ giá gốc
		{0, 10, 0},
		{25000, 0, 25000},
	}
	for _, c := range cases {
		assert.Equal(t, c.want, SoldPrice(c.list, c.percent), "%d −%d%%", c.list, c.percent)
	}
}

func TestActivePrice(t *testing.T) {
	var none *Active
	sold, list := none.Price(25000)
	assert.Equal(t, [2]int64{25000, 0}, [2]int64{sold, list}, "không có đợt thì giá gốc trả 0")

	a := &Active{Percent: 5}
	sold, list = a.Price(25000)
	assert.Equal(t, [2]int64{24000, 25000}, [2]int64{sold, list})
	sold, list = a.Price(5000)
	assert.Equal(t, [2]int64{5000, 0}, [2]int64{sold, list}, "giảm không đổi giá thì không gạch giá")
}

func TestStatus(t *testing.T) {
	start := time.Date(2026, 12, 20, 8, 0, 0, 0, time.UTC)
	m := MenuDiscount{Active: true, StartsAt: start, EndsAt: start.Add(48 * time.Hour)}
	assert.Equal(t, StatusScheduled, status(m, start.Add(-time.Second)))
	assert.Equal(t, StatusRunning, status(m, start))
	assert.Equal(t, StatusRunning, status(m, m.EndsAt.Add(-time.Second)))
	assert.Equal(t, StatusExpired, status(m, m.EndsAt))
	m.Active = false
	assert.Equal(t, StatusOff, status(m, start.Add(time.Hour)))
	assert.Equal(t, StatusOff, status(m, m.EndsAt.Add(time.Hour)), "tắt đứng trước hết hạn")
}
