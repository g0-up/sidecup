//go:build integration

package app_test

import (
	"encoding/json"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shopspring/decimal"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"sidecup/api/internal/features/orders"
	"sidecup/api/internal/platform/db/testdb"
	"sidecup/api/internal/platform/realtime"
)

type campaignView struct {
	ID         string   `json:"id"`
	Name       string   `json:"name"`
	Kind       string   `json:"kind"`
	Status     string   `json:"status"`
	Active     bool     `json:"active"`
	PartnerIDs []string `json:"partner_ids"`
	Schedule   []struct {
		From string `json:"from"`
		To   string `json:"to"`
	} `json:"schedule"`
	Usage struct {
		Total int64 `json:"total"`
		Today int64 `json:"today"`
	} `json:"usage"`
}

func campaignBody(kind string, config any, partnerID uuid.UUID) map[string]any {
	return map[string]any{
		"name": "Giảm 10% đơn từ 200k", "active": true, "kind": kind, "config": config,
		"conditions": []any{}, "limits": []any{}, "partner_ids": []uuid.UUID{partnerID},
	}
}

func TestCampaignsCRUD(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	s := h.seller()

	body := campaignBody("order_discount", map[string]any{"type": "percent", "value": 10, "max_amount": 30000}, f.PartnerID)
	body["conditions"] = []any{map[string]any{"kind": "min_subtotal", "amount": 200000}}
	body["limits"] = []any{map[string]any{"kind": "daily", "max": 1}}
	r := s.post("/api/seller/campaigns", body)
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var c campaignView
	r.JSON(t, &c)
	assert.Equal(t, "running", c.Status)
	assert.Equal(t, []string{f.PartnerID.String()}, c.PartnerIDs)

	r = s.post("/api/seller/campaigns", campaignBody("nope", map[string]any{}, f.PartnerID))
	assert.Contains(t, fieldErrors(t, r), "kind")

	r = s.post("/api/seller/campaigns", campaignBody("order_discount",
		map[string]any{"type": "percent", "value": 10, "selection": "x"}, f.PartnerID))
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code, string(r.Body))

	missing := campaignBody("item_discount", map[string]any{
		"group":      map[string]any{"product_ids": []uuid.UUID{uuid.New()}},
		"adjustment": map[string]any{"type": "percent", "value": 20},
	}, f.PartnerID)
	r = s.post("/api/seller/campaigns", missing)
	assert.Equal(t, "Có mục không còn tồn tại", fieldErrors(t, r)["product_ids"])

	r = s.post("/api/seller/campaigns", campaignBody("order_discount", map[string]any{"type": "amount", "value": 5000}, uuid.Nil))
	assert.Contains(t, fieldErrors(t, r), "partner_ids")

	changed := campaignBody("item_discount", map[string]any{
		"group": map[string]any{"all": true}, "adjustment": map[string]any{"type": "percent", "value": 20},
	}, f.PartnerID)
	r = s.do(http.MethodPut, "/api/seller/campaigns/"+c.ID, changed, nil)
	assert.Equal(t, "Không đổi được loại ưu đãi", fieldErrors(t, r)["kind"])

	other := testdb.SeedPartner(t, h.DB, testdb.PartnerOpts{Name: "Quán phụ"})
	edited := campaignBody("order_discount", map[string]any{"type": "amount", "value": 7000}, f.PartnerID)
	edited["name"] = "Giảm 7k giờ trưa"
	edited["schedule"] = []map[string]any{{"days": []int{1, 2, 3, 4, 5}, "from": "11:00", "to": "13:00"}}
	edited["partner_ids"] = []uuid.UUID{other, f.PartnerID}
	r = s.do(http.MethodPut, "/api/seller/campaigns/"+c.ID, edited, nil)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r = s.get("/api/seller/campaigns/" + c.ID)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &c)
	assert.Equal(t, "Giảm 7k giờ trưa", c.Name)
	require.Len(t, c.Schedule, 1)
	assert.Equal(t, "11:00", c.Schedule[0].From)
	assert.ElementsMatch(t, []string{other.String(), f.PartnerID.String()}, c.PartnerIDs)

	edited["partner_ids"] = []uuid.UUID{other}
	edited["schedule"] = []any{}
	r = s.do(http.MethodPut, "/api/seller/campaigns/"+c.ID, edited, nil)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r = s.get("/api/seller/campaigns/" + c.ID)
	r.JSON(t, &c)
	assert.Equal(t, []string{other.String()}, c.PartnerIDs)
	assert.Empty(t, c.Schedule)
	var nullSchedule bool
	require.NoError(t, h.DB.Raw(`SELECT schedule IS NULL FROM campaigns WHERE id = ?`, c.ID).Scan(&nullSchedule).Error)
	assert.True(t, nullSchedule, "lịch trống lưu NULL")

	r = s.do(http.MethodPut, "/api/seller/campaigns/"+c.ID+"/active", map[string]any{"active": false}, nil)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r = s.get("/api/seller/campaigns/" + c.ID)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &c)
	assert.Equal(t, "off", c.Status)

	r = s.do(http.MethodDelete, "/api/seller/campaigns/"+c.ID, nil, nil)
	require.Equal(t, http.StatusNoContent, r.Code, string(r.Body))
	r = s.get("/api/seller/campaigns")
	var list struct {
		Campaigns []campaignView `json:"campaigns"`
	}
	r.JSON(t, &list)
	assert.Empty(t, list.Campaigns)
	var deleted bool
	require.NoError(t, h.DB.Raw(`SELECT deleted_at IS NOT NULL FROM campaigns WHERE id = ?`, c.ID).Scan(&deleted).Error)
	assert.True(t, deleted)
	assert.Equal(t, http.StatusNotFound, s.get("/api/seller/campaigns/"+c.ID).Code)

	r = s.get("/api/seller/campaign-kinds")
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	var kinds struct {
		Kinds []struct {
			Kind    string `json:"kind"`
			Version int    `json:"version"`
		} `json:"kinds"`
	}
	r.JSON(t, &kinds)
	got := map[string]int{}
	for _, k := range kinds.Kinds {
		got[k.Kind] = k.Version
	}
	for _, k := range []string{"buy_get", "item_discount", "order_discount", "bundle_price"} {
		assert.Equal(t, 1, got[k], k)
	}
}

type campaignSummary struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
}

func menuCampaigns(t *testing.T, c *client, token string) []campaignSummary {
	t.Helper()
	r := c.get("/api/t/" + token)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	var v struct {
		Campaigns []campaignSummary `json:"campaigns"`
	}
	r.JSON(t, &v)
	return v.Campaigns
}

func wsCampaigns(t *testing.T, m wsMsg) []campaignSummary {
	t.Helper()
	var p struct {
		Campaigns []campaignSummary `json:"campaigns"`
	}
	require.NoError(t, json.Unmarshal(m.Data, &p))
	return p.Campaigns
}

func TestMenuListsActiveCampaigns(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	s := h.seller()
	cust, cid := h.customer()
	menuWS := h.client(nil).ws("/ws/customer?client_id=" + cid + "&token=" + f.Token)
	h.waitSubscribed(realtime.TopicMenu(f.Token), 1)

	first := campaignBody("order_discount", map[string]any{"type": "amount", "value": 5000}, f.PartnerID)
	first["name"] = "Giảm 5k mọi đơn"
	r := s.post("/api/seller/campaigns", first)
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var c1 campaignView
	r.JSON(t, &c1)
	got := wsCampaigns(t, next(t, menuWS, realtime.TypeMenuUpdated))
	require.Len(t, got, 1)
	assert.Equal(t, "Giảm 5k mọi đơn", got[0].Name)
	require.Len(t, menuCampaigns(t, cust, f.Token), 1)

	second := campaignBody("order_discount", map[string]any{"type": "percent", "value": 10}, f.PartnerID)
	second["name"] = "Giờ vàng chiều"
	second["schedule"] = []map[string]any{{"days": []int{1, 2, 3, 4, 5, 6, 7}, "from": "14:00", "to": "16:00"}}
	r = s.post("/api/seller/campaigns", second)
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	next(t, menuWS, realtime.TypeMenuUpdated)

	now := time.Now().In(h.Loc)
	day := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, h.Loc)
	h.Clock.Set(day.Add(10 * time.Hour))
	got = menuCampaigns(t, cust, f.Token)
	require.Len(t, got, 1)
	assert.Equal(t, c1.ID, got[0].ID)
	h.Clock.Set(day.Add(15 * time.Hour))
	assert.Len(t, menuCampaigns(t, cust, f.Token), 2)

	r = s.do(http.MethodPut, "/api/seller/campaigns/"+c1.ID+"/active", map[string]any{"active": false}, nil)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	got = wsCampaigns(t, next(t, menuWS, realtime.TypeMenuUpdated))
	require.Len(t, got, 1)
	assert.Equal(t, "Giờ vàng chiều", got[0].Name)

	other := testdb.SeedPartner(t, h.DB, testdb.PartnerOpts{Name: "Quán khác"})
	otherToken := testdb.SeedQR(t, h.DB, other, "TABLE00002", "Bàn 2")
	r = cust.get("/api/t/" + otherToken)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	assert.True(t, strings.Contains(string(r.Body), `"campaigns":[]`), string(r.Body))
}

// createCampaign tạo chiến dịch qua API người bán, gán cho quán f.PartnerID.
func createCampaign(t *testing.T, s *client, f fixture, kind string, config any, limits []any) string {
	t.Helper()
	body := campaignBody(kind, config, f.PartnerID)
	if limits != nil {
		body["limits"] = limits
	}
	r := s.post("/api/seller/campaigns", body)
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var c campaignView
	r.JSON(t, &c)
	return c.ID
}

func campaignOrder(c *client, f fixture, key, campaignID string, expected any, items ...map[string]any) resp {
	body := map[string]any{"items": items, "phone": "0901234567"}
	if campaignID != "" {
		body["campaign_id"] = campaignID
	}
	if expected != nil {
		body["expected_total"] = expected
	}
	return c.do(http.MethodPost, "/api/t/"+f.Token+"/orders", body, map[string]string{"Idempotency-Key": key})
}

// unavailable kiểm 409 CAMPAIGN_UNAVAILABLE và trả reason, hint.
func unavailable(t *testing.T, r resp) (string, string) {
	t.Helper()
	require.Equal(t, http.StatusConflict, r.Code, string(r.Body))
	require.Equal(t, "CAMPAIGN_UNAVAILABLE", r.ErrCode(t))
	d := r.Map(t)["error"].(map[string]any)["details"].(map[string]any)
	return d["reason"].(string), d["hint"].(string)
}

var teaBuy2Get1 = func(f fixture) map[string]any {
	group := map[string]any{"product_ids": []uuid.UUID{f.Tea}}
	return map[string]any{"buy": map[string]any{"group": group, "qty": 2}, "get": map[string]any{"group": group, "qty": 1},
		"adjustment": map[string]any{"type": "free"}, "repeat": true}
}

func TestOrderWithBuyGetCampaign(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	s := h.seller()
	cust, _ := h.customer()
	cid := createCampaign(t, s, f, "buy_get", teaBuy2Get1(f), nil)

	r := campaignOrder(cust, f, uuid.NewString(), cid, 30000, line(f.Tea, 3))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var o orderView
	r.JSON(t, &o)
	assert.Equal(t, int64(30000), o.Total)
	var row struct {
		Subtotal, DiscountTotal int64
		LineDiscount            string
		SnapName                string
	}
	require.NoError(t, h.DB.Raw(`SELECT subtotal, discount_total, items->0->>'discount' AS line_discount,
		campaign_snapshot->>'name' AS snap_name FROM orders WHERE id = ?`, o.ID).Scan(&row).Error)
	assert.Equal(t, int64(45000), row.Subtotal)
	assert.Equal(t, int64(15000), row.DiscountTotal)
	assert.Equal(t, "15000", row.LineDiscount)
	assert.Equal(t, "Giảm 10% đơn từ 200k", row.SnapName)

	reason, _ := unavailable(t, campaignOrder(cust, f, uuid.NewString(), cid, 45000, line(f.Tea, 3)))
	assert.Equal(t, orders.ReasonTotalChanged, reason)

	r = campaignOrder(cust, f, uuid.NewString(), cid, nil, line(f.Tea, 3))
	assert.Contains(t, fieldErrors(t, r), "expected_total")

	reason, hint := unavailable(t, campaignOrder(cust, f, uuid.NewString(), cid, 30000, line(f.Tea, 2)))
	assert.Equal(t, "not_eligible", reason)
	assert.NotEmpty(t, hint)

	other := testdb.SeedPartner(t, h.DB, testdb.PartnerOpts{Name: "Quán khác"})
	moved := campaignBody("buy_get", teaBuy2Get1(f), other)
	r = s.do(http.MethodPut, "/api/seller/campaigns/"+cid, moved, nil)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	reason, _ = unavailable(t, campaignOrder(cust, f, uuid.NewString(), cid, 30000, line(f.Tea, 3)))
	assert.Equal(t, "inactive", reason)

	// Không có ưu đãi: expected_total không bắt buộc, nhưng gửi thì phải khớp total (giá có thể vừa đổi
	// vì đợt giảm toàn menu bắt đầu hay kết thúc).
	reason, _ = unavailable(t, campaignOrder(cust, f, uuid.NewString(), "", 1, line(f.Tea, 3)))
	assert.Equal(t, orders.ReasonTotalChanged, reason)
	r = campaignOrder(cust, f, uuid.NewString(), "", 45000, line(f.Tea, 3))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	r.JSON(t, &o)
	assert.Equal(t, int64(45000), o.Total)
}

var amount5k = map[string]any{"type": "amount", "value": 5000}

func TestCampaignDailyLimitAndCancelRefund(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	s := h.seller()
	cust, _ := h.customer()
	cid := createCampaign(t, s, f, "order_discount", amount5k, []any{map[string]any{"kind": "daily", "max": 1}})

	r := campaignOrder(cust, f, uuid.NewString(), cid, 25000, line(f.Tea, 2))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var a orderView
	r.JSON(t, &a)

	reason, hint := unavailable(t, campaignOrder(cust, f, uuid.NewString(), cid, 25000, line(f.Tea, 2)))
	assert.Equal(t, "limit_reached", reason)
	assert.Equal(t, "Ưu đãi đã hết lượt hôm nay", hint)

	r = cust.post("/api/orders/"+a.ID+"/cancel", nil)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r = campaignOrder(cust, f, uuid.NewString(), cid, 25000, line(f.Tea, 2))
	require.Equal(t, http.StatusCreated, r.Code, "đơn huỷ trả lại lượt: "+string(r.Body))

	h.Clock.Advance(24 * time.Hour)
	r = campaignOrder(cust, f, uuid.NewString(), cid, 25000, line(f.Tea, 2))
	require.Equal(t, http.StatusCreated, r.Code, "sang ngày mới có lượt mới: "+string(r.Body))
}

// Ưu đãi có khung giờ chỉ áp trong khung; ngoài khung hoặc khi người bán tắt thì đơn bị từ chối với lý do inactive.
func TestCampaignScheduleAndDisableReject(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	s := h.seller()
	cust, _ := h.customer()
	body := campaignBody("item_discount", map[string]any{
		"group":      map[string]any{"product_ids": []uuid.UUID{f.Water}},
		"adjustment": map[string]any{"type": "percent", "value": 20},
	}, f.PartnerID)
	body["schedule"] = []map[string]any{{"days": []int{1, 2, 3, 4, 5, 6, 7}, "from": "14:00", "to": "16:00"}}
	r := s.post("/api/seller/campaigns", body)
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var c campaignView
	r.JSON(t, &c)

	now := time.Now().In(h.Loc)
	day := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, h.Loc)

	// 2 Nước suối = 20.000đ, giảm 20% còn 16.000đ. Một chai thì chạm mức tối thiểu 10.000đ nên không giảm.
	h.Clock.Set(day.Add(15 * time.Hour))
	r = campaignOrder(cust, f, uuid.NewString(), c.ID, 16000, line(f.Water, 2))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var o orderView
	r.JSON(t, &o)
	assert.Equal(t, int64(16000), o.Total)

	h.Clock.Set(day.Add(17 * time.Hour))
	reason, _ := unavailable(t, campaignOrder(cust, f, uuid.NewString(), c.ID, 16000, line(f.Water, 2)))
	assert.Equal(t, "inactive", reason, "ngoài khung giờ")

	h.Clock.Set(day.Add(15 * time.Hour))
	r = s.do(http.MethodPut, "/api/seller/campaigns/"+c.ID+"/active", map[string]any{"active": false}, nil)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	reason, _ = unavailable(t, campaignOrder(cust, f, uuid.NewString(), c.ID, 16000, line(f.Water, 2)))
	assert.Equal(t, "inactive", reason, "người bán đã tắt")
}

// race gửi hai đơn cùng lúc qua một cổng xuất phát.
func race(send func(i int) resp) [2]resp {
	var gate, done sync.WaitGroup
	gate.Add(1)
	var out [2]resp
	for i := range out {
		done.Add(1)
		go func() {
			defer done.Done()
			gate.Wait()
			out[i] = send(i)
		}()
	}
	gate.Done()
	done.Wait()
	return out
}

func TestCampaignLastUseRace(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	s := h.seller()
	cust, _ := h.customer()
	for round := range 5 {
		cid := createCampaign(t, s, f, "order_discount", amount5k, []any{map[string]any{"kind": "total", "max": 1}})
		keys := [2]string{uuid.NewString(), uuid.NewString()}
		rs := race(func(i int) resp { return campaignOrder(cust, f, keys[i], cid, 25000, line(f.Tea, 2)) })
		codes := []int{rs[0].Code, rs[1].Code}
		assert.ElementsMatch(t, []int{http.StatusCreated, http.StatusConflict}, codes, "vòng %d", round)
		for _, r := range rs {
			if r.Code == http.StatusConflict {
				reason, _ := unavailable(t, r)
				assert.Equal(t, "limit_reached", reason)
			}
		}
		var n int64
		require.NoError(t, h.DB.Raw(`SELECT count(*) FROM orders WHERE campaign_id = ?`, cid).Scan(&n).Error)
		assert.Equal(t, int64(1), n, "vòng %d", round)
	}
}

func TestCampaignSameKeyRace(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	s := h.seller()
	cust, _ := h.customer()
	cid := createCampaign(t, s, f, "order_discount", amount5k, []any{map[string]any{"kind": "total", "max": 1}})
	key := uuid.NewString()
	rs := race(func(int) resp { return campaignOrder(cust, f, key, cid, 25000, line(f.Tea, 2)) })
	var ids [2]string
	for i, r := range rs {
		require.Contains(t, []int{http.StatusCreated, http.StatusOK}, r.Code, string(r.Body))
		var o orderView
		r.JSON(t, &o)
		ids[i] = o.ID
	}
	assert.Equal(t, ids[0], ids[1])
	var n int64
	require.NoError(t, h.DB.Raw(`SELECT count(*) FROM orders WHERE idempotency_key = ?`, key).Scan(&n).Error)
	assert.Equal(t, int64(1), n)
}

func TestCampaignCommissionAfterDiscount(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	s := h.seller()
	cust, _ := h.customer()
	sale := testdb.SeedSale(t, h.DB, testdb.SaleOpts{Name: "Anh Tuấn", Period: "month"})
	require.NoError(t, h.DB.Exec(`UPDATE partners SET sale_id = ?, sale_commission_rate = 0.0500 WHERE id = ?`,
		sale, f.PartnerID).Error)
	cid := createCampaign(t, s, f, "buy_get", teaBuy2Get1(f), nil)
	r := campaignOrder(cust, f, uuid.NewString(), cid, 30000, line(f.Tea, 3))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var o orderView
	r.JSON(t, &o)

	// Mã VietQR đòi đúng số khách trả sau giảm, không phải tạm tính 45.000đ.
	testdb.SetBank(t, h.DB, "970415", "0123456789", "NGUYEN VAN A")
	r = s.get("/api/seller/orders/" + o.ID + "/vietqr")
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	var qr struct {
		Amount int64 `json:"amount"`
	}
	r.JSON(t, &qr)
	assert.Equal(t, int64(30000), qr.Amount)

	require.Equal(t, http.StatusOK, transition(s, o.ID, "sent", "accepted", nil).Code)
	require.Equal(t, http.StatusOK, transition(s, o.ID, "accepted", "delivering", nil).Code)
	r = transition(s, o.ID, "delivering", "paid", map[string]any{"payment_method": "cash"})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	var paid orderView
	r.JSON(t, &paid)
	// Quán seed mặc định có hoa hồng 0.1500; hoa hồng tính trên số tiền khách trả sau giảm.
	assert.Equal(t, orders.Commission(30000, decimal.RequireFromString("0.1500")), *paid.CommissionAmount)
	// Hoa hồng sale cũng tính trên số tiền sau giảm.
	snap := snapshot(t, h, o.ID)
	require.NotNil(t, snap.SaleCommissionAmount)
	assert.Equal(t, orders.Commission(30000, decimal.RequireFromString("0.0500")), *snap.SaleCommissionAmount)
}

type quoteView struct {
	Subtotal int64 `json:"subtotal"`
	Offers   []struct {
		ID       string `json:"id"`
		Name     string `json:"name"`
		Eligible bool   `json:"eligible"`
		Reason   string `json:"reason"`
		Hint     string `json:"hint"`
		Discount int64  `json:"discount"`
		Total    int64  `json:"total"`
		Lines    []struct {
			Index    int   `json:"index"`
			Discount int64 `json:"discount"`
		} `json:"lines"`
	} `json:"offers"`
}

func TestQuoteMatchesOrder(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	s := h.seller()
	cust, _ := h.customer()
	now := time.Now().In(h.Loc)
	h.Clock.Set(time.Date(now.Year(), now.Month(), now.Day(), 10, 0, 0, 0, h.Loc))

	a := createCampaign(t, s, f, "buy_get", teaBuy2Get1(f), nil)
	bBody := campaignBody("order_discount", amount5k, f.PartnerID)
	bBody["conditions"] = []any{map[string]any{"kind": "min_subtotal", "amount": 200000}}
	r := s.post("/api/seller/campaigns", bBody)
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var b campaignView
	r.JSON(t, &b)
	cBody := campaignBody("order_discount", map[string]any{"type": "percent", "value": 10}, f.PartnerID)
	cBody["schedule"] = []map[string]any{{"days": []int{1, 2, 3, 4, 5, 6, 7}, "from": "14:00", "to": "16:00"}}
	r = s.post("/api/seller/campaigns", cBody)
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var c campaignView
	r.JSON(t, &c)

	quote := func(items ...map[string]any) resp {
		return cust.post("/api/t/"+f.Token+"/quote", map[string]any{"items": items})
	}
	var ordersBefore int64
	require.NoError(t, h.DB.Raw(`SELECT count(*) FROM orders`).Scan(&ordersBefore).Error)
	r = quote(line(f.Tea, 3))
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	var q quoteView
	r.JSON(t, &q)
	assert.Equal(t, int64(45000), q.Subtotal)
	require.Len(t, q.Offers, 3)
	byID := map[string]int{}
	for i, o := range q.Offers {
		byID[o.ID] = i
	}
	oa, ob, oc := q.Offers[byID[a]], q.Offers[byID[b.ID]], q.Offers[byID[c.ID]]
	assert.True(t, oa.Eligible)
	assert.Equal(t, int64(15000), oa.Discount)
	assert.Equal(t, int64(30000), oa.Total)
	require.Len(t, oa.Lines, 1)
	assert.Equal(t, 0, oa.Lines[0].Index)
	assert.Equal(t, int64(15000), oa.Lines[0].Discount)
	assert.False(t, ob.Eligible)
	assert.Equal(t, "not_eligible", ob.Reason)
	assert.True(t, strings.HasPrefix(ob.Hint, "Mua thêm"), ob.Hint)
	assert.Equal(t, "inactive", oc.Reason)
	var ordersAfter int64
	require.NoError(t, h.DB.Raw(`SELECT count(*) FROM orders`).Scan(&ordersAfter).Error)
	assert.Equal(t, ordersBefore, ordersAfter, "báo giá không ghi đơn")

	r = campaignOrder(cust, f, uuid.NewString(), a, oa.Total, line(f.Tea, 3))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var o orderView
	r.JSON(t, &o)
	assert.Equal(t, int64(30000), o.Total)

	for range 15 {
		require.Equal(t, http.StatusOK, quote(line(f.Tea, 1)).Code)
	}
	r = campaignOrder(cust, f, uuid.NewString(), "", nil, line(f.Water, 1))
	require.Equal(t, http.StatusCreated, r.Code, "báo giá không ăn hạn mức đặt đơn: "+string(r.Body))

	unknown := line(uuid.New(), 1)
	rq := quote(unknown)
	ro := campaignOrder(cust, f, uuid.NewString(), "", nil, unknown)
	assert.Equal(t, ro.Code, rq.Code, string(rq.Body))
	assert.Equal(t, ro.ErrCode(t), rq.ErrCode(t))
}

type discountedView struct {
	Total         int64   `json:"total"`
	Subtotal      int64   `json:"subtotal"`
	DiscountTotal int64   `json:"discount_total"`
	CampaignName  *string `json:"campaign_name"`
	Items         []struct {
		Discount int64 `json:"discount"`
	} `json:"items"`
}

func TestOrderViewsShowCampaign(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	s := h.seller()
	cust, _ := h.customer()
	sellerWS := s.ws("/ws/seller")
	h.waitSubscribed(realtime.TopicSeller, 1)
	cid := createCampaign(t, s, f, "buy_get", teaBuy2Get1(f), nil)

	r := campaignOrder(cust, f, uuid.NewString(), cid, 30000, line(f.Tea, 3))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var created orderView
	r.JSON(t, &created)

	check := func(name string, v discountedView) {
		t.Helper()
		assert.Equal(t, int64(45000), v.Subtotal, name)
		assert.Equal(t, int64(15000), v.DiscountTotal, name)
		require.NotNil(t, v.CampaignName, name)
		assert.Equal(t, "Giảm 10% đơn từ 200k", *v.CampaignName, name)
		require.NotEmpty(t, v.Items, name)
		assert.Equal(t, int64(15000), v.Items[0].Discount, name)
	}
	var v discountedView
	r = cust.get("/api/orders/" + created.ID)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &v)
	check("khách", v)
	r = s.get("/api/seller/orders/" + created.ID)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &v)
	check("người bán", v)
	msg := next(t, sellerWS, realtime.TypeOrderCreated)
	require.NoError(t, json.Unmarshal(msg.Data, &v))
	check("order.created", v)

	var payloadDiscount string
	require.NoError(t, h.DB.Raw(`SELECT payload->>'discount_total' FROM notification_outbox WHERE order_id = ? LIMIT 1`,
		created.ID).Scan(&payloadDiscount).Error)
	assert.Equal(t, "15000", payloadDiscount)

	r = campaignOrder(cust, f, uuid.NewString(), "", nil, line(f.Water, 1))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var plain discountedView
	r.JSON(t, &plain)
	assert.Zero(t, plain.DiscountTotal)
	assert.Nil(t, plain.CampaignName)
	assert.Equal(t, plain.Total, plain.Subtotal)
	assert.Contains(t, string(r.Body), `"campaign_name":null`)
}
