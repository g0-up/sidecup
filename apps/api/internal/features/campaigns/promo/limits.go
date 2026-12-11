package promo

import (
	"encoding/json"
	"fmt"
	"time"
)

const maxLimit = 100000

// totalLimit: tổng số đơn dùng ưu đãi từ trước tới nay.
type totalLimit struct {
	KindName string `json:"kind"`
	Limit    int64  `json:"max"`
}

func (totalLimit) Kind() string                               { return "total" }
func (l totalLimit) Validate() error                          { return validateMax(l.Limit) }
func (l totalLimit) Max() int64                               { return l.Limit }
func (totalLimit) Since(time.Time, *time.Location) *time.Time { return nil }
func (totalLimit) Hint() string                               { return "Ưu đãi đã hết lượt" }

// dailyLimit: số đơn dùng ưu đãi trong ngày, tính từ 00:00 theo giờ quán.
type dailyLimit struct {
	KindName string `json:"kind"`
	Limit    int64  `json:"max"`
}

func (dailyLimit) Kind() string      { return "daily" }
func (l dailyLimit) Validate() error { return validateMax(l.Limit) }
func (l dailyLimit) Max() int64      { return l.Limit }
func (dailyLimit) Since(now time.Time, loc *time.Location) *time.Time {
	t := now.In(loc)
	start := time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, loc)
	return &start
}
func (dailyLimit) Hint() string { return "Ưu đãi đã hết lượt hôm nay" }

func validateMax(v int64) error {
	if v < 1 || v > maxLimit {
		return fieldErr("max", "Số lượt từ 1 đến 100.000")
	}
	return nil
}

// ValidateLimits báo lỗi khi một loại giới hạn xuất hiện hơn một lần.
func ValidateLimits(ls []Limit) error {
	seen := map[string]bool{}
	for i, l := range ls {
		k := l.Kind()
		if seen[k] {
			return &Error{Field: fmt.Sprintf("limits[%d].kind", i), Message: "Mỗi loại giới hạn chỉ dùng một lần"}
		}
		seen[k] = true
	}
	return nil
}

func init() {
	RegisterLimit("total", func(raw json.RawMessage) (Limit, error) { return decodeValidated[totalLimit](raw) })
	RegisterLimit("daily", func(raw json.RawMessage) (Limit, error) { return decodeValidated[dailyLimit](raw) })
}
