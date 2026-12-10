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

func variantPath(id any, temperature string) string {
	return "/api/seller/products/" + toString(id) + "/variants/" + temperature
}

func toString(id any) string {
	switch v := id.(type) {
	case uuid.UUID:
		return v.String()
	case string:
		return v
	}
	panic("id phải là uuid.UUID hoặc string")
}

func TestProductVariantsCRUD(t *testing.T) {
	h := newHarness(t)
	s := h.seller()

	r := s.post("/api/seller/products", map[string]any{"name": "Cacao", "has_sweet": true})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var p productView
	r.JSON(t, &p)
	assert.Equal(t, []variantView{}, p.Variants)

	r = s.put(variantPath(p.ID, "hot"), map[string]any{"volume_ml": 360, "price": 22000, "has_ice": true})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	r = s.put(variantPath(p.ID, "cold"), map[string]any{"volume_ml": 500, "price": 25000, "has_ice": true})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	r.JSON(t, &p)
	assert.Equal(t, []variantView{
		{Temperature: "cold", VolumeML: ml(500), Price: 25000, Available: true, HasIce: true},
		{Temperature: "hot", VolumeML: ml(360), Price: 22000, Available: true},
	}, p.Variants, "lạnh trước nóng; loại nóng luôn lưu không có đá")

	r = s.put(variantPath(p.ID, "cold"), map[string]any{"volume_ml": 450, "price": 26000, "available": false})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &p)
	assert.Equal(t, variantView{Temperature: "cold", VolumeML: ml(450), Price: 26000}, p.Variants[0])
	r = s.put(variantPath(p.ID, "cold"), map[string]any{"volume_ml": 450, "price": 26000, "has_ice": true})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &p)
	assert.False(t, p.Variants[0].Available, "không gửi available thì giữ nguyên")

	r = s.do(http.MethodPatch, variantPath(p.ID, "cold")+"/availability", map[string]bool{"available": true}, nil)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &p)
	assert.True(t, p.Variants[0].Available)
	assert.Equal(t, int64(26000), p.Variants[0].Price, "đổi còn/hết không đụng giá")

	// Sửa món không đụng loại.
	r = s.put("/api/seller/products/"+p.ID, map[string]any{"name": "Cacao sữa"})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &p)
	assert.Equal(t, "Cacao sữa", p.Name)
	assert.Len(t, p.Variants, 2)

	r = s.do(http.MethodDelete, variantPath(p.ID, "hot"), nil, nil)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &p)
	require.Len(t, p.Variants, 1)
	assert.Equal(t, "cold", p.Variants[0].Temperature)

	var list struct {
		Products []productView `json:"products"`
	}
	s.get("/api/seller/products").JSON(t, &list)
	require.Len(t, list.Products, 1)
	assert.Len(t, list.Products[0].Variants, 1)
}

func TestProductVariantValidation(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()

	for _, bad := range []any{0, 5001, nil} {
		r := s.put(variantPath(f.Tea, "hot"), map[string]any{"volume_ml": bad, "price": 1})
		assert.Equal(t, http.StatusUnprocessableEntity, r.Code, "volume_ml=%v", bad)
		assert.Equal(t, "Dung tích từ 1 đến 5000 ml", fieldErr(t, r)["volume_ml"], "volume_ml=%v", bad)
	}
	r := s.put(variantPath(f.Tea, "hot"), map[string]any{"volume_ml": "360", "price": 1})
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Contains(t, fieldErr(t, r), "volume_ml")
	for _, bad := range []int64{-1, 10_000_001} {
		r = s.put(variantPath(f.Tea, "hot"), map[string]any{"volume_ml": 360, "price": bad})
		assert.Equal(t, http.StatusUnprocessableEntity, r.Code, "price=%v", bad)
		assert.Contains(t, fieldErr(t, r), "price", "price=%v", bad)
	}
	var n int64
	h.DB.Table("product_variants").Where("product_id = ? AND temperature = 'hot'", f.Tea).Count(&n)
	assert.Zero(t, n, "lỗi thì không tạo loại")

	r = s.put(variantPath(f.Tea, "warm"), map[string]any{"volume_ml": 360, "price": 1})
	assert.Equal(t, http.StatusNotFound, r.Code)
	assert.Equal(t, "VARIANT_NOT_FOUND", r.ErrCode(t))
	r = s.put(variantPath(uuid.New(), "cold"), map[string]any{"volume_ml": 360, "price": 1})
	assert.Equal(t, http.StatusNotFound, r.Code)
	assert.Equal(t, "PRODUCT_NOT_FOUND", r.ErrCode(t))
	r = s.put(variantPath("khong-phai-uuid", "cold"), map[string]any{"volume_ml": 360, "price": 1})
	assert.Equal(t, http.StatusNotFound, r.Code)

	r = s.do(http.MethodPatch, variantPath(f.Tea, "hot")+"/availability", map[string]bool{"available": false}, nil)
	assert.Equal(t, http.StatusNotFound, r.Code)
	assert.Equal(t, "VARIANT_NOT_FOUND", r.ErrCode(t))
	r = s.do(http.MethodPatch, variantPath(f.Tea, "cold")+"/availability", map[string]any{}, nil)
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	r = s.do(http.MethodDelete, variantPath(f.Tea, "hot"), nil, nil)
	assert.Equal(t, http.StatusNotFound, r.Code)
	assert.Equal(t, "VARIANT_NOT_FOUND", r.ErrCode(t))
	r = s.do(http.MethodDelete, variantPath(uuid.New(), "cold"), nil, nil)
	assert.Equal(t, "PRODUCT_NOT_FOUND", r.ErrCode(t))

	_, cid := h.customer()
	assert.Equal(t, http.StatusUnauthorized,
		h.client(map[string]string{"X-Client-Id": cid}).put(variantPath(f.Tea, "cold"), map[string]any{"volume_ml": 1, "price": 1}).Code)
}

func TestDeleteVariantClearsItsMenuPrice(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()
	cacao := testdb.SeedProduct(t, h.DB, testdb.ProductOpts{Name: "Cacao", Variants: []testdb.VariantOpts{
		{Price: 25000}, {Hot: true, Price: 22000, VolumeML: 360},
	}})
	testdb.SetMenuPrice(t, h.DB, f.MenuID, cacao, "cold", 24000)
	testdb.SetMenuPrice(t, h.DB, f.MenuID, cacao, "hot", 20000)

	r := s.do(http.MethodDelete, variantPath(cacao, "hot"), nil, nil)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	var d menuDetail
	s.get("/api/seller/menus/"+f.MenuID.String()).JSON(t, &d)
	assert.Contains(t, d.Items, menuItem{cacao.String(), price(24000), nil, nil}, "giá lạnh giữ nguyên, giá nóng bị xoá")

	// Một tab menu cũ lưu lại giá nóng sau khi loại đã bị bỏ: giá đó không được sống lại khi thêm lại loại.
	testdb.SetMenuPrice(t, h.DB, f.MenuID, cacao, "hot", 30000)
	// Thêm lại loại nóng thì dùng giá gốc mới, không sống lại giá menu cũ.
	r = s.put(variantPath(cacao, "hot"), map[string]any{"volume_ml": 360, "price": 23000})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	cust, _ := h.customer()
	var page struct {
		Products []productView `json:"products"`
	}
	cust.get("/api/t/"+f.Token).JSON(t, &page)
	for _, p := range page.Products {
		if p.ID == cacao.String() {
			require.Len(t, p.Variants, 2)
			assert.Equal(t, int64(24000), p.Variants[0].Price)
			assert.Equal(t, int64(23000), p.Variants[1].Price)
			return
		}
	}
	t.Fatal("không thấy Cacao trên trang khách")
}

func TestVariantWritesBroadcastMenuUpdate(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()

	_, cid := h.customer()
	ws := h.client(nil).ws("/ws/customer?client_id=" + cid + "&token=" + f.Token)
	h.waitSubscribed(realtime.TopicMenu(f.Token), 1)
	teaVariants := func() []variantView {
		t.Helper()
		var data struct {
			Products []productView `json:"products"`
		}
		require.NoError(t, json.Unmarshal(next(t, ws, realtime.TypeMenuUpdated).Data, &data))
		for _, p := range data.Products {
			if p.ID == f.Tea.String() {
				return p.Variants
			}
		}
		return nil
	}

	require.Equal(t, http.StatusCreated, s.put(variantPath(f.Tea, "hot"), map[string]any{"volume_ml": 360, "price": 12000}).Code)
	assert.Len(t, teaVariants(), 2)
	require.Equal(t, http.StatusOK, s.do(http.MethodPatch, variantPath(f.Tea, "hot")+"/availability", map[string]bool{"available": false}, nil).Code)
	assert.False(t, teaVariants()[1].Available)
	require.Equal(t, http.StatusOK, s.do(http.MethodDelete, variantPath(f.Tea, "hot"), nil, nil).Code)
	assert.Len(t, teaVariants(), 1)
	require.Equal(t, http.StatusOK, s.do(http.MethodDelete, variantPath(f.Tea, "cold"), nil, nil).Code)
	assert.Nil(t, teaVariants(), "món hết loại thì biến khỏi trang khách")
}

func TestOrderTwoTypeProduct(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()
	cacao := testdb.SeedProduct(t, h.DB, testdb.ProductOpts{Name: "Cacao", Variants: []testdb.VariantOpts{
		{Price: 25000, VolumeML: 500}, {Hot: true, Price: 22000, VolumeML: 360},
	}})
	testdb.ShowProduct(t, h.DB, f.PartnerID, cacao)
	testdb.SetMenuPrice(t, h.DB, f.MenuID, cacao, "hot", 20000)
	cust, _ := h.customer()
	cacaoLine := func(temperature string, qty int) map[string]any {
		return map[string]any{"product_id": cacao, "temperature": temperature, "qty": qty}
	}

	r, _ := cust.placeOrder(f.Token, orderBody(line(cacao, 1)))
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Equal(t, "Chọn loại lạnh hoặc nóng", fieldErr(t, r)["items[0].temperature"])
	r, _ = cust.placeOrder(f.Token, orderBody(map[string]any{"product_id": cacao, "temperature": "warm", "qty": 1}))
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Contains(t, fieldErr(t, r), "items[0].temperature")

	r, _ = cust.placeOrder(f.Token, orderBody(cacaoLine("cold", 1), cacaoLine("hot", 2), cacaoLine("cold", 1)))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var o struct {
		Total int64 `json:"total"`
		Items []struct {
			Temperature string `json:"temperature"`
			Qty         int    `json:"qty"`
			UnitPrice   int64  `json:"unit_price"`
		} `json:"items"`
	}
	r.JSON(t, &o)
	require.Len(t, o.Items, 2, "cùng loại, cùng tuỳ chọn thì gộp")
	assert.Equal(t, "cold", o.Items[0].Temperature)
	assert.Equal(t, 2, o.Items[0].Qty)
	assert.Equal(t, int64(25000), o.Items[0].UnitPrice, "loại không có giá riêng thì dùng giá gốc")
	assert.Equal(t, int64(20000), o.Items[1].UnitPrice, "giá riêng của menu cho loại nóng")
	assert.Equal(t, int64(2*25000+2*20000), o.Total)

	require.Equal(t, http.StatusOK, s.do(http.MethodPatch, variantPath(cacao, "hot")+"/availability", map[string]bool{"available": false}, nil).Code)
	r, _ = cust.placeOrder(f.Token, orderBody(cacaoLine("cold", 1), cacaoLine("hot", 1)))
	require.Equal(t, http.StatusConflict, r.Code)
	var e struct {
		Error struct {
			Code    string `json:"code"`
			Details struct {
				ProductIDs []string `json:"product_ids"`
				Items      []struct {
					ProductID   string  `json:"product_id"`
					Temperature *string `json:"temperature"`
				} `json:"items"`
			} `json:"details"`
		} `json:"error"`
	}
	r.JSON(t, &e)
	assert.Equal(t, "PRODUCT_UNAVAILABLE", e.Error.Code)
	assert.Equal(t, []string{cacao.String()}, e.Error.Details.ProductIDs)
	require.Len(t, e.Error.Details.Items, 1, "chỉ loại hết bị báo")
	assert.Equal(t, "hot", *e.Error.Details.Items[0].Temperature)

	r, _ = cust.placeOrder(f.Token, orderBody(cacaoLine("cold", 1)))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))

	// Còn đúng một loại: client cũ không gửi loại vẫn đặt được.
	require.Equal(t, http.StatusOK, s.do(http.MethodDelete, variantPath(cacao, "hot"), nil, nil).Code)
	r, _ = cust.placeOrder(f.Token, orderBody(line(cacao, 1)))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
}
