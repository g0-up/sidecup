package promo

import "encoding/json"

// orderDiscountV1: giảm trên cả đơn, theo phần trăm (có trần MaxAmount) hoặc số tiền cố định.
type orderDiscountV1 struct {
	Type      string `json:"type"` // percent | amount
	Value     int64  `json:"value"`
	MaxAmount int64  `json:"max_amount,omitempty"` // chỉ cho percent; 0 = không trần
}

func (r orderDiscountV1) Validate() error {
	switch r.Type {
	case "percent":
		if r.Value < 1 || r.Value > 100 {
			return fieldErr("value", "Phần trăm từ 1 đến 100")
		}
		if r.MaxAmount < 0 {
			return fieldErr("max_amount", "Mức giảm tối đa không được âm")
		}
	case "amount":
		if r.Value <= 0 {
			return fieldErr("value", "Số tiền giảm phải lớn hơn 0")
		}
		if r.MaxAmount != 0 {
			return fieldErr("max_amount", "Giảm số tiền cố định thì không có mức tối đa")
		}
	default:
		return fieldErr("type", "Cách giảm không hỗ trợ")
	}
	return nil
}

func (orderDiscountV1) Refs() Refs { return Refs{} }

func (r orderDiscountV1) Apply(cart Cart, _ Names) Outcome {
	d := r.Value
	if r.Type == "percent" {
		d = cart.Subtotal() * r.Value / 100
		if r.MaxAmount > 0 {
			d = min(d, r.MaxAmount)
		}
	}
	return Outcome{Eligible: true, OrderDiscount: d}
}

func init() {
	RegisterRule("order_discount", 1, func(raw json.RawMessage) (Rule, error) { return decodeValidated[orderDiscountV1](raw) })
}
