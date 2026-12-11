package promo

import (
	"encoding/json"
	"fmt"
)

// buyGetV1: mua Buy.Qty món nhóm Buy, được Get.Qty món nhóm Get với cách giảm Adjustment; Repeat cho lặp nhiều bộ.
type buyGetV1 struct {
	Buy        Slot       `json:"buy"`
	Get        Slot       `json:"get"`
	Adjustment Adjustment `json:"adjustment"`
	Repeat     bool       `json:"repeat"`
}

func (r buyGetV1) Validate() error {
	if r.Buy.Qty < 1 || r.Buy.Qty > 10 {
		return fieldErr("buy.qty", "Số món mua từ 1 đến 10")
	}
	if r.Get.Qty < 1 || r.Get.Qty > 10 {
		return fieldErr("get.qty", "Số món được tặng từ 1 đến 10")
	}
	if err := r.Buy.Group.Validate("buy.group"); err != nil {
		return err
	}
	if err := r.Get.Group.Validate("get.group"); err != nil {
		return err
	}
	return r.Adjustment.Validate("adjustment")
}

func (r buyGetV1) Refs() Refs { return r.Buy.Group.Refs().Merge(r.Get.Group.Refs()) }

func (r buyGetV1) Apply(cart Cart, names Names) Outcome {
	n := 0
	if !r.Repeat {
		n = 1
	}
	sets := FillSlots(cart, []Slot{r.Buy, r.Get}, n)
	if len(sets) == 0 {
		return Outcome{Hint: fmt.Sprintf("Mua %d %s, được %d %s %s",
			r.Buy.Qty, r.Buy.Group.Label(names), r.Get.Qty, r.Get.Group.Label(names), r.Adjustment.Phrase())}
	}
	var lines []LineDiscount
	for _, set := range sets {
		lines = append(lines, unitDiscounts(set[1], r.Adjustment)...)
	}
	return Outcome{Eligible: true, Lines: lines}
}

func init() {
	RegisterRule("buy_get", 1, func(raw json.RawMessage) (Rule, error) { return decodeValidated[buyGetV1](raw) })
}
