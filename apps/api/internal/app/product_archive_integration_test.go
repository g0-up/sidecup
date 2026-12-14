//go:build integration

package app_test

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"sidecup/api/internal/platform/db/testdb"
	"sidecup/api/internal/platform/realtime"
)

func sellerProductIDs(t *testing.T, s *client) []string {
	t.Helper()
	var list struct {
		Products []productView `json:"products"`
	}
	r := s.get("/api/seller/products")
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &list)
	ids := make([]string, len(list.Products))
	for i, p := range list.Products {
		ids[i] = p.ID
	}
	return ids
}

func TestArchiveProduct(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()
	teaPath := "/api/seller/products/" + f.Tea.String()
	cat := testdb.SeedCategory(t, h.DB, "Trà", 1)
	testdb.TagProduct(t, h.DB, f.Tea, cat)
	testdb.SetMenuPrice(t, h.DB, f.MenuID, f.Tea, "cold", 12000)
	cust, _ := h.customer()
	teaLine := map[string]any{"product_id": f.Tea, "temperature": "cold", "qty": 1}

	// Đơn đặt trước khi xoá món phải giữ nguyên tên và giá.
	r, orderID := cust.placeOrder(f.Token, orderBody(teaLine))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))

	r = s.do(http.MethodDelete, teaPath, nil, nil)
	require.Equal(t, http.StatusNoContent, r.Code, string(r.Body))

	assert.NotContains(t, sellerProductIDs(t, s), f.Tea.String(), "món đã xoá không còn ở Bảng giá")
	assert.Contains(t, sellerProductIDs(t, s), f.Water.String())

	var page struct {
		Products []productView `json:"products"`
	}
	cust.get("/api/t/"+f.Token).JSON(t, &page)
	for _, p := range page.Products {
		assert.NotEqual(t, f.Tea.String(), p.ID, "khách không còn thấy món đã xoá")
	}
	r, _ = cust.placeOrder(f.Token, orderBody(teaLine))
	require.Equal(t, http.StatusConflict, r.Code, string(r.Body))
	assert.Contains(t, string(r.Body), "PRODUCT_UNAVAILABLE")

	var d menuDetail
	s.get("/api/seller/menus/"+f.MenuID.String()).JSON(t, &d)
	for _, it := range d.Items {
		assert.NotEqual(t, f.Tea.String(), it.ProductID, "món đã xoá bị bỏ khỏi menu")
	}
	r = s.put("/api/seller/menus/"+f.MenuID.String(), map[string]any{"name": "Menu thử", "items": []any{item(f.Tea, nil)}})
	require.Equal(t, http.StatusUnprocessableEntity, r.Code, string(r.Body))
	assert.Contains(t, fieldErr(t, r), "items", "không thêm lại được món đã xoá vào menu")

	var cats struct {
		Categories []categoryView `json:"categories"`
	}
	s.get("/api/seller/categories").JSON(t, &cats)
	require.Len(t, cats.Categories, 1)
	assert.Equal(t, 0, cats.Categories[0].ProductCount, "số món của danh mục không đếm món đã xoá")

	var o struct {
		Items []struct {
			Name      string `json:"name"`
			UnitPrice int64  `json:"unit_price"`
		} `json:"items"`
	}
	r = s.get("/api/seller/orders/" + orderID)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &o)
	require.Len(t, o.Items, 1)
	assert.Equal(t, "Trà đá", o.Items[0].Name)
	assert.Equal(t, int64(12000), o.Items[0].UnitPrice)

	// Món đã xoá coi như không tồn tại với mọi route của món.
	for _, r := range []resp{
		s.do(http.MethodDelete, teaPath, nil, nil),
		s.put(teaPath, map[string]any{"name": "Trà đá"}),
		s.put(variantPath(f.Tea, "hot"), map[string]any{"volume_ml": 360, "price": 12000}),
		s.do(http.MethodPatch, variantPath(f.Tea, "cold")+"/availability", map[string]bool{"available": true}, nil),
		s.do(http.MethodDelete, variantPath(f.Tea, "cold"), nil, nil),
	} {
		assert.Equal(t, http.StatusNotFound, r.Code, string(r.Body))
		assert.Contains(t, string(r.Body), "PRODUCT_NOT_FOUND")
	}

	var archived, variants, links int64
	require.NoError(t, h.DB.Raw(`SELECT count(*) FROM products WHERE id = ? AND archived_at IS NOT NULL`, f.Tea).Scan(&archived).Error)
	require.NoError(t, h.DB.Raw(`SELECT count(*) FROM product_variants WHERE product_id = ?`, f.Tea).Scan(&variants).Error)
	require.NoError(t, h.DB.Raw(`SELECT count(*) FROM menu_items WHERE product_id = ?`, f.Tea).Scan(&links).Error)
	assert.Equal(t, int64(1), archived, "dòng món được giữ lại với archived_at")
	assert.Equal(t, int64(1), variants, "các loại của món được giữ lại")
	assert.Zero(t, links)
}

func TestArchiveProductBroadcastsMenuUpdate(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()

	_, cid := h.customer()
	ws := h.client(nil).ws("/ws/customer?client_id=" + cid + "&token=" + f.Token)
	h.waitSubscribed(realtime.TopicMenu(f.Token), 1)

	require.Equal(t, http.StatusNoContent, s.do(http.MethodDelete, "/api/seller/products/"+f.Tea.String(), nil, nil).Code)
	var data struct {
		Products []productView `json:"products"`
	}
	require.NoError(t, json.Unmarshal(next(t, ws, realtime.TypeMenuUpdated).Data, &data))
	for _, p := range data.Products {
		assert.NotEqual(t, f.Tea.String(), p.ID)
	}
	assert.NotEmpty(t, data.Products)
}
