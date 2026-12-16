package orders

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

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

// Ưu đãi chỉ tính trên giá món: giảm hết mức vẫn thu đủ tiền topping, và điều kiện đơn tối thiểu không đếm topping.
func TestCampaignSeesOnlyProductMoney(t *testing.T) {
	engine := promo.Engine{MinPayable: MinPayableWithCampaign}
	free, err := promo.DecodeRule("item_discount", 1, json.RawMessage(`{"group":{"all":true},"adjustment":{"type":"free"}}`))
	require.NoError(t, err)
	evaluate := func(items OrderItems, conds ...promo.Condition) promo.Outcome {
		c := promo.Campaign{Active: true, Rule: free, Conditions: conds}
		return engine.Evaluate(c, cartFrom(items, nil), promo.Names{}, time.Now(), time.UTC)
	}

	t.Run("giảm 100% giá món vẫn thu đủ topping", func(t *testing.T) {
		// 2 Trà sữa 25.000đ, mỗi ly 19.000đ topping: tiền món 50.000đ, tiền topping 38.000đ.
		items, subtotal, err := MergeLines([]LineReq{
			{ProductID: milkTea.ProductID, Qty: 2, Toppings: []ToppingReq{top(pearl, 2), top(aloe, 1)}},
		}, catalog(milkTea))
		require.NoError(t, err)
		require.Equal(t, int64(88000), subtotal)

		out := evaluate(items)
		require.True(t, out.Eligible)
		lines, orderDiscount, discount := applyOutcome(items, out)
		assert.LessOrEqual(t, discount, int64(50000), "phần giảm không vượt tiền món")
		assert.Equal(t, int64(40000), discount, "tiền món 50.000đ, giữ lại mức trả tối thiểu 10.000đ")
		assert.GreaterOrEqual(t, subtotal-discount, int64(38000)+MinPayableWithCampaign)

		cid := items[0].ProductID
		require.NoError(t, checkMoney(&Order{
			Items: lines, Subtotal: subtotal, OrderDiscount: orderDiscount, DiscountTotal: discount, Total: subtotal - discount,
			CampaignID: &cid, CampaignSnapshot: &CampaignSnapshot{ID: cid},
		}), "đơn dựng từ kết quả engine qua được chốt chặn của Writer")
	})

	t.Run("đơn tối thiểu chỉ tính tiền món", func(t *testing.T) {
		conds, err := promo.DecodeConditions(json.RawMessage(`[{"kind":"min_subtotal","amount":50000}]`))
		require.NoError(t, err)
		// 2 Trà đá 20.000đ kèm 10.000đ topping mỗi ly: tiền món 40.000đ, cả đơn 60.000đ.
		teaTop := tea
		teaTop.Price = 20000
		teaTop.Toppings = []PricedTopping{aloe}
		items, subtotal, err := MergeLines([]LineReq{
			{ProductID: teaTop.ProductID, Qty: 2, Toppings: []ToppingReq{top(aloe, 2)}},
		}, catalog(teaTop))
		require.NoError(t, err)
		require.Equal(t, int64(60000), subtotal)

		out := evaluate(items, conds...)
		assert.False(t, out.Eligible, "60.000đ cả đơn nhưng tiền món mới 40.000đ")
		assert.Equal(t, "Mua thêm 10.000đ để dùng ưu đãi", out.Hint)
	})
}
