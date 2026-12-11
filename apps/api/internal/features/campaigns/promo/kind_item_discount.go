package promo

import (
	"encoding/json"
	"fmt"
)

// itemDiscountV1: giảm từng đơn vị món thuộc Group; MaxQty giới hạn số đơn vị, ưu tiên món đắt nhất.
type itemDiscountV1 struct {
	Group      ItemGroup  `json:"group"`
	Adjustment Adjustment `json:"adjustment"`
	MaxQty     int        `json:"max_qty,omitempty"` // 0 = không giới hạn; tối đa 50
}

func (r itemDiscountV1) Validate() error {
	if err := r.Group.Validate("group"); err != nil {
		return err
	}
	if err := r.Adjustment.Validate("adjustment"); err != nil {
		return err
	}
	if r.MaxQty < 0 || r.MaxQty > 50 {
		return fieldErr("max_qty", "Số món được giảm tối đa từ 1 đến 50, để trống nếu không giới hạn")
	}
	return nil
}

func (r itemDiscountV1) Refs() Refs { return r.Group.Refs() }

func (r itemDiscountV1) Apply(cart Cart, names Names) Outcome {
	units := Units(cart, r.Group.Match)
	if r.MaxQty > 0 {
		units = units[:min(r.MaxQty, len(units))]
	}
	if len(units) == 0 {
		return Outcome{Hint: fmt.Sprintf("Thêm %s vào giỏ để được %s", r.Group.Label(names), r.Adjustment.Phrase())}
	}
	return Outcome{Eligible: true, Lines: unitDiscounts(units, r.Adjustment)}
}

func init() {
	RegisterRule("item_discount", 1, func(raw json.RawMessage) (Rule, error) { return decodeValidated[itemDiscountV1](raw) })
}
