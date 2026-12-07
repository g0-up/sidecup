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

type variantView struct {
	Temperature string `json:"temperature"`
	VolumeML    *int   `json:"volume_ml"`
	Price       int64  `json:"price"`
	Available   bool   `json:"available"`
	HasIce      bool   `json:"has_ice"`
}

type productView struct {
	ID          string        `json:"id"`
	Name        string        `json:"name"`
	MenuIDs     []string      `json:"menu_ids"`
	CategoryIDs []string      `json:"category_ids"`
	Variants    []variantView `json:"variants"`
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

func TestProductCategories(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	teaCat := testdb.SeedCategory(t, h.DB, "Trà", 1)
	newCat := testdb.SeedCategory(t, h.DB, "Món mới", 0)

	r := s.post("/api/seller/products", map[string]any{
		"name": "Cacao bạc hà", "category_ids": []any{teaCat, newCat, teaCat},
	})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var p productView
	r.JSON(t, &p)
	assert.Equal(t, []string{newCat.String(), teaCat.String()}, p.CategoryIDs, "theo thứ tự danh mục, bỏ trùng")
	assert.Equal(t, []variantView{}, p.Variants)

	r = s.post("/api/seller/products", map[string]any{"name": "Trà đá"})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var plain productView
	r.JSON(t, &plain)
	assert.Equal(t, []string{}, plain.CategoryIDs)

	r = s.post("/api/seller/products", map[string]any{"name": "Sai", "category_ids": []string{uuid.NewString()}})
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Equal(t, "Có danh mục không tồn tại", fieldErr(t, r)["category_ids"])
	r = s.post("/api/seller/products", map[string]any{"name": "Sai", "price": 1})
	assert.Equal(t, http.StatusBadRequest, r.Code, "giá nằm ở loại món, không ở món")
	var n int64
	h.DB.Table("products").Where("name = ?", "Sai").Count(&n)
	assert.Zero(t, n)

	r = s.put("/api/seller/products/"+p.ID, map[string]any{"name": "Cacao bạc hà"})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &p)
	assert.Equal(t, []string{newCat.String(), teaCat.String()}, p.CategoryIDs, "không gửi category_ids thì giữ nguyên")

	r = s.put("/api/seller/products/"+p.ID, map[string]any{"name": "Cacao bạc hà", "category_ids": []any{teaCat}})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &p)
	assert.Equal(t, []string{teaCat.String()}, p.CategoryIDs)
	r = s.put("/api/seller/products/"+p.ID, map[string]any{"name": "Cacao bạc hà", "category_ids": []any{}})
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
	emptyOnly := testdb.SeedCategory(t, h.DB, "Chưa bán", -8)
	testdb.SeedCategory(t, h.DB, "Trống", -10)
	testdb.TagProduct(t, h.DB, f.Tea, teaCat)
	testdb.TagProduct(t, h.DB, f.Tea, newCat)
	testdb.TagProduct(t, h.DB, f.OffMenu, offOnly)
	hot := testdb.SeedProduct(t, h.DB, testdb.ProductOpts{Name: "Cacao", Sort: 0,
		Variants: []testdb.VariantOpts{{Hot: true, Price: 25000, VolumeML: 360}}})
	testdb.ShowProduct(t, h.DB, f.PartnerID, hot)
	noType := testdb.SeedProduct(t, h.DB, testdb.ProductOpts{Name: "Chưa có loại", NoVariants: true})
	testdb.ShowProduct(t, h.DB, f.PartnerID, noType)
	testdb.TagProduct(t, h.DB, noType, emptyOnly)

	type page struct {
		Products []struct {
			ID          string        `json:"id"`
			CategoryIDs []string      `json:"category_ids"`
			Variants    []variantView `json:"variants"`
		} `json:"products"`
		Categories []struct {
			ID   string `json:"id"`
			Name string `json:"name"`
		} `json:"categories"`
	}
	cust, cid := h.customer()
	var v page
	cust.get("/api/t/"+f.Token).JSON(t, &v)
	require.Len(t, v.Products, 3, "món chưa có loại nào không hiện cho khách")
	assert.Equal(t, hot.String(), v.Products[0].ID)
	assert.Equal(t, []variantView{{Temperature: "hot", VolumeML: ml(360), Price: 25000, Available: true}}, v.Products[0].Variants)
	assert.Equal(t, []string{}, v.Products[0].CategoryIDs)
	assert.Equal(t, "cold", v.Products[1].Variants[0].Temperature)
	assert.True(t, v.Products[1].Variants[0].HasIce)
	assert.Equal(t, []string{newCat.String(), teaCat.String()}, v.Products[1].CategoryIDs)
	require.Len(t, v.Categories, 2, "chỉ danh mục có món hiện trong menu của quán")
	assert.Equal(t, "món mới", v.Categories[0].Name)
	assert.Equal(t, "Trà", v.Categories[1].Name)

	menuWS := h.client(nil).ws("/ws/customer?client_id=" + cid + "&token=" + f.Token)
	h.waitSubscribed(realtime.TopicMenu(f.Token), 1)
	r := s.put("/api/seller/products/"+f.Water.String(), map[string]any{
		"name": "Nước suối", "sort": 2, "category_ids": []any{teaCat},
	})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	var mu page
	require.NoError(t, json.Unmarshal(next(t, menuWS, realtime.TypeMenuUpdated).Data, &mu))
	require.Len(t, mu.Products, 3)
	assert.Equal(t, []string{teaCat.String()}, mu.Products[2].CategoryIDs)
	require.Len(t, mu.Categories, 2)
	assert.Equal(t, newCat.String(), mu.Categories[0].ID)

	// Thêm loại cho món chưa có loại: món và danh mục của nó hiện ngay qua menu.updated.
	r = s.put("/api/seller/products/"+noType.String()+"/variants/cold", map[string]any{"volume_ml": 400, "price": 12000})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	require.NoError(t, json.Unmarshal(next(t, menuWS, realtime.TypeMenuUpdated).Data, &mu))
	require.Len(t, mu.Products, 4)
	require.Len(t, mu.Categories, 3)
	assert.Equal(t, emptyOnly.String(), mu.Categories[0].ID)
}

func TestOrderSnapshotsTemperatureAndVolume(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()
	cacao := testdb.SeedProduct(t, h.DB, testdb.ProductOpts{Name: "Cacao bạc hà", Variants: []testdb.VariantOpts{
		{Price: 25000, VolumeML: 500}, {Hot: true, Price: 22000, VolumeML: 360},
	}})
	testdb.ShowProduct(t, h.DB, f.PartnerID, cacao)
	cust, _ := h.customer()

	r, _ := cust.placeOrder(f.Token, orderBody(map[string]any{"product_id": cacao, "temperature": "hot", "qty": 1, "ice": "less"}))
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Contains(t, fieldErr(t, r), "items[0].ice", "loại nóng không có tuỳ chọn đá")

	r, id := cust.placeOrder(f.Token, orderBody(
		map[string]any{"product_id": cacao, "temperature": "hot", "qty": 2, "sweet": "less"},
		map[string]any{"product_id": cacao, "temperature": "cold", "qty": 1, "ice": "none"},
		line(f.Tea, 1),
	))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	type item struct {
		ProductID   string  `json:"product_id"`
		Name        string  `json:"name"`
		Temperature *string `json:"temperature"`
		VolumeML    *int    `json:"volume_ml"`
		UnitPrice   int64   `json:"unit_price"`
	}
	var o struct {
		Items []item `json:"items"`
	}
	r.JSON(t, &o)
	require.Len(t, o.Items, 3)
	assert.Equal(t, item{cacao.String(), "Cacao bạc hà", ptrStr("hot"), ml(360), 22000}, o.Items[0])
	assert.Equal(t, item{cacao.String(), "Cacao bạc hà", ptrStr("cold"), ml(500), 25000}, o.Items[1])
	assert.Equal(t, "cold", *o.Items[2].Temperature)
	assert.Equal(t, ml(500), o.Items[2].VolumeML)

	var summary string
	require.NoError(t, h.DB.Raw(`SELECT payload->>'items_summary' FROM notification_outbox WHERE order_id = ?`, id).Row().Scan(&summary))
	assert.Equal(t, "2 Cacao bạc hà (nóng, 360ml, ít ngọt), 1 Cacao bạc hà (lạnh, 500ml, không đá), 1 Trà đá (lạnh, 500ml)", summary)

	r = s.put("/api/seller/products/"+cacao.String()+"/variants/hot", map[string]any{"volume_ml": 500, "price": 30000})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	var seller struct {
		Items []item `json:"items"`
	}
	s.get("/api/seller/orders/"+id).JSON(t, &seller)
	require.Len(t, seller.Items, 3)
	assert.Equal(t, ml(360), seller.Items[0].VolumeML, "sửa loại sau khi đặt không đổi đơn đã ghi")
	assert.Equal(t, int64(22000), seller.Items[0].UnitPrice)
}

func ptrStr(s string) *string { return &s }
