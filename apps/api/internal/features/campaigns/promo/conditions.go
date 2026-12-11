package promo

import (
	"encoding/json"
	"fmt"
)

// minSubtotal: tạm tính phải đạt Amount.
type minSubtotal struct {
	Kind   string `json:"kind"`
	Amount int64  `json:"amount"`
}

func (c minSubtotal) Validate() error {
	if c.Amount <= 0 {
		return fieldErr("amount", "Số tiền tối thiểu phải lớn hơn 0")
	}
	return nil
}

func (minSubtotal) Refs() Refs { return Refs{} }

func (c minSubtotal) Check(cart Cart) (bool, string) {
	if s := cart.Subtotal(); s < c.Amount {
		return false, fmt.Sprintf("Mua thêm %s để dùng ưu đãi", formatVND(c.Amount-s))
	}
	return true, ""
}

// minItems: giỏ phải có ít nhất Count món.
type minItems struct {
	Kind  string `json:"kind"`
	Count int    `json:"count"`
}

func (c minItems) Validate() error {
	if c.Count < 2 || c.Count > 50 {
		return fieldErr("count", "Số món tối thiểu từ 2 đến 50")
	}
	return nil
}

func (minItems) Refs() Refs { return Refs{} }

func (c minItems) Check(cart Cart) (bool, string) {
	if n := cart.Items(); n < c.Count {
		return false, fmt.Sprintf("Thêm %d món nữa để dùng ưu đãi", c.Count-n)
	}
	return true, ""
}

// decodeValidated đọc chặt raw vào T rồi gọi Validate.
func decodeValidated[T interface{ Validate() error }](raw json.RawMessage) (T, error) {
	var v T
	if err := DecodeStrict(raw, &v); err != nil {
		return v, err
	}
	return v, v.Validate()
}

func init() {
	RegisterCondition("min_subtotal", func(raw json.RawMessage) (Condition, error) {
		return decodeValidated[minSubtotal](raw)
	})
	RegisterCondition("min_items", func(raw json.RawMessage) (Condition, error) {
		return decodeValidated[minItems](raw)
	})
}
