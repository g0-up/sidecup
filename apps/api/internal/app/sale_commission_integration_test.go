//go:build integration

package app_test

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"sidecup/api/internal/platform/db/testdb"
)

type saleReport struct {
	Rows []struct {
		SaleID           string `json:"sale_id"`
		SaleName         string `json:"sale_name"`
		PayoutPeriod     string `json:"payout_period"`
		Active           bool   `json:"active"`
		From             string `json:"from"`
		To               string `json:"to"`
		PaidCount        int64  `json:"paid_count"`
		Revenue          int64  `json:"revenue"`
		Commission       int64  `json:"commission"`
		AdjustmentsTotal int64  `json:"adjustments_total"`
		AdjustmentsCount int64  `json:"adjustments_count"`
		Net              int64  `json:"net"`
		Partners         []struct {
			PartnerID   string   `json:"partner_id"`
			PartnerName string   `json:"partner_name"`
			CurrentRate *float64 `json:"current_rate"`
			Assigned    bool     `json:"assigned"`
			PaidCount   int64    `json:"paid_count"`
			Revenue     int64    `json:"revenue"`
			Commission  int64    `json:"commission"`
		} `json:"partners"`
	} `json:"rows"`
	Total struct {
		PaidCount        int64 `json:"paid_count"`
		Revenue          int64 `json:"revenue"`
		Commission       int64 `json:"commission"`
		AdjustmentsTotal int64 `json:"adjustments_total"`
		Net              int64 `json:"net"`
	} `json:"total"`
}

type saleSnapshot struct {
	CommissionAmount     int64
	SaleID               *uuid.UUID
	SaleCommissionRate   *string
	SaleCommissionAmount *int64
}

// payOrder đặt một đơn một món qua QR rồi chuyển tới `paid`; trả id và mã đơn.
func payOrder(t *testing.T, h *harness, s *client, token string, product uuid.UUID) (string, string) {
	t.Helper()
	cust, _ := h.customer()
	r, id := cust.placeOrder(token, orderBody(line(product, 1)))
	var o orderView
	r.JSON(t, &o)
	transition(s, id, "sent", "accepted", nil)
	transition(s, id, "accepted", "delivering", nil)
	require.Equal(t, http.StatusOK, transition(s, id, "delivering", "paid", map[string]any{"payment_method": "cash"}).Code)
	return id, o.Code
}

func snapshot(t *testing.T, h *harness, id string) saleSnapshot {
	t.Helper()
	var snap saleSnapshot
	require.NoError(t, h.DB.Raw(`SELECT commission_amount, sale_id, sale_commission_rate::text AS sale_commission_rate,
		sale_commission_amount FROM orders WHERE id = ?`, id).Scan(&snap).Error)
	return snap
}

func TestSaleCommissionSnapshotReportAndAdjustments(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	coffee := testdb.SeedProduct(t, h.DB, testdb.ProductOpts{Name: "Cà phê", Variants: []testdb.VariantOpts{{Price: 33333}}})
	tuan := testdb.SeedSale(t, h.DB, testdb.SaleOpts{Name: "Anh Tuấn", Period: "month"})
	lan := testdb.SeedSale(t, h.DB, testdb.SaleOpts{Name: "Chị Lan", Period: "week"})
	off := testdb.SeedSale(t, h.DB, testdb.SaleOpts{Name: "Cô Ba", Inactive: true})

	cafe := func(name string, sale *uuid.UUID, rate string) (uuid.UUID, string) {
		id := testdb.SeedPartner(t, h.DB, testdb.PartnerOpts{Name: name, SaleID: sale, SaleRate: rate})
		testdb.ShowProduct(t, h.DB, id, coffee)
		return id, testdb.SeedQR(t, h.DB, id, strings.ToUpper(uuid.NewString()[:10]), "Bàn 1")
	}
	may, mayQR := cafe("Quán Mây", &tuan, "0.0500")
	_, plainQR := cafe("Quán Không Sale", nil, "")
	_, offQR := cafe("Quán Sale Tắt", &off, "0.1000")

	// Sale đang hoạt động: ghi cứng hoa hồng sale cạnh hoa hồng quán, cùng cách làm tròn.
	first, firstCode := payOrder(t, h, s, mayQR, coffee)
	snap := snapshot(t, h, first)
	assert.Equal(t, int64(5000), snap.CommissionAmount, "33.333 × 15% = 4.999,95")
	require.NotNil(t, snap.SaleID)
	assert.Equal(t, tuan, *snap.SaleID)
	assert.Equal(t, "0.0500", *snap.SaleCommissionRate)
	assert.Equal(t, int64(1667), *snap.SaleCommissionAmount, "33.333 × 5% = 1.666,65")

	// Quán không có sale, quán có sale đã tắt: không ghi hoa hồng sale.
	for _, qr := range []string{plainQR, offQR} {
		id, _ := payOrder(t, h, s, qr, coffee)
		snap := snapshot(t, h, id)
		assert.Nil(t, snap.SaleID)
		assert.Nil(t, snap.SaleCommissionRate)
		assert.Nil(t, snap.SaleCommissionAmount)
		assert.Equal(t, int64(5000), snap.CommissionAmount)
	}

	// Đổi tỷ lệ rồi chuyển quán sang sale khác: đơn đã thu giữ sale và tỷ lệ cũ.
	require.NoError(t, h.DB.Exec(`UPDATE partners SET sale_commission_rate = 0.1 WHERE id = ?`, may).Error)
	require.NoError(t, h.DB.Exec(`UPDATE partners SET sale_id = ?, sale_commission_rate = 0.08 WHERE id = ?`, lan, may).Error)
	second, secondCode := payOrder(t, h, s, mayQR, coffee)
	snap = snapshot(t, h, first)
	assert.Equal(t, tuan, *snap.SaleID)
	assert.Equal(t, int64(1667), *snap.SaleCommissionAmount)
	snap = snapshot(t, h, second)
	assert.Equal(t, lan, *snap.SaleID)
	assert.Equal(t, int64(2667), *snap.SaleCommissionAmount, "33.333 × 8% = 2.666,64")

	// Điều chỉnh cho sale: mã đơn phải là đơn đã tính cho đúng sale đó.
	r := s.post("/api/seller/adjustments", map[string]any{"sale_id": tuan, "amount": -500, "reason": "Trả trước", "order_code": secondCode})
	assert.Equal(t, "Đơn này không tính hoa hồng cho sale này", fieldErrors(t, r)["order_code"])
	r = s.post("/api/seller/adjustments", map[string]any{"sale_id": tuan, "partner_id": may, "amount": -500, "reason": "x"})
	assert.Equal(t, "Chọn quán hoặc sale", fieldErrors(t, r)["partner_id"])
	r = s.post("/api/seller/adjustments", map[string]any{"amount": -500, "reason": "x"})
	assert.Equal(t, "Chọn quán hoặc sale", fieldErrors(t, r)["partner_id"])
	r = s.post("/api/seller/adjustments", map[string]any{"sale_id": uuid.New(), "amount": -500, "reason": "x"})
	assert.Equal(t, http.StatusNotFound, r.Code)
	r = s.post("/api/seller/adjustments", map[string]any{"sale_id": tuan, "amount": -500, "reason": "Trả trước", "order_code": firstCode})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	adj := r.Map(t)
	assert.Equal(t, "Anh Tuấn", adj["sale_name"])
	assert.Nil(t, adj["partner_id"])
	assert.Equal(t, firstCode, adj["order_code"])
	// Sale đã tắt vẫn nhận điều chỉnh (chốt khoản trả cuối).
	r = s.post("/api/seller/adjustments", map[string]any{"sale_id": off, "amount": 300, "reason": "Chốt"})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	r = s.post("/api/seller/adjustments", map[string]any{"partner_id": may, "amount": 1000, "reason": "Bù ly vỡ"})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))

	// Báo cáo theo sale: đơn cũ vẫn tính cho Anh Tuấn; quán đã chuyển đi có assigned=false.
	var rep saleReport
	r = s.get("/api/seller/reports/sale-commission?sale_id=" + tuan.String())
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &rep)
	require.Len(t, rep.Rows, 1)
	row := rep.Rows[0]
	assert.Equal(t, int64(1), row.PaidCount)
	assert.Equal(t, int64(33333), row.Revenue)
	assert.Equal(t, int64(1667), row.Commission)
	assert.Equal(t, int64(-500), row.AdjustmentsTotal)
	assert.Equal(t, int64(1167), row.Net)
	assert.True(t, strings.HasSuffix(row.From, "-01"), "sale trả theo tháng")
	require.Len(t, row.Partners, 1)
	assert.Equal(t, "Quán Mây", row.Partners[0].PartnerName)
	assert.False(t, row.Partners[0].Assigned)
	assert.Nil(t, row.Partners[0].CurrentRate)
	assert.Equal(t, int64(1667), row.Partners[0].Commission)

	r = s.get("/api/seller/reports/sale-commission?sale_id=" + lan.String())
	r.JSON(t, &rep)
	require.Len(t, rep.Rows, 1)
	row = rep.Rows[0]
	assert.Equal(t, "week", row.PayoutPeriod)
	assert.Equal(t, int64(2667), row.Commission)
	require.Len(t, row.Partners, 1)
	assert.True(t, row.Partners[0].Assigned)
	assert.Equal(t, 0.08, *row.Partners[0].CurrentRate)

	// Tất cả sale: sale đã tắt có điều chỉnh vẫn hiện; tổng = SUM hoa hồng sale + điều chỉnh.
	r = s.get("/api/seller/reports/sale-commission")
	r.JSON(t, &rep)
	require.Len(t, rep.Rows, 3)
	assert.Equal(t, []string{"Anh Tuấn", "Chị Lan", "Cô Ba"}, []string{rep.Rows[0].SaleName, rep.Rows[1].SaleName, rep.Rows[2].SaleName})
	require.Len(t, rep.Rows[2].Partners, 1, "quán đang gán vẫn hiện dù chưa có đơn tính cho sale")
	assert.Equal(t, int64(0), rep.Rows[2].Partners[0].PaidCount)
	var sum int64
	require.NoError(t, h.DB.Raw(`SELECT COALESCE(sum(sale_commission_amount), 0) + (SELECT COALESCE(sum(amount), 0) FROM adjustments
		WHERE sale_id IS NOT NULL) FROM orders`).Row().Scan(&sum))
	assert.Equal(t, sum, rep.Total.Net)
	assert.Equal(t, int64(1667+2667-500+300), rep.Total.Net)

	today := h.Clock.Now().Format(time.DateOnly)
	r = s.get("/api/seller/reports/sale-commission?from=" + today + "&to=" + today)
	r.JSON(t, &rep)
	assert.Equal(t, sum, rep.Total.Net)
	assert.Equal(t, today, rep.Rows[0].From)

	// Không còn gì trong kỳ trước: sale đã tắt bị ẩn, sale đang hoạt động vẫn hiện số 0.
	r = s.get("/api/seller/reports/sale-commission?period=previous")
	r.JSON(t, &rep)
	require.Len(t, rep.Rows, 2)
	assert.Equal(t, int64(0), rep.Total.Net)

	r = s.get("/api/seller/reports/sale-commission?sale_id=" + uuid.NewString())
	assert.Equal(t, http.StatusNotFound, r.Code)
	assert.Equal(t, "SALE_NOT_FOUND", r.ErrCode(t))

	// Báo cáo theo quán không lẫn điều chỉnh của sale.
	var cafeRep struct {
		Rows []struct {
			AdjustmentsTotal int64 `json:"adjustments_total"`
			AdjustmentsCount int64 `json:"adjustments_count"`
		} `json:"rows"`
	}
	r = s.get("/api/seller/reports/commission?partner_id=" + may.String())
	r.JSON(t, &cafeRep)
	require.Len(t, cafeRep.Rows, 1)
	assert.Equal(t, int64(1000), cafeRep.Rows[0].AdjustmentsTotal)
	assert.Equal(t, int64(1), cafeRep.Rows[0].AdjustmentsCount)

	// Danh sách điều chỉnh lọc theo sale và kỳ của sale.
	var list struct {
		Adjustments []map[string]any `json:"adjustments"`
	}
	r = s.get("/api/seller/adjustments?sale_id=" + tuan.String() + "&period=current")
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &list)
	require.Len(t, list.Adjustments, 1)
	assert.Equal(t, "Anh Tuấn", list.Adjustments[0]["sale_name"])
	assert.Nil(t, list.Adjustments[0]["partner_name"])

	s.get("/api/seller/adjustments").JSON(t, &list)
	assert.Len(t, list.Adjustments, 3, "không lọc: cả điều chỉnh quán và sale")
	s.get("/api/seller/adjustments?partner_id="+may.String()).JSON(t, &list)
	require.Len(t, list.Adjustments, 1)
	assert.Equal(t, "Quán Mây", list.Adjustments[0]["partner_name"])

	r = s.get("/api/seller/adjustments?period=current")
	assert.Contains(t, fieldErrors(t, r), "partner_id")
	r = s.get("/api/seller/adjustments?sale_id=nope")
	assert.Contains(t, fieldErrors(t, r), "sale_id")
}
