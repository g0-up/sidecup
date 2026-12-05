//go:build integration

package app_test

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"sidecup/api/internal/platform/db/testdb"
	"sidecup/api/internal/platform/realtime"
)

type categoryView struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Sort         int    `json:"sort"`
	ProductCount int    `json:"product_count"`
}

type productView struct {
	ID          string   `json:"id"`
	HasIce      bool     `json:"has_ice"`
	Temperature string   `json:"temperature"`
	VolumeML    *int     `json:"volume_ml"`
	CategoryIDs []string `json:"category_ids"`
}

func ml(v int) *int { return &v }

func TestCategoriesCRUD(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()

	_, cid := h.customer()
	menuWS := h.client(nil).ws("/ws/customer?client_id=" + cid + "&token=" + f.Token)
	h.waitSubscribed(realtime.TopicMenu(f.Token), 1)

	r := s.post("/api/seller/categories", map[string]any{"name": "  Cacao  ", "sort": 2})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var cacao categoryView
	r.JSON(t, &cacao)
	assert.Equal(t, "Cacao", cacao.Name)
	assert.Equal(t, 2, cacao.Sort)
	next(t, menuWS, realtime.TypeMenuUpdated)

	r = s.post("/api/seller/categories", map[string]any{"name": "cacao"})
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Equal(t, "Đã có danh mục tên này", fieldErr(t, r)["name"])
	r = s.post("/api/seller/categories", map[string]any{"name": "   "})
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Contains(t, fieldErr(t, r), "name")
	r = s.post("/api/seller/categories", map[string]any{"name": "Trà", "sort": 10001})
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Contains(t, fieldErr(t, r), "sort")
	r = s.post("/api/seller/categories", map[string]any{"name": strings.Repeat("đ", 51)})
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Equal(t, "Tối đa 50 ký tự", fieldErr(t, r)["name"], "đếm ký tự, không đếm byte")

	r = s.post("/api/seller/categories", map[string]any{"name": "Trà", "sort": 1})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var tea categoryView
	r.JSON(t, &tea)
	testdb.TagProduct(t, h.DB, f.Tea, uuid.MustParse(cacao.ID))

	var list struct {
		Categories []categoryView `json:"categories"`
	}
	s.get("/api/seller/categories").JSON(t, &list)
	require.Len(t, list.Categories, 2)
	assert.Equal(t, "Trà", list.Categories[0].Name, "sắp theo thứ tự rồi tên")
	assert.Equal(t, 1, list.Categories[1].ProductCount)

	r = s.put("/api/seller/categories/"+tea.ID, map[string]any{"name": "CACAO", "sort": 0})
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Equal(t, "Đã có danh mục tên này", fieldErr(t, r)["name"])
	r = s.put("/api/seller/categories/"+tea.ID, map[string]any{"name": "Trà sữa", "sort": 5})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &tea)
	assert.Equal(t, "Trà sữa", tea.Name)
	assert.Equal(t, 5, tea.Sort)
	r = s.put("/api/seller/categories/"+uuid.NewString(), map[string]any{"name": "X"})
	assert.Equal(t, http.StatusNotFound, r.Code)
	assert.Equal(t, "CATEGORY_NOT_FOUND", r.ErrCode(t))

	r = s.do(http.MethodDelete, "/api/seller/categories/"+cacao.ID, nil, nil)
	require.Equal(t, http.StatusNoContent, r.Code)
	next(t, menuWS, realtime.TypeMenuUpdated)
	var n int64
	h.DB.Table("products").Where("id = ?", f.Tea).Count(&n)
	assert.Equal(t, int64(1), n, "xoá danh mục không xoá món")
	var p productView
	var products struct {
		Products []productView `json:"products"`
	}
	s.get("/api/seller/products").JSON(t, &products)
	for _, it := range products.Products {
		if it.ID == f.Tea.String() {
			p = it
		}
	}
	assert.Equal(t, []string{}, p.CategoryIDs)
	r = s.do(http.MethodDelete, "/api/seller/categories/"+cacao.ID, nil, nil)
	assert.Equal(t, http.StatusNotFound, r.Code)

	full := strings.Repeat("đ", 50)
	r = s.put("/api/seller/categories/"+tea.ID, map[string]any{"name": "  " + full + "  ", "sort": 5})
	require.Equal(t, http.StatusOK, r.Code, "khoảng trắng hai đầu không tính vào 50 ký tự: %s", r.Body)
	r.JSON(t, &tea)
	assert.Equal(t, full, tea.Name)
}

func TestProductTemperatureVolumeAndCategories(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	teaCat := testdb.SeedCategory(t, h.DB, "Trà", 1)
	newCat := testdb.SeedCategory(t, h.DB, "Món mới", 0)

	r := s.post("/api/seller/products", map[string]any{
		"name": "Cacao bạc hà", "price": 25000, "has_ice": true, "temperature": "hot", "volume_ml": 360,
		"category_ids": []any{teaCat, newCat, teaCat},
	})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var p productView
	r.JSON(t, &p)
	assert.Equal(t, "hot", p.Temperature)
	assert.Equal(t, ml(360), p.VolumeML)
	assert.False(t, p.HasIce, "món nóng luôn lưu không có đá")
	assert.Equal(t, []string{newCat.String(), teaCat.String()}, p.CategoryIDs, "theo thứ tự danh mục, bỏ trùng")

	r = s.post("/api/seller/products", map[string]any{"name": "Trà đá", "price": 5000, "has_ice": true})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var cold productView
	r.JSON(t, &cold)
	assert.Equal(t, "cold", cold.Temperature, "mặc định là món lạnh")
	assert.Nil(t, cold.VolumeML)
	assert.True(t, cold.HasIce)
	assert.Equal(t, []string{}, cold.CategoryIDs)
	assert.Contains(t, string(r.Body), `"volume_ml":null`)

	for _, bad := range []any{0, 5001, 1.5, "360"} {
		r = s.post("/api/seller/products", map[string]any{"name": "Sai", "price": 1, "volume_ml": bad})
		assert.Equal(t, http.StatusUnprocessableEntity, r.Code, "volume_ml=%v", bad)
		assert.Contains(t, fieldErr(t, r), "volume_ml", "volume_ml=%v", bad)
	}
	r = s.post("/api/seller/products", map[string]any{"name": "Sai", "price": 1, "temperature": "warm"})
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Equal(t, "Loại món không hợp lệ", fieldErr(t, r)["temperature"])
	r = s.post("/api/seller/products", map[string]any{"name": "Sai", "price": 1, "category_ids": []string{uuid.NewString()}})
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Equal(t, "Có danh mục không tồn tại", fieldErr(t, r)["category_ids"])
	var n int64
	h.DB.Table("products").Where("name = ?", "Sai").Count(&n)
	assert.Zero(t, n)

	r = s.put("/api/seller/products/"+p.ID, map[string]any{"name": "Cacao bạc hà", "price": 25000, "temperature": "cold", "has_ice": true})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &p)
	assert.Equal(t, "cold", p.Temperature)
	assert.Nil(t, p.VolumeML, "không gửi volume_ml thì bỏ dung tích")
	assert.True(t, p.HasIce)
	assert.Equal(t, []string{newCat.String(), teaCat.String()}, p.CategoryIDs, "không gửi category_ids thì giữ nguyên")

	r = s.put("/api/seller/products/"+p.ID, map[string]any{"name": "Cacao bạc hà", "price": 25000, "category_ids": []any{teaCat}})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &p)
	assert.Equal(t, []string{teaCat.String()}, p.CategoryIDs)
	r = s.put("/api/seller/products/"+p.ID, map[string]any{"name": "Cacao bạc hà", "price": 25000, "category_ids": []any{}})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &p)
	assert.Equal(t, []string{}, p.CategoryIDs)
}

func TestCustomerMenuCategoriesAndBadge(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()
	teaCat := testdb.SeedCategory(t, h.DB, "Trà", 1)
	newCat := testdb.SeedCategory(t, h.DB, "món mới", 0)
	offOnly := testdb.SeedCategory(t, h.DB, "Bia rượu", -5)
	testdb.SeedCategory(t, h.DB, "Trống", -10)
	testdb.TagProduct(t, h.DB, f.Tea, teaCat)
	testdb.TagProduct(t, h.DB, f.Tea, newCat)
	testdb.TagProduct(t, h.DB, f.OffMenu, offOnly)
	hot := testdb.SeedProduct(t, h.DB, testdb.ProductOpts{Name: "Cacao", Price: 25000, Hot: true, VolumeML: ml(360), Sort: 0})
	testdb.ShowProduct(t, h.DB, f.PartnerID, hot)

	type page struct {
		Products []struct {
			ID          string   `json:"id"`
			HasIce      bool     `json:"has_ice"`
			Temperature string   `json:"temperature"`
			VolumeML    *int     `json:"volume_ml"`
			CategoryIDs []string `json:"category_ids"`
		} `json:"products"`
		Categories []struct {
			ID   string `json:"id"`
			Name string `json:"name"`
		} `json:"categories"`
	}
	cust, cid := h.customer()
	var v page
	cust.get("/api/t/"+f.Token).JSON(t, &v)
	require.Len(t, v.Products, 3)
	assert.Equal(t, hot.String(), v.Products[0].ID)
	assert.Equal(t, "hot", v.Products[0].Temperature)
	assert.Equal(t, ml(360), v.Products[0].VolumeML)
	assert.False(t, v.Products[0].HasIce)
	assert.Equal(t, []string{}, v.Products[0].CategoryIDs)
	assert.Equal(t, "cold", v.Products[1].Temperature)
	assert.Equal(t, []string{newCat.String(), teaCat.String()}, v.Products[1].CategoryIDs)
	require.Len(t, v.Categories, 2, "chỉ danh mục có món trong menu của quán")
	assert.Equal(t, "món mới", v.Categories[0].Name)
	assert.Equal(t, "Trà", v.Categories[1].Name)

	menuWS := h.client(nil).ws("/ws/customer?client_id=" + cid + "&token=" + f.Token)
	h.waitSubscribed(realtime.TopicMenu(f.Token), 1)
	r := s.put("/api/seller/products/"+f.Water.String(), map[string]any{
		"name": "Nước suối", "price": 10000, "sort": 2, "temperature": "cold", "volume_ml": 500, "category_ids": []any{teaCat},
	})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	var mu page
	require.NoError(t, json.Unmarshal(next(t, menuWS, realtime.TypeMenuUpdated).Data, &mu))
	require.Len(t, mu.Products, 3)
	assert.Equal(t, ml(500), mu.Products[2].VolumeML)
	assert.Equal(t, []string{teaCat.String()}, mu.Products[2].CategoryIDs)
	require.Len(t, mu.Categories, 2)
	assert.Equal(t, newCat.String(), mu.Categories[0].ID)
}

func TestOrderSnapshotsTemperatureAndVolume(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()
	hot := testdb.SeedProduct(t, h.DB, testdb.ProductOpts{Name: "Cacao bạc hà", Price: 25000, Hot: true, VolumeML: ml(360)})
	cold := testdb.SeedProduct(t, h.DB, testdb.ProductOpts{Name: "Cacao bạc hà", Price: 25000, VolumeML: ml(500)})
	testdb.ShowProduct(t, h.DB, f.PartnerID, hot)
	testdb.ShowProduct(t, h.DB, f.PartnerID, cold)
	cust, _ := h.customer()

	r, _ := cust.placeOrder(f.Token, orderBody(map[string]any{"product_id": hot, "qty": 1, "ice": "less"}))
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Contains(t, fieldErr(t, r), "items[0].ice", "món nóng không có tuỳ chọn đá")

	r, id := cust.placeOrder(f.Token, orderBody(
		map[string]any{"product_id": hot, "qty": 2, "sweet": "less"},
		map[string]any{"product_id": cold, "qty": 1, "ice": "none"},
		line(f.Tea, 1),
	))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	type item struct {
		Name        string  `json:"name"`
		Temperature *string `json:"temperature"`
		VolumeML    *int    `json:"volume_ml"`
	}
	var o struct {
		Items []item `json:"items"`
	}
	r.JSON(t, &o)
	require.Len(t, o.Items, 3)
	assert.Equal(t, "hot", *o.Items[0].Temperature)
	assert.Equal(t, ml(360), o.Items[0].VolumeML)
	assert.Equal(t, "cold", *o.Items[1].Temperature)
	assert.Equal(t, ml(500), o.Items[1].VolumeML)
	assert.Equal(t, "cold", *o.Items[2].Temperature)
	assert.Nil(t, o.Items[2].VolumeML)

	var summary string
	require.NoError(t, h.DB.Raw(`SELECT payload->>'items_summary' FROM notification_outbox WHERE order_id = ?`, id).Row().Scan(&summary))
	assert.Equal(t, "2 Cacao bạc hà (nóng, 360ml, ít ngọt), 1 Cacao bạc hà (lạnh, 500ml, không đá), 1 Trà đá (lạnh)", summary)

	r = s.put("/api/seller/products/"+hot.String(), map[string]any{"name": "Cacao bạc hà", "price": 25000, "temperature": "hot", "volume_ml": 500})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	var seller struct {
		Items []item `json:"items"`
	}
	s.get("/api/seller/orders/"+id).JSON(t, &seller)
	require.Len(t, seller.Items, 3)
	assert.Equal(t, ml(360), seller.Items[0].VolumeML, "sửa món sau khi đặt không đổi đơn đã ghi")
}
