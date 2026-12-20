//go:build integration

package app_test

import (
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"sidecup/api/internal/platform/realtime"
)

type menuDiscountLine struct {
	Name    string `json:"name"`
	Percent int    `json:"percent"`
	Amount  int64  `json:"amount"`
}

// menuPricing là phần giá của GET menu và menu.updated mà test cần.
type menuPricing struct {
	MenuDiscount *struct {
		Name    string    `json:"name"`
		Percent int       `json:"percent"`
		EndsAt  time.Time `json:"ends_at"`
	} `json:"menu_discount"`
	PriceChangesAt *time.Time `json:"price_changes_at"`
	Products       []struct {
		ID       string `json:"id"`
		Variants []struct {
			Price     int64  `json:"price"`
			ListPrice *int64 `json:"list_price"`
		} `json:"variants"`
	} `json:"products"`
}

func (m menuPricing) variant(t *testing.T, id uuid.UUID) (int64, *int64) {
	t.Helper()
	for _, p := range m.Products {
		if p.ID == id.String() {
			return p.Variants[0].Price, p.Variants[0].ListPrice
		}
	}
	t.Fatalf("menu không có món %s", id)
	return 0, nil
}

func getMenuPricing(t *testing.T, c *client, token string) menuPricing {
	t.Helper()
	r := c.get("/api/t/" + token)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	var m menuPricing
	r.JSON(t, &m)
	return m
}

func createMenuDiscount(t *testing.T, s *client, body map[string]any) {
	t.Helper()
	r := s.post("/api/seller/menu-discounts", body)
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
}

func TestMenuShowsMenuDiscountPrices(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	s := h.seller()
	cust, cid := h.customer()
	// DB lưu tới micro giây; làm tròn để so mốc giờ trả về.
	now := h.Clock.Now().Truncate(time.Second)

	m := getMenuPricing(t, cust, f.Token)
	assert.Nil(t, m.MenuDiscount)
	assert.Nil(t, m.PriceChangesAt)
	price, list := m.variant(t, f.Tea)
	assert.Equal(t, int64(15000), price)
	assert.Nil(t, list, "không có đợt thì không có list_price")

	menuWS := h.client(nil).ws("/ws/customer?client_id=" + cid + "&token=" + f.Token)
	h.waitSubscribed(realtime.TopicMenu(f.Token), 1)

	starts, ends := now.Add(time.Hour), now.Add(3*time.Hour)
	createMenuDiscount(t, s, menuDiscountBody("Khai trương", 10, starts, ends, f.PartnerID))
	var pushed menuPricing
	require.NoError(t, json.Unmarshal(next(t, menuWS, realtime.TypeMenuUpdated).Data, &pushed))
	assert.Nil(t, pushed.MenuDiscount, "đợt chưa bắt đầu thì chưa giảm")
	require.NotNil(t, pushed.PriceChangesAt)
	assert.True(t, starts.Equal(*pushed.PriceChangesAt), "mốc đổi giá là lúc đợt bắt đầu")

	h.Clock.Set(starts.Add(time.Minute))
	m = getMenuPricing(t, cust, f.Token)
	require.NotNil(t, m.MenuDiscount)
	assert.Equal(t, "Khai trương", m.MenuDiscount.Name)
	assert.Equal(t, 10, m.MenuDiscount.Percent)
	assert.True(t, ends.Equal(m.MenuDiscount.EndsAt))
	require.NotNil(t, m.PriceChangesAt)
	assert.True(t, ends.Equal(*m.PriceChangesAt), "đang chạy thì mốc đổi giá là lúc đợt hết")
	price, list = m.variant(t, f.Tea)
	assert.Equal(t, int64(13500), price)
	require.NotNil(t, list)
	assert.Equal(t, int64(15000), *list)

	h.Clock.Set(ends)
	m = getMenuPricing(t, cust, f.Token)
	assert.Nil(t, m.MenuDiscount, "hết đợt đúng ở ends_at")
	assert.Nil(t, m.PriceChangesAt)
	price, _ = m.variant(t, f.Tea)
	assert.Equal(t, int64(15000), price)
}

func TestQuoteAndOrderWithMenuDiscount(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	s := h.seller()
	cust, _ := h.customer()
	now := h.Clock.Now()
	createMenuDiscount(t, s, menuDiscountBody("Khai trương", 10, now.Add(-time.Hour), now.Add(time.Hour), f.PartnerID))
	cid := createCampaign(t, s, f, "order_discount", amount5k, nil)

	var q struct {
		Subtotal     int64             `json:"subtotal"`
		ListSubtotal int64             `json:"list_subtotal"`
		MenuDiscount *menuDiscountLine `json:"menu_discount"`
		Offers       []struct {
			Discount int64 `json:"discount"`
			Total    int64 `json:"total"`
		} `json:"offers"`
	}
	r := cust.post("/api/t/"+f.Token+"/quote", map[string]any{"items": []any{line(f.Tea, 2), line(f.Water, 1)}})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &q)
	assert.Equal(t, int64(2*13500+9000), q.Subtotal, "subtotal theo giá bán")
	assert.Equal(t, int64(40000), q.ListSubtotal)
	assert.Equal(t, &menuDiscountLine{Name: "Khai trương", Percent: 10, Amount: 4000}, q.MenuDiscount)
	require.Len(t, q.Offers, 1)
	assert.Equal(t, int64(31000), q.Offers[0].Total, "voucher tính trên giá bán")

	// Voucher không kéo tổng tiền món dưới 10.000đ, tính trên giá bán 13.500đ chứ không phải giá gốc.
	r = cust.post("/api/t/"+f.Token+"/quote", map[string]any{"items": []any{line(f.Tea, 1)}})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &q)
	assert.Equal(t, int64(3500), q.Offers[0].Discount)
	assert.Equal(t, int64(10000), q.Offers[0].Total)

	r = campaignOrder(cust, f, uuid.NewString(), "", 36000, line(f.Tea, 2), line(f.Water, 1))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var o struct {
		ID           string            `json:"id"`
		Subtotal     int64             `json:"subtotal"`
		Total        int64             `json:"total"`
		MenuDiscount *menuDiscountLine `json:"menu_discount"`
		Items        []struct {
			UnitPrice int64  `json:"unit_price"`
			ListPrice *int64 `json:"list_price"`
		} `json:"items"`
	}
	r.JSON(t, &o)
	assert.Equal(t, int64(36000), o.Total)
	assert.Equal(t, int64(36000), o.Subtotal)
	assert.Equal(t, &menuDiscountLine{Name: "Khai trương", Percent: 10, Amount: 4000}, o.MenuDiscount)
	require.Len(t, o.Items, 2)
	assert.Equal(t, int64(13500), o.Items[0].UnitPrice)
	require.NotNil(t, o.Items[0].ListPrice)
	assert.Equal(t, int64(15000), *o.Items[0].ListPrice)

	var row struct {
		MenuDiscountTotal int64
		Name              string
		Percent           int
	}
	require.NoError(t, h.DB.Raw(`SELECT menu_discount_total, menu_discount_snapshot->>'name' AS name,
		(menu_discount_snapshot->>'percent')::int AS percent FROM orders WHERE id = ?`, o.ID).Scan(&row).Error)
	assert.Equal(t, int64(4000), row.MenuDiscountTotal)
	assert.Equal(t, "Khai trương", row.Name)
	assert.Equal(t, 10, row.Percent)

	var payload struct {
		MenuDiscountTotal   int64  `json:"menu_discount_total"`
		MenuDiscountName    string `json:"menu_discount_name"`
		MenuDiscountPercent int    `json:"menu_discount_percent"`
	}
	var raw string
	require.NoError(t, h.DB.Raw(`SELECT payload::text FROM notification_outbox WHERE order_id = ? AND kind = 'seller_new_order'`,
		o.ID).Scan(&raw).Error)
	require.NoError(t, json.Unmarshal([]byte(raw), &payload))
	assert.Equal(t, int64(4000), payload.MenuDiscountTotal)
	assert.Equal(t, "Khai trương", payload.MenuDiscountName)
	assert.Equal(t, 10, payload.MenuDiscountPercent)

	seller := s.get("/api/seller/orders/" + o.ID)
	require.Equal(t, http.StatusOK, seller.Code, string(seller.Body))
	r = seller
	o.MenuDiscount = nil
	r.JSON(t, &o)
	assert.Equal(t, &menuDiscountLine{Name: "Khai trương", Percent: 10, Amount: 4000}, o.MenuDiscount)

	r = campaignOrder(cust, f, uuid.NewString(), cid, 31000, line(f.Tea, 2), line(f.Water, 1))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	r.JSON(t, &o)
	assert.Equal(t, int64(31000), o.Total, "đơn có voucher: giảm toàn menu rồi mới trừ voucher")
	assert.Equal(t, int64(4000), o.MenuDiscount.Amount)
}

func TestOrderRejectsPriceChangedByMenuDiscount(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	s := h.seller()
	cust, _ := h.customer()
	now := h.Clock.Now()
	starts, ends := now.Add(time.Hour), now.Add(2*time.Hour)
	createMenuDiscount(t, s, menuDiscountBody("Giờ vàng", 10, starts, ends, f.PartnerID))

	// Khách xem giỏ lúc chưa giảm (15.000đ), đợt bắt đầu trước khi bấm đặt.
	h.Clock.Set(starts.Add(time.Minute))
	reason, _ := unavailable(t, campaignOrder(cust, f, uuid.NewString(), "", 15000, line(f.Tea, 1)))
	assert.Equal(t, "total_changed", reason)
	r := campaignOrder(cust, f, uuid.NewString(), "", 13500, line(f.Tea, 1))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))

	// Khách xem giỏ lúc đang giảm, đợt hết trước khi bấm đặt.
	h.Clock.Set(ends)
	reason, _ = unavailable(t, campaignOrder(cust, f, uuid.NewString(), "", 13500, line(f.Tea, 1)))
	assert.Equal(t, "total_changed", reason)

	// Web cũ không gửi expected_total khi không dùng voucher: vẫn đặt được theo giá hiện tại.
	r = campaignOrder(cust, f, uuid.NewString(), "", nil, line(f.Tea, 1))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var o struct {
		Total        int64             `json:"total"`
		MenuDiscount *menuDiscountLine `json:"menu_discount"`
	}
	r.JSON(t, &o)
	assert.Equal(t, int64(15000), o.Total)
	assert.Nil(t, o.MenuDiscount)
}

// Báo cáo hoa hồng chỉ cộng giảm toàn menu của đơn đã thu, như doanh thu; đơn không giao được hay chưa thu không tính.
func TestCommissionReportShowsMenuDiscount(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	s := h.seller()
	cust, _ := h.customer()
	now := h.Clock.Now()

	pay := func(id string, to string) {
		transition(s, id, "sent", "accepted", nil)
		transition(s, id, "accepted", "delivering", nil)
		require.Equal(t, http.StatusOK, transition(s, id, "delivering", to, map[string]any{"payment_method": "transfer"}).Code)
	}
	_, plain := cust.placeOrder(f.Token, orderBody(line(f.Tea, 1)))
	pay(plain, "paid")

	createMenuDiscount(t, s, menuDiscountBody("Khai trương", 10, now.Add(-time.Hour), now.Add(time.Hour), f.PartnerID))
	for range 2 {
		_, id := cust.placeOrder(f.Token, orderBody(line(f.Tea, 2)))
		pay(id, "paid")
	}
	_, failed := cust.placeOrder(f.Token, orderBody(line(f.Tea, 1)))
	pay(failed, "failed")
	cust.placeOrder(f.Token, orderBody(line(f.Water, 1)))

	r := s.get("/api/seller/reports/commission?partner_id=" + f.PartnerID.String() + "&period=current")
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	var rep struct {
		Rows []struct {
			PaidCount         int64 `json:"paid_count"`
			Revenue           int64 `json:"revenue"`
			MenuDiscountTotal int64 `json:"menu_discount_total"`
			MenuDiscountCount int64 `json:"menu_discount_count"`
		} `json:"rows"`
		Total struct {
			MenuDiscountTotal int64 `json:"menu_discount_total"`
			MenuDiscountCount int64 `json:"menu_discount_count"`
		} `json:"total"`
	}
	r.JSON(t, &rep)
	require.Len(t, rep.Rows, 1)
	assert.Equal(t, int64(3), rep.Rows[0].PaidCount)
	assert.Equal(t, int64(15000+2*27000), rep.Rows[0].Revenue, "doanh thu theo giá bán")
	assert.Equal(t, int64(2*3000), rep.Rows[0].MenuDiscountTotal)
	assert.Equal(t, int64(2), rep.Rows[0].MenuDiscountCount)
	assert.Equal(t, int64(6000), rep.Total.MenuDiscountTotal)
	assert.Equal(t, int64(2), rep.Total.MenuDiscountCount)

	r = s.get("/api/seller/reports/commission/export?partner_id=" + f.PartnerID.String() + "&period=current")
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	assert.Contains(t, string(r.Body), "Doanh thu: 69.000đ\nGiảm giá toàn menu: −6.000đ (2 đơn)\n")
}
