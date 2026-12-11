package orders

import (
	"testing"

	"github.com/stretchr/testify/assert"

	"sidecup/api/internal/features/campaigns/promo"
)

func TestApplyOutcome(t *testing.T) {
	items := OrderItems{{Name: "Trà đá", UnitPrice: 15000, Qty: 1}, {Name: "Nước suối", UnitPrice: 10000, Qty: 1}}
	out := promo.Outcome{Eligible: true, Lines: []promo.LineDiscount{{Index: 1, Amount: 5000}}, OrderDiscount: 2000}
	lines, orderDiscount, discount := applyOutcome(items, out)
	assert.Equal(t, int64(0), lines[0].Discount)
	assert.Equal(t, int64(5000), lines[1].Discount)
	assert.Equal(t, int64(2000), orderDiscount)
	assert.Equal(t, int64(7000), discount)
	assert.Equal(t, int64(0), items[1].Discount, "items gốc không đổi")
}
