package promo

import (
	"encoding/json"
	"fmt"
	"strings"
)

// bundlePriceV1: combo nhiều ô với giá trọn gói Price; chỉ áp khi rẻ hơn giá lẻ; Repeat cho lặp nhiều bộ.
type bundlePriceV1 struct {
	Slots  []Slot `json:"slots"` // 2..5 ô, Qty mỗi ô 1..5
	Price  int64  `json:"price"` // > 0
	Repeat bool   `json:"repeat"`
}

func (r bundlePriceV1) Validate() error {
	if len(r.Slots) < 2 || len(r.Slots) > 5 {
		return fieldErr("slots", "Combo gồm từ 2 đến 5 món")
	}
	for i, s := range r.Slots {
		if s.Qty < 1 || s.Qty > 5 {
			return fieldErr(fmt.Sprintf("slots[%d].qty", i), "Số lượng mỗi món từ 1 đến 5")
		}
		if err := s.Group.Validate(fmt.Sprintf("slots[%d].group", i)); err != nil {
			return err
		}
	}
	if r.Price <= 0 {
		return fieldErr("price", "Giá combo phải lớn hơn 0")
	}
	return nil
}

func (r bundlePriceV1) Refs() Refs {
	var out Refs
	for _, s := range r.Slots {
		out = out.Merge(s.Group.Refs())
	}
	return out
}

func (r bundlePriceV1) Apply(cart Cart, names Names) Outcome {
	n := 0
	if !r.Repeat {
		n = 1
	}
	var lines []LineDiscount
	for _, set := range FillSlots(cart, r.Slots, n) {
		var us []Unit
		for _, slot := range set {
			us = append(us, slot...)
		}
		d := splitBundle(us, r.Price)
		if d == nil {
			break
		}
		for i, u := range us {
			lines = append(lines, LineDiscount{Index: u.Line, Amount: d[i]})
		}
	}
	if len(lines) == 0 {
		parts := make([]string, len(r.Slots))
		for i, s := range r.Slots {
			parts[i] = s.Group.Label(names)
			if s.Qty > 1 {
				parts[i] = fmt.Sprintf("%d %s", s.Qty, parts[i])
			}
		}
		return Outcome{Hint: fmt.Sprintf("Chọn %s để mua combo %s", strings.Join(parts, " + "), formatVND(r.Price))}
	}
	return Outcome{Eligible: true, Lines: lines}
}

// splitBundle chia phần giảm sum−price theo tỷ lệ giá từng đơn vị; phần dư dồn từ cuối lên, không vượt giá đơn vị.
// Trả nil khi giá lẻ không đắt hơn giá combo.
func splitBundle(us []Unit, price int64) []int64 {
	var sum int64
	for _, u := range us {
		sum += u.Price
	}
	if sum <= price {
		return nil
	}
	total := sum - price
	d := make([]int64, len(us))
	var given int64
	for i, u := range us {
		d[i] = total * u.Price / sum
		given += d[i]
	}
	r := total - given
	for i := len(us) - 1; i >= 0 && r > 0; i-- {
		add := min(r, us[i].Price-d[i])
		d[i] += add
		r -= add
	}
	return d
}

func init() {
	RegisterRule("bundle_price", 1, func(raw json.RawMessage) (Rule, error) { return decodeValidated[bundlePriceV1](raw) })
}
