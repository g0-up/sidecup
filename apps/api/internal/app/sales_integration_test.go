//go:build integration

package app_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"sidecup/api/internal/platform/db/testdb"
)

type saleView struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	PayoutPeriod string `json:"payout_period"`
	Active       bool   `json:"active"`
	Partners     []struct {
		ID                 string  `json:"id"`
		Name               string  `json:"name"`
		Active             bool    `json:"active"`
		SaleCommissionRate float64 `json:"sale_commission_rate"`
	} `json:"partners"`
}

type partnerSaleView struct {
	ID                 string   `json:"id"`
	Active             bool     `json:"active"`
	SaleID             *string  `json:"sale_id"`
	SaleCommissionRate *float64 `json:"sale_commission_rate"`
	SaleName           *string  `json:"sale_name"`
	SaleActive         *bool    `json:"sale_active"`
}

// fieldErrors trả lỗi theo trường của một phản hồi 422.
func fieldErrors(t *testing.T, r resp) map[string]string {
	t.Helper()
	require.Equal(t, http.StatusUnprocessableEntity, r.Code, string(r.Body))
	var e struct {
		Error struct {
			Details struct {
				Fields map[string]string `json:"fields"`
			} `json:"details"`
		} `json:"error"`
	}
	r.JSON(t, &e)
	return e.Error.Details.Fields
}

func partnerBody(name string, menuID uuid.UUID) map[string]any {
	return map[string]any{
		"name": name, "commission_rate": 0.15, "payout_period": "month", "menu_id": menuID,
		"open_hours": []map[string]any{{"days": []int{1, 2, 3, 4, 5}, "from": "11:00", "to": "13:30"}},
	}
}

func TestSalesCRUD(t *testing.T) {
	h := newHarness(t)
	s := h.seller()

	r := s.post("/api/seller/sales", map[string]any{"name": "  Anh Tuấn ", "payout_period": "week"})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var tuan saleView
	r.JSON(t, &tuan)
	assert.Equal(t, "Anh Tuấn", tuan.Name)
	assert.Equal(t, "week", tuan.PayoutPeriod)
	assert.True(t, tuan.Active)
	assert.NotNil(t, tuan.Partners)

	r = s.post("/api/seller/sales", map[string]any{"name": "anh tuấn", "payout_period": "month"})
	assert.Equal(t, "Đã có sale tên này", fieldErrors(t, r)["name"])
	r = s.post("/api/seller/sales", map[string]any{"name": "   ", "payout_period": "month"})
	assert.Equal(t, "Không được để trống", fieldErrors(t, r)["name"])
	r = s.post("/api/seller/sales", map[string]any{"name": strings.Repeat("ạ", 101), "payout_period": "month"})
	assert.Contains(t, fieldErrors(t, r), "name")
	r = s.post("/api/seller/sales", map[string]any{"name": "Chị Lan", "payout_period": "day"})
	assert.Contains(t, fieldErrors(t, r), "payout_period")

	r = s.post("/api/seller/sales", map[string]any{"name": "Chị Lan", "payout_period": "month"})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var lan saleView
	r.JSON(t, &lan)

	r = s.put("/api/seller/sales/"+lan.ID, map[string]any{"name": "ANH TUẤN", "payout_period": "month"})
	assert.Equal(t, "Đã có sale tên này", fieldErrors(t, r)["name"])

	r = s.put("/api/seller/sales/"+tuan.ID, map[string]any{"name": "Anh Tuấn", "payout_period": "month", "active": false})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &tuan)
	assert.False(t, tuan.Active)
	assert.Equal(t, "month", tuan.PayoutPeriod)

	r = s.get("/api/seller/sales")
	require.Equal(t, http.StatusOK, r.Code)
	var list struct {
		Sales []saleView `json:"sales"`
	}
	r.JSON(t, &list)
	require.Len(t, list.Sales, 2)
	assert.Equal(t, "Chị Lan", list.Sales[0].Name, "sale đang hoạt động đứng trước")

	r = s.get("/api/seller/sales/" + uuid.NewString())
	assert.Equal(t, http.StatusNotFound, r.Code)
	assert.Equal(t, "SALE_NOT_FOUND", r.ErrCode(t))
	r = s.get("/api/seller/sales/not-a-uuid")
	assert.Equal(t, http.StatusNotFound, r.Code)
}

func TestPartnerSaleAssignment(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	menu := testdb.SeedMenu(t, h.DB, "Menu chung")
	tuan := testdb.SeedSale(t, h.DB, testdb.SaleOpts{Name: "Anh Tuấn"})
	off := testdb.SeedSale(t, h.DB, testdb.SaleOpts{Name: "Chị Lan", Inactive: true})

	may := partnerBody("Quán Mây", menu)
	may["sale_id"] = tuan
	r := s.post("/api/seller/partners", may)
	assert.Equal(t, "Nhập % cho sale", fieldErrors(t, r)["sale_commission_rate"])

	delete(may, "sale_id")
	may["sale_commission_rate"] = 0.05
	r = s.post("/api/seller/partners", may)
	assert.Equal(t, "Chọn sale", fieldErrors(t, r)["sale_id"])

	may["sale_id"] = tuan
	may["sale_commission_rate"] = 0.05001
	r = s.post("/api/seller/partners", may)
	assert.Contains(t, fieldErrors(t, r)["sale_commission_rate"], "4 chữ số thập phân")
	may["sale_commission_rate"] = 1.5
	r = s.post("/api/seller/partners", may)
	assert.Contains(t, fieldErrors(t, r), "sale_commission_rate")

	may["sale_id"] = uuid.New()
	may["sale_commission_rate"] = 0.05
	r = s.post("/api/seller/partners", may)
	assert.Equal(t, "Sale không tồn tại", fieldErrors(t, r)["sale_id"])

	may["sale_id"] = off
	r = s.post("/api/seller/partners", may)
	assert.Equal(t, "Sale đã tắt, chọn sale khác", fieldErrors(t, r)["sale_id"])

	may["sale_id"] = tuan
	may["active"] = false
	r = s.post("/api/seller/partners", may)
	assert.Contains(t, fieldErrors(t, r)["sale_id"], "Quán đã ngừng hợp tác")

	may["active"] = true
	r = s.post("/api/seller/partners", may)
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var pm partnerSaleView
	r.JSON(t, &pm)
	require.NotNil(t, pm.SaleID)
	assert.Equal(t, tuan.String(), *pm.SaleID)
	assert.Equal(t, 0.05, *pm.SaleCommissionRate)
	assert.Equal(t, "Anh Tuấn", *pm.SaleName)
	assert.True(t, *pm.SaleActive)

	gio := partnerBody("Quán Gió", menu)
	gio["sale_id"], gio["sale_commission_rate"] = tuan, 0.08
	r = s.post("/api/seller/partners", gio)
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var pg partnerSaleView
	r.JSON(t, &pg)

	r = s.get("/api/seller/sales/" + tuan.String())
	require.Equal(t, http.StatusOK, r.Code)
	var sv saleView
	r.JSON(t, &sv)
	require.Len(t, sv.Partners, 2, "một sale có thể có tỷ lệ khác nhau ở từng quán")
	assert.Equal(t, "Quán Gió", sv.Partners[0].Name)
	assert.Equal(t, 0.08, sv.Partners[0].SaleCommissionRate)
	assert.Equal(t, 0.05, sv.Partners[1].SaleCommissionRate)

	r = s.get("/api/seller/partners")
	require.Equal(t, http.StatusOK, r.Code)
	assert.Contains(t, string(r.Body), `"sale_name":"Anh Tuấn"`)

	// Quán gán cho sale đang hoạt động không được ngừng hợp tác.
	may["active"] = false
	r = s.put("/api/seller/partners/"+pm.ID, may)
	assert.Equal(t, "Quán đang gán cho sale Anh Tuấn. Tắt sale hoặc bỏ chọn sale trước khi ngừng hợp tác.",
		fieldErrors(t, r)["active"])

	// Bỏ sale trong cùng lần lưu thì được; sale và quán còn lại của sale không đổi.
	may["sale_id"], may["sale_commission_rate"] = nil, nil
	r = s.put("/api/seller/partners/"+pm.ID, may)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &pm)
	assert.False(t, pm.Active)
	assert.Nil(t, pm.SaleID)
	assert.Nil(t, pm.SaleCommissionRate)
	r = s.get("/api/seller/sales/" + tuan.String())
	r.JSON(t, &sv)
	assert.True(t, sv.Active)
	require.Len(t, sv.Partners, 1)
	assert.Equal(t, pg.ID, sv.Partners[0].ID)
	assert.True(t, sv.Partners[0].Active)

	// Quán đã ngừng hợp tác không nhận sale mới.
	may["sale_id"], may["sale_commission_rate"] = tuan, 0.05
	r = s.put("/api/seller/partners/"+pm.ID, may)
	assert.Contains(t, fieldErrors(t, r)["sale_id"], "Quán đã ngừng hợp tác")

	// Tắt sale trước thì quán được ngừng hợp tác và giữ liên kết.
	r = s.put("/api/seller/sales/"+tuan.String(), map[string]any{"name": "Anh Tuấn", "payout_period": "month", "active": false})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	gio["active"] = false
	r = s.put("/api/seller/partners/"+pg.ID, gio)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &pg)
	assert.False(t, pg.Active)
	require.NotNil(t, pg.SaleActive)
	assert.False(t, *pg.SaleActive)

	// Sửa quán đã ngừng mà vẫn giữ sale đã tắt thì được.
	gio["name"] = "Quán Gió Mới"
	r = s.put("/api/seller/partners/"+pg.ID, gio)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))

	// Quán đang hợp tác giữ sale đã tắt khi sửa trường khác: được; gán mới sale đã tắt: không.
	gio["active"] = true
	r = s.put("/api/seller/partners/"+pg.ID, gio)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	may["active"] = true
	r = s.put("/api/seller/partners/"+pm.ID, may)
	assert.Equal(t, "Sale đã tắt, chọn sale khác", fieldErrors(t, r)["sale_id"])
}
