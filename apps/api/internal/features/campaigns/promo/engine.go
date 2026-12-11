package promo

import (
	"sort"
	"time"

	"github.com/google/uuid"
)

// Schedule: khung giờ trong tuần. Chỉ gán khi chiến dịch có khung giờ; nil = cả ngày.
// Không gán con trỏ nil có kiểu (vd. (*OpenHours)(nil)) vì interface khi đó khác nil.
type Schedule interface {
	Contains(t time.Time, loc *time.Location) bool
}

// Campaign là chiến dịch đã decode, sẵn sàng đánh giá trên giỏ.
type Campaign struct {
	ID         uuid.UUID
	Name       string
	Active     bool
	StartsAt   *time.Time // nil = không giới hạn
	EndsAt     *time.Time // loại trừ: now < EndsAt
	Schedule   Schedule
	Rule       Rule
	Conditions []Condition
}

// Engine đánh giá chiến dịch; MinPayable là số tiền tối thiểu khách phải trả sau giảm.
type Engine struct{ MinPayable int64 }

const (
	HintInactive   = "Ưu đãi chưa áp dụng lúc này"
	HintNoDiscount = "Giỏ hàng chưa được giảm với ưu đãi này"
)

// Evaluate theo thứ tự cố định: bật/tắt và thời gian, điều kiện, quy tắc, rồi finalize.
func (e Engine) Evaluate(c Campaign, cart Cart, names Names, now time.Time, loc *time.Location) Outcome {
	if !c.Active ||
		(c.StartsAt != nil && now.Before(*c.StartsAt)) ||
		(c.EndsAt != nil && !now.Before(*c.EndsAt)) ||
		(c.Schedule != nil && !c.Schedule.Contains(now, loc)) {
		return Outcome{Hint: HintInactive}
	}
	for _, cond := range c.Conditions {
		if ok, hint := cond.Check(cart); !ok {
			return Outcome{Hint: hint}
		}
	}
	out := c.Rule.Apply(cart, names)
	if !out.Eligible {
		return Outcome{Hint: out.Hint}
	}
	return e.finalize(cart, out)
}

// finalize giữ bất biến tiền: mỗi dòng giảm trong [0, thành tiền], tổng giảm không quá subtotal,
// và khách trả tối thiểu MinPayable (cắt phần giảm cấp đơn trước, rồi các dòng từ cuối lên).
func (e Engine) finalize(cart Cart, out Outcome) Outcome {
	lineTotal := make(map[int]int64, len(cart.Lines))
	for _, l := range cart.Lines {
		lineTotal[l.Index] = l.UnitPrice * int64(l.Qty)
	}
	merged := map[int]int64{}
	for _, ld := range out.Lines {
		merged[ld.Index] += ld.Amount
	}
	var lines []LineDiscount
	var lineSum int64
	for idx, amt := range merged {
		amt = max(0, min(amt, lineTotal[idx]))
		if amt > 0 {
			lines = append(lines, LineDiscount{Index: idx, Amount: amt})
			lineSum += amt
		}
	}
	sort.Slice(lines, func(i, j int) bool { return lines[i].Index < lines[j].Index })

	subtotal := cart.Subtotal()
	orderDiscount := max(0, min(out.OrderDiscount, subtotal-lineSum))
	res := Outcome{Lines: lines, OrderDiscount: orderDiscount}

	limit := max(0, subtotal-e.MinPayable)
	if excess := res.Discount() - limit; excess > 0 {
		cut := min(excess, res.OrderDiscount)
		res.OrderDiscount -= cut
		excess -= cut
		for i := len(res.Lines) - 1; i >= 0 && excess > 0; i-- {
			cut := min(excess, res.Lines[i].Amount)
			res.Lines[i].Amount -= cut
			excess -= cut
		}
		kept := res.Lines[:0]
		for _, l := range res.Lines {
			if l.Amount > 0 {
				kept = append(kept, l)
			}
		}
		res.Lines = kept
	}
	if len(res.Lines) == 0 {
		res.Lines = nil
	}

	if res.Discount() == 0 {
		if out.Hint != "" {
			return Outcome{Hint: out.Hint}
		}
		return Outcome{Hint: HintNoDiscount}
	}
	res.Eligible = true
	return res
}
