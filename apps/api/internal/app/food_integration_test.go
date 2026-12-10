//go:build integration

package app_test

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"sidecup/api/internal/platform/db/testdb"
	"sidecup/api/internal/platform/realtime"
)

type foodProductView struct {
	ID       string        `json:"id"`
	Kind     string        `json:"kind"`
	HasSweet bool          `json:"has_sweet"`
	Variants []variantView `json:"variants"`
}

func TestFoodProductVariants(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()

	r := s.post("/api/seller/products", map[string]any{"name": "Bánh mì", "kind": "food", "has_sweet": true})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var p foodProductView
	r.JSON(t, &p)
	assert.Equal(t, "food", p.Kind)
	assert.False(t, p.HasSweet, "đồ ăn không có độ ngọt")

	r = s.put(variantPath(p.ID, "none"), map[string]any{"price": 30000, "volume_ml": 500, "has_ice": true})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	r.JSON(t, &p)
	assert.Equal(t, []variantView{{Temperature: "none", Price: 30000, Available: true}}, p.Variants,
		"loại của đồ ăn không có dung tích, không có đá")

	r = s.put(variantPath(p.ID, "cold"), map[string]any{"volume_ml": 500, "price": 1})
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Equal(t, "Đồ ăn chỉ có một giá", fieldErr(t, r)["temperature"])
	r = s.put(variantPath(f.Tea, "none"), map[string]any{"price": 1})
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Equal(t, "Đồ uống chỉ có loại lạnh hoặc nóng", fieldErr(t, r)["temperature"])

	r = s.put("/api/seller/products/"+p.ID, map[string]any{"name": "Bánh mì", "kind": "drink"})
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Equal(t, "Bỏ hết loại trước khi đổi Đồ uống/Đồ ăn", fieldErr(t, r)["kind"])
	r = s.put("/api/seller/products/"+f.Tea.String(), map[string]any{"name": "Trà đá", "kind": "food"})
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Contains(t, fieldErr(t, r), "kind")

	// Sửa món mà không gửi kind thì giữ nguyên kind.
	r = s.put("/api/seller/products/"+p.ID, map[string]any{"name": "Bánh mì pate", "has_sweet": true})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &p)
	assert.Equal(t, "food", p.Kind)
	assert.False(t, p.HasSweet)

	r = s.do(http.MethodPatch, variantPath(p.ID, "none")+"/availability", map[string]bool{"available": false}, nil)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &p)
	assert.False(t, p.Variants[0].Available)

	// Bỏ hết loại thì đổi kind được.
	testdb.SetMenuPrice(t, h.DB, f.MenuID, uuid.MustParse(p.ID), "none", 28000)
	require.Equal(t, http.StatusOK, s.do(http.MethodDelete, variantPath(p.ID, "none"), nil, nil).Code)
	var menuPrice *int64
	require.NoError(t, h.DB.Raw(`SELECT price FROM menu_items WHERE menu_id = ? AND product_id = ?`, f.MenuID, p.ID).
		Row().Scan(&menuPrice))
	assert.Nil(t, menuPrice, "xoá loại thì xoá giá riêng của loại đó trong menu")
	r = s.put("/api/seller/products/"+p.ID, map[string]any{"name": "Bánh mì pate", "kind": "drink", "has_sweet": true})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &p)
	assert.Equal(t, "drink", p.Kind)
	assert.True(t, p.HasSweet)

	r = s.post("/api/seller/products", map[string]any{"name": "Trà chanh", "kind": "drink-food"})
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	r = s.post("/api/seller/products", map[string]any{"name": "Trà chanh"})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	r.JSON(t, &p)
	assert.Equal(t, "drink", p.Kind, "thiếu kind thì là đồ uống")
}

func TestFoodOnCustomerMenuAndOrders(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()
	banhMi := testdb.SeedProduct(t, h.DB, testdb.ProductOpts{Name: "Bánh mì", Food: true, Sort: 4,
		Variants: []testdb.VariantOpts{{None: true, Price: 30000}}})
	testdb.ShowProduct(t, h.DB, f.PartnerID, banhMi)
	cust, cid := h.customer()

	ws := h.client(nil).ws("/ws/customer?client_id=" + cid + "&token=" + f.Token)
	h.waitSubscribed(realtime.TopicMenu(f.Token), 1)
	food := func(products []foodProductView) foodProductView {
		t.Helper()
		for _, p := range products {
			if p.ID == banhMi.String() {
				return p
			}
		}
		t.Fatal("không thấy Bánh mì trên trang khách")
		return foodProductView{}
	}
	page := func() foodProductView {
		t.Helper()
		var data struct {
			Products []foodProductView `json:"products"`
		}
		cust.get("/api/t/"+f.Token).JSON(t, &data)
		return food(data.Products)
	}
	p := page()
	assert.False(t, p.HasSweet)
	assert.Equal(t, []variantView{{Temperature: "none", Price: 30000, Available: true}}, p.Variants)

	// Giá riêng của đồ ăn trong menu: lưu qua trường price, áp trên trang khách, đẩy qua WebSocket.
	r := s.put("/api/seller/menus/"+f.MenuID.String(), map[string]any{"name": "Menu chính", "items": []any{
		item(f.Tea, nil), item(f.Water, nil), map[string]any{"product_id": banhMi, "price": 28000},
	}})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	var pushed struct {
		Products []foodProductView `json:"products"`
	}
	require.NoError(t, json.Unmarshal(next(t, ws, realtime.TypeMenuUpdated).Data, &pushed))
	assert.Equal(t, int64(28000), food(pushed.Products).Variants[0].Price)
	var d menuDetail
	s.get("/api/seller/menus/"+f.MenuID.String()).JSON(t, &d)
	assert.Contains(t, d.Items, menuItem{ProductID: banhMi.String(), Price: price(28000)})
	assert.Equal(t, int64(28000), page().Variants[0].Price)

	// Đồ ăn có và không có temperature đều gộp vào một dòng không ghi loại; một dòng 25 món được nhận.
	r, id := cust.placeOrder(f.Token, orderBody(
		map[string]any{"product_id": banhMi, "temperature": "none", "qty": 20}, line(banhMi, 5), line(f.Tea, 1),
	))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var o struct {
		Total int64            `json:"total"`
		Items []map[string]any `json:"items"`
	}
	r.JSON(t, &o)
	require.Len(t, o.Items, 2)
	assert.Equal(t, float64(25), o.Items[0]["qty"])
	assert.Equal(t, float64(28000), o.Items[0]["unit_price"])
	assert.NotContains(t, o.Items[0], "temperature")
	assert.NotContains(t, o.Items[0], "volume_ml")
	assert.Nil(t, o.Items[0]["sweet"])
	assert.Nil(t, o.Items[0]["ice"])
	assert.Equal(t, int64(25*28000+15000), o.Total)

	var lines []string
	var raw []byte
	require.NoError(t, h.DB.Raw(`SELECT payload->'item_lines' FROM notification_outbox WHERE order_id = ?`, id).Row().Scan(&raw))
	require.NoError(t, json.Unmarshal(raw, &lines))
	assert.Equal(t, []string{"25 Bánh mì: 700.000đ", "1 Trà đá (lạnh, 500ml): 15.000đ"}, lines)

	r, _ = cust.placeOrder(f.Token, orderBody(line(banhMi, 30), line(f.Tea, 21)))
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Equal(t, "Tối đa 50 món mỗi đơn", fieldErr(t, r)["items"])
	r, _ = cust.placeOrder(f.Token, orderBody(line(banhMi, 30), line(f.Tea, 20)))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))

	r, _ = cust.placeOrder(f.Token, orderBody(map[string]any{"product_id": banhMi, "qty": 1, "sweet": "less"}))
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Equal(t, "Món này không có tuỳ chọn độ ngọt", fieldErr(t, r)["items[0].sweet"])
	r, _ = cust.placeOrder(f.Token, orderBody(map[string]any{"product_id": banhMi, "temperature": "cold", "qty": 1}))
	assert.Equal(t, http.StatusConflict, r.Code)
	assert.Equal(t, "PRODUCT_UNAVAILABLE", r.ErrCode(t))

	require.Equal(t, http.StatusOK,
		s.do(http.MethodPatch, variantPath(banhMi, "none")+"/availability", map[string]bool{"available": false}, nil).Code)
	r, _ = cust.placeOrder(f.Token, orderBody(line(banhMi, 1)))
	assert.Equal(t, http.StatusConflict, r.Code)
	assert.Equal(t, "PRODUCT_UNAVAILABLE", r.ErrCode(t))
}
