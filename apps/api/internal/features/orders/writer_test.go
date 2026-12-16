package orders

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestUpdateWhereStatusRejectsPaidWithoutTouchingDB(t *testing.T) {
	// tx = nil: nếu Writer chạm DB thì test panic, nên pass nghĩa là không có query nào được gửi.
	o, err := Writer{}.UpdateWhereStatus(context.Background(), nil, uuid.New(), StatusPaid, Set("status", StatusFailed))
	assert.Nil(t, o)
	assert.ErrorIs(t, err, ErrPaidImmutable)
}

func TestSetClauseRejectsColumnsOutsideAllowlist(t *testing.T) {
	for _, col := range []string{"total", "items", "partner_id", "client_id", "customer_phone", "updated_at", "id; DROP TABLE orders"} {
		_, _, err := Set(col, 1).build(uuid.New(), StatusSent)
		assert.Error(t, err, col)
	}
	_, _, err := SetClause{}.build(uuid.New(), StatusSent)
	assert.Error(t, err, "SetClause rỗng")

	_, _, err = Set("status", "accepted").Set("status", "rejected").build(uuid.New(), StatusSent)
	assert.Error(t, err, "set một cột hai lần")
}

func TestSetClauseBuildsConditionalUpdate(t *testing.T) {
	id := uuid.New()
	now := time.Date(2026, 10, 1, 8, 0, 0, 0, time.UTC)
	sql, args, err := Set("status", StatusAccepted).Set("accepted_at", now).build(id, StatusSent)
	require.NoError(t, err)
	assert.Equal(t, "UPDATE orders SET status = ?, accepted_at = ?, updated_at = GREATEST(now(), updated_at + interval '1 microsecond') WHERE id = ? AND status = ? RETURNING *", sql)
	assert.Equal(t, []any{StatusAccepted, now, id, "sent"}, args)
}

func TestSetClauseIsImmutable(t *testing.T) {
	base := Set("status", StatusAccepted)
	a := base.Set("accepted_at", time.Now())
	b := base.Set("closed_at", time.Now())
	assert.Len(t, base.entries, 1)
	assert.Equal(t, "accepted_at", a.entries[1].col)
	assert.Equal(t, "closed_at", b.entries[1].col)
}

func TestCheckMoneyRejectsInconsistentTotals(t *testing.T) {
	cid := uuid.New()
	valid := func() *Order {
		return &Order{
			Items: OrderItems{
				{UnitPrice: 15000, Qty: 2, LineTotal: 30000},
				{UnitPrice: 10000, Qty: 2, LineTotal: 20000, Discount: 5000},
			},
			Subtotal:         50000,
			DiscountTotal:    5000,
			Total:            45000,
			CampaignID:       &cid,
			CampaignSnapshot: &CampaignSnapshot{ID: cid, Name: "Test"},
		}
	}
	cases := []struct {
		name   string
		mutate func(o *Order)
	}{
		{"subtotal khác tổng dòng", func(o *Order) { o.Subtotal = 49000; o.Total = 44000 }},
		{"giảm dòng âm", func(o *Order) { o.Items[0].Discount = -1; o.DiscountTotal = 4999; o.Total = 45001 }},
		{"giảm dòng vượt thành tiền", func(o *Order) {
			o.Items[1].Discount = 20001
			o.DiscountTotal = 20001
			o.Total = 29999
		}},
		{"giảm cấp đơn âm", func(o *Order) { o.OrderDiscount = -1000; o.DiscountTotal = 4000; o.Total = 46000 }},
		{"discount_total khác tổng giảm", func(o *Order) { o.DiscountTotal = 6000; o.Total = 44000 }},
		{"total khác subtotal - discount", func(o *Order) { o.Total = 46000 }},
		{"có campaign mà thiếu snapshot", func(o *Order) { o.CampaignSnapshot = nil }},
		{"có giảm mà không có campaign", func(o *Order) { o.CampaignID = nil; o.CampaignSnapshot = nil }},
		{"có campaign mà không giảm", func(o *Order) {
			o.Items[1].Discount = 0
			o.DiscountTotal = 0
			o.Total = 50000
		}},
		{"tổng sau giảm dưới mức tối thiểu", func(o *Order) {
			o.Items = OrderItems{{UnitPrice: 12000, Qty: 1, LineTotal: 12000, Discount: 3000}}
			o.Subtotal, o.DiscountTotal, o.Total = 12000, 3000, 9000
		}},
	}
	require.NoError(t, checkMoney(valid()))
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			o := valid()
			tc.mutate(o)
			assert.Error(t, checkMoney(o))
		})
	}
	t.Run("đơn thường không giảm", func(t *testing.T) {
		require.NoError(t, checkMoney(&Order{
			Items: OrderItems{{UnitPrice: 5000, Qty: 1, LineTotal: 5000}}, Subtotal: 5000, Total: 5000,
		}))
	})
}

// Dòng có topping: thành tiền phải đúng công thức và phần giảm không được lấn sang tiền topping.
func TestCheckMoneyWithToppings(t *testing.T) {
	cid := uuid.New()
	// 2 Trà sữa 25.000đ, mỗi ly 2 Trân châu đen (7.000đ) và 1 Nha đam (5.000đ): (25.000 + 19.000) × 2 = 88.000đ.
	valid := func() *Order {
		return &Order{
			Items: OrderItems{{
				Name: "Trà sữa", UnitPrice: 25000, Qty: 2, LineTotal: 88000, Discount: 40000,
				Toppings: []OrderTopping{
					{ID: uuid.New(), Name: "Trân châu đen", Price: 7000, Qty: 2},
					{ID: uuid.New(), Name: "Nha đam", Price: 5000, Qty: 1},
				},
			}},
			Subtotal:         88000,
			DiscountTotal:    40000,
			Total:            48000,
			CampaignID:       &cid,
			CampaignSnapshot: &CampaignSnapshot{ID: cid, Name: "Test"},
		}
	}
	require.NoError(t, checkMoney(valid()))

	t.Run("giảm cấp đơn trong phần tiền món còn lại", func(t *testing.T) {
		o := valid()
		o.Items[0].Discount, o.OrderDiscount = 30000, 10000
		require.NoError(t, checkMoney(o))
	})
	t.Run("topping 0đ", func(t *testing.T) {
		require.NoError(t, checkMoney(&Order{
			Items: OrderItems{{UnitPrice: 45000, Qty: 1, LineTotal: 45000,
				Toppings: []OrderTopping{{ID: uuid.New(), Name: "Cơm", Price: 0, Qty: MaxToppingQty}}}},
			Subtotal: 45000, Total: 45000,
		}))
	})

	cases := []struct {
		name   string
		mutate func(o *Order)
	}{
		{"giảm vượt tiền món dù còn dưới thành tiền", func(o *Order) {
			o.Items[0].Discount, o.DiscountTotal, o.Total = 50001, 50001, 37999
		}},
		{"giảm hết tiền món: tiền món phải trả dưới mức tối thiểu dù total còn 38.000đ", func(o *Order) {
			o.Items[0].Discount, o.DiscountTotal, o.Total = 50000, 50000, 38000
		}},
		{"giảm cấp đơn lấn sang tiền topping", func(o *Order) {
			o.OrderDiscount, o.DiscountTotal, o.Total = 20000, 60000, 28000
		}},
		{"thành tiền bỏ sót topping", func(o *Order) {
			o.Items[0].LineTotal, o.Subtotal, o.Total = 50000, 50000, 10000
		}},
		{"thành tiền tính topping một lần cho cả dòng", func(o *Order) {
			o.Items[0].LineTotal, o.Subtotal, o.Total = 69000, 69000, 29000
		}},
		{"topping giá âm", func(o *Order) {
			o.Items[0].Toppings[1].Price = -5000
			o.Items[0].LineTotal, o.Subtotal, o.Total = 68000, 68000, 28000
		}},
		{"topping số lượng 0", func(o *Order) {
			o.Items[0].Toppings[1].Qty = 0
			o.Items[0].LineTotal, o.Subtotal, o.Total = 78000, 78000, 38000
		}},
		{"topping số lượng âm", func(o *Order) {
			o.Items[0].Toppings[1].Qty = -1
			o.Items[0].LineTotal, o.Subtotal, o.Total = 68000, 68000, 28000
		}},
		{"topping quá số lượng tối đa", func(o *Order) {
			o.Items[0].Toppings[1].Qty = MaxToppingQty + 1
			o.Items[0].LineTotal, o.Subtotal, o.Total = 188000, 188000, 148000
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			o := valid()
			tc.mutate(o)
			assert.Error(t, checkMoney(o))
		})
	}
}
