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

type toppingView struct {
	ID           string  `json:"id"`
	Name         string  `json:"name"`
	Price        int64   `json:"price"`
	ImageURL     *string `json:"image_url"`
	Active       bool    `json:"active"`
	Sort         int     `json:"sort"`
	ProductCount int     `json:"product_count"`
}

// menuTopping là topping khách thấy: không có active, sort hay số món.
type menuTopping struct {
	ID       string  `json:"id"`
	Name     string  `json:"name"`
	Price    int64   `json:"price"`
	ImageURL *string `json:"image_url"`
}

type toppingMenu struct {
	Products []struct {
		ID         string   `json:"id"`
		ToppingIDs []string `json:"topping_ids"`
	} `json:"products"`
	Toppings []menuTopping `json:"toppings"`
}

func (m toppingMenu) of(productID uuid.UUID) []string {
	for _, p := range m.Products {
		if p.ID == productID.String() {
			return p.ToppingIDs
		}
	}
	return nil
}

func (m toppingMenu) names() []string {
	out := make([]string, len(m.Toppings))
	for i, tp := range m.Toppings {
		out[i] = tp.Name
	}
	return out
}

func customerToppings(t *testing.T, c *client, token string) toppingMenu {
	t.Helper()
	r := c.get("/api/t/" + token)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	var m toppingMenu
	r.JSON(t, &m)
	return m
}

func sellerToppings(t *testing.T, s *client) []toppingView {
	t.Helper()
	r := s.get("/api/seller/toppings")
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	var list struct {
		Toppings []toppingView `json:"toppings"`
	}
	r.JSON(t, &list)
	return list.Toppings
}

func productToppingIDs(t *testing.T, s *client, productID uuid.UUID) []string {
	t.Helper()
	r := s.get("/api/seller/products")
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	var list struct {
		Products []struct {
			ID         string   `json:"id"`
			ToppingIDs []string `json:"topping_ids"`
		} `json:"products"`
	}
	r.JSON(t, &list)
	for _, p := range list.Products {
		if p.ID == productID.String() {
			require.NotNil(t, p.ToppingIDs, "topping_ids luôn là mảng")
			return p.ToppingIDs
		}
	}
	t.Fatalf("không thấy món %s", productID)
	return nil
}

func withToppings(l map[string]any, tops ...map[string]any) map[string]any {
	l["toppings"] = tops
	return l
}

func topping(id any, qty int) map[string]any { return map[string]any{"id": id, "qty": qty} }

func countOrders(t *testing.T, h *harness) int64 {
	t.Helper()
	var n int64
	require.NoError(t, h.DB.Raw(`SELECT count(*) FROM orders`).Scan(&n).Error)
	return n
}

func TestToppingsRequireSellerSession(t *testing.T) {
	h := newHarness(t)
	anon := h.client(nil)
	id := testdb.SeedTopping(t, h.DB, testdb.ToppingOpts{Price: 7000}).String()
	body := map[string]any{"name": "Nha đam", "price": 5000}

	assert.Equal(t, http.StatusUnauthorized, anon.get("/api/seller/toppings").Code)
	assert.Equal(t, http.StatusUnauthorized, anon.post("/api/seller/toppings", body).Code)
	assert.Equal(t, http.StatusUnauthorized, anon.put("/api/seller/toppings/"+id, body).Code)
	assert.Equal(t, http.StatusUnauthorized,
		anon.do(http.MethodPatch, "/api/seller/toppings/"+id+"/active", map[string]any{"active": false}, nil).Code)
	assert.Equal(t, http.StatusUnauthorized, anon.do(http.MethodDelete, "/api/seller/toppings/"+id, nil, nil).Code)

	list := sellerToppings(t, h.seller())
	require.Len(t, list, 1)
	assert.True(t, list[0].Active, "request không có phiên không đổi được gì")
	assert.Equal(t, "Trân châu đen", list[0].Name)
}

func TestToppingsCRUD(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()

	_, cid := h.customer()
	menuWS := h.client(nil).ws("/ws/customer?client_id=" + cid + "&token=" + f.Token)
	h.waitSubscribed(realtime.TopicMenu(f.Token), 1)

	r := s.post("/api/seller/toppings", map[string]any{"name": "  Trân châu đen  ", "price": 7000, "sort": 2})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var pearl toppingView
	r.JSON(t, &pearl)
	assert.Equal(t, "Trân châu đen", pearl.Name)
	assert.Equal(t, int64(7000), pearl.Price)
	assert.True(t, pearl.Active, "topping mới luôn đang bán")
	assert.Nil(t, pearl.ImageURL)
	assert.Equal(t, 0, pearl.ProductCount)
	next(t, menuWS, realtime.TypeMenuUpdated)

	r = s.post("/api/seller/toppings", map[string]any{"name": "   ", "price": 0})
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code, string(r.Body))
	assert.Contains(t, fieldErr(t, r), "name")
	r = s.post("/api/seller/toppings", map[string]any{"name": strings.Repeat("đ", 101), "price": 0})
	assert.Equal(t, "Tối đa 100 ký tự", fieldErrors(t, r)["name"])
	r = s.post("/api/seller/toppings", map[string]any{"name": "Nha đam", "price": -1})
	assert.Contains(t, fieldErrors(t, r), "price")
	r = s.post("/api/seller/toppings", map[string]any{"name": "Nha đam", "price": 10000001})
	assert.Contains(t, fieldErrors(t, r), "price")
	r = s.post("/api/seller/toppings", map[string]any{"name": "Nha đam", "price": 5000, "sort": 10001})
	assert.Contains(t, fieldErrors(t, r), "sort")
	for _, bad := range []string{"http://img.example/a.webp", "javascript:alert(1)", "//img.example/a.webp", "https://"} {
		r = s.post("/api/seller/toppings", map[string]any{"name": "Nha đam", "price": 5000, "image_url": bad})
		assert.Equal(t, "Đường dẫn ảnh phải bắt đầu bằng https://", fieldErrors(t, r)["image_url"], bad)
	}
	assert.Len(t, sellerToppings(t, s), 1, "request lỗi không tạo topping")

	// Giá 0đ hợp lệ; tên trùng cũng hợp lệ (hai topping cùng tên khác giá).
	r = s.post("/api/seller/toppings", map[string]any{"name": "Cơm", "price": 0, "sort": 1, "image_url": " https://img.example/com.webp "})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var rice toppingView
	r.JSON(t, &rice)
	require.NotNil(t, rice.ImageURL)
	assert.Equal(t, "https://img.example/com.webp", *rice.ImageURL)
	r = s.post("/api/seller/toppings", map[string]any{"name": "cơm", "price": 5000, "sort": 1})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var rice2 toppingView
	r.JSON(t, &rice2)

	list := sellerToppings(t, s)
	require.Len(t, list, 3)
	assert.Equal(t, "Trân châu đen", list[2].Name, "xếp theo sort rồi tên")
	assert.ElementsMatch(t, []string{rice.ID, rice2.ID}, []string{list[0].ID, list[1].ID})

	r = s.put("/api/seller/toppings/"+pearl.ID, map[string]any{"name": "Trân châu trắng", "price": 8000, "sort": 0,
		"image_url": "https://img.example/tran-chau.webp"})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &pearl)
	assert.Equal(t, "Trân châu trắng", pearl.Name)
	assert.Equal(t, int64(8000), pearl.Price)
	assert.Equal(t, 0, pearl.Sort)
	require.NotNil(t, pearl.ImageURL)
	assert.True(t, pearl.Active, "sửa không đổi trạng thái bán")
	next(t, menuWS, realtime.TypeMenuUpdated)
	r = s.put("/api/seller/toppings/"+pearl.ID, map[string]any{"name": "Trân châu trắng", "price": 8000})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &pearl)
	assert.Nil(t, pearl.ImageURL, "không gửi ảnh là bỏ ảnh, giống món")
	r = s.put("/api/seller/toppings/"+pearl.ID, map[string]any{"name": "Trân châu trắng", "price": 8000, "image_url": "http://x.example/a.webp"})
	assert.Contains(t, fieldErrors(t, r), "image_url")

	activePath := "/api/seller/toppings/" + pearl.ID + "/active"
	r = s.do(http.MethodPatch, activePath, map[string]any{"active": false}, nil)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &pearl)
	assert.False(t, pearl.Active)
	next(t, menuWS, realtime.TypeMenuUpdated)
	r = s.do(http.MethodPatch, activePath, map[string]any{}, nil)
	assert.Contains(t, fieldErrors(t, r), "active")
	r = s.do(http.MethodPatch, activePath, map[string]any{"active": true}, nil)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &pearl)
	assert.True(t, pearl.Active)

	unknown := "/api/seller/toppings/" + uuid.NewString()
	r = s.put(unknown, map[string]any{"name": "Nha đam", "price": 5000})
	assert.Equal(t, http.StatusNotFound, r.Code, string(r.Body))
	assert.Equal(t, "TOPPING_NOT_FOUND", r.ErrCode(t))
	assert.Equal(t, http.StatusNotFound, s.do(http.MethodPatch, unknown+"/active", map[string]any{"active": false}, nil).Code)
	assert.Equal(t, http.StatusNotFound, s.do(http.MethodDelete, unknown, nil, nil).Code)
	assert.Equal(t, http.StatusNotFound, s.do(http.MethodDelete, "/api/seller/toppings/khong-phai-uuid", nil, nil).Code)
}

func TestArchiveTopping(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()
	pearl := testdb.SeedTopping(t, h.DB, testdb.ToppingOpts{Name: "Trân châu đen", Price: 7000, Sort: 1})
	aloe := testdb.SeedTopping(t, h.DB, testdb.ToppingOpts{Name: "Nha đam", Price: 5000, Sort: 2})
	testdb.LinkTopping(t, h.DB, f.Tea, pearl)
	testdb.LinkTopping(t, h.DB, f.Tea, aloe)
	testdb.LinkTopping(t, h.DB, f.Water, pearl)
	cust, cid := h.customer()

	// Đơn đặt trước khi lưu trữ phải giữ tên và giá topping.
	teaLine := withToppings(map[string]any{"product_id": f.Tea, "qty": 1}, topping(pearl, 1))
	r, orderID := cust.placeOrder(f.Token, orderBody(teaLine))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))

	menuWS := h.client(nil).ws("/ws/customer?client_id=" + cid + "&token=" + f.Token)
	h.waitSubscribed(realtime.TopicMenu(f.Token), 1)
	path := "/api/seller/toppings/" + pearl.String()
	r = s.do(http.MethodDelete, path, nil, nil)
	require.Equal(t, http.StatusNoContent, r.Code, string(r.Body))

	var pushed toppingMenu
	require.NoError(t, json.Unmarshal(next(t, menuWS, realtime.TypeMenuUpdated).Data, &pushed))
	assert.Equal(t, []string{"Nha đam"}, pushed.names(), "menu khách đang mở mất topping vừa lưu trữ")
	assert.Equal(t, []string{aloe.String()}, pushed.of(f.Tea))
	assert.Equal(t, []string{}, pushed.of(f.Water))

	list := sellerToppings(t, s)
	require.Len(t, list, 1)
	assert.Equal(t, aloe.String(), list[0].ID)
	assert.Equal(t, []string{aloe.String()}, productToppingIDs(t, s, f.Tea), "gỡ khỏi món")
	assert.Equal(t, []string{}, productToppingIDs(t, s, f.Water))
	var links int64
	require.NoError(t, h.DB.Raw(`SELECT count(*) FROM product_toppings WHERE topping_id = ?`, pearl).Scan(&links).Error)
	assert.Zero(t, links)

	body := map[string]any{"name": "Trân châu đen", "price": 7000}
	assert.Equal(t, http.StatusNotFound, s.put(path, body).Code, "topping đã lưu trữ không sửa được")
	assert.Equal(t, http.StatusNotFound, s.do(http.MethodPatch, path+"/active", map[string]any{"active": true}, nil).Code)
	r = s.do(http.MethodDelete, path, nil, nil)
	assert.Equal(t, http.StatusNotFound, r.Code)
	assert.Equal(t, "TOPPING_NOT_FOUND", r.ErrCode(t))

	// Không gắn lại được topping đã lưu trữ.
	r = s.put("/api/seller/products/"+f.Tea.String(), map[string]any{"name": "Trà đá", "has_sweet": true, "sort": 1,
		"topping_ids": []uuid.UUID{aloe, pearl}})
	assert.Equal(t, "Có topping không tồn tại", fieldErrors(t, r)["topping_ids"])

	r, _ = cust.placeOrder(f.Token, orderBody(teaLine))
	require.Equal(t, http.StatusConflict, r.Code, string(r.Body))
	assert.Equal(t, "TOPPING_UNAVAILABLE", r.ErrCode(t))

	var o struct {
		Total int64 `json:"total"`
		Items []struct {
			Toppings []struct {
				ID    string `json:"id"`
				Name  string `json:"name"`
				Price int64  `json:"price"`
				Qty   int    `json:"qty"`
			} `json:"toppings"`
		} `json:"items"`
	}
	for _, c := range []struct {
		name string
		r    resp
	}{{"người bán", s.get("/api/seller/orders/" + orderID)}, {"khách", cust.get("/api/orders/" + orderID)}} {
		require.Equal(t, http.StatusOK, c.r.Code, c.name+": "+string(c.r.Body))
		c.r.JSON(t, &o)
		assert.Equal(t, int64(22000), o.Total, c.name)
		require.Len(t, o.Items, 1, c.name)
		require.Len(t, o.Items[0].Toppings, 1, c.name)
		assert.Equal(t, "Trân châu đen", o.Items[0].Toppings[0].Name, c.name)
		assert.Equal(t, int64(7000), o.Items[0].Toppings[0].Price, c.name)
	}
}

func TestProductToppingLinks(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()
	pearl := testdb.SeedTopping(t, h.DB, testdb.ToppingOpts{Name: "Trân châu đen", Price: 7000, Sort: 2})
	aloe := testdb.SeedTopping(t, h.DB, testdb.ToppingOpts{Name: "Nha đam", Price: 5000, Sort: 1, Inactive: true})
	jelly := testdb.SeedTopping(t, h.DB, testdb.ToppingOpts{Name: "Hạt nổ củ năng", Price: 10000, Sort: 3})
	teaPath := "/api/seller/products/" + f.Tea.String()
	teaBody := func(ids any) map[string]any {
		b := map[string]any{"name": "Trà đá", "has_sweet": true, "sort": 1}
		if ids != nil {
			b["topping_ids"] = ids
		}
		return b
	}
	assert.Equal(t, []string{}, productToppingIDs(t, s, f.Tea))

	_, cid := h.customer()
	menuWS := h.client(nil).ws("/ws/customer?client_id=" + cid + "&token=" + f.Token)
	h.waitSubscribed(realtime.TopicMenu(f.Token), 1)

	// Gửi trùng mã và sai thứ tự: view trả không trùng, theo thứ tự sort; topping đang tắt vẫn gắn được.
	r := s.put(teaPath, teaBody([]uuid.UUID{pearl, aloe, pearl}))
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	var p struct {
		ToppingIDs []string `json:"topping_ids"`
	}
	r.JSON(t, &p)
	assert.Equal(t, []string{aloe.String(), pearl.String()}, p.ToppingIDs)
	var pushed toppingMenu
	require.NoError(t, json.Unmarshal(next(t, menuWS, realtime.TypeMenuUpdated).Data, &pushed))
	assert.Equal(t, []string{pearl.String()}, pushed.of(f.Tea), "khách chỉ thấy topping đang bán")

	r = s.put(teaPath, teaBody(nil))
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	assert.Equal(t, []string{aloe.String(), pearl.String()}, productToppingIDs(t, s, f.Tea), "không gửi topping_ids thì giữ nguyên")

	r = s.put(teaPath, teaBody([]uuid.UUID{pearl, uuid.New()}))
	assert.Equal(t, "Có topping không tồn tại", fieldErrors(t, r)["topping_ids"])
	assert.Equal(t, []string{aloe.String(), pearl.String()}, productToppingIDs(t, s, f.Tea), "lỗi thì không đổi gì")

	// Tạo món mới kèm topping.
	r = s.post("/api/seller/products", map[string]any{"name": "Trà sữa", "has_sweet": true, "topping_ids": []uuid.UUID{pearl, jelly}})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var milk struct {
		ID         string   `json:"id"`
		ToppingIDs []string `json:"topping_ids"`
	}
	r.JSON(t, &milk)
	assert.Equal(t, []string{pearl.String(), jelly.String()}, milk.ToppingIDs)
	r = s.post("/api/seller/products", map[string]any{"name": "Trà tắc", "topping_ids": []uuid.UUID{uuid.New()}})
	assert.Contains(t, fieldErrors(t, r), "topping_ids")
	assert.NotContains(t, string(s.get("/api/seller/products").Body), "Trà tắc", "lỗi topping thì không tạo món")

	count := func(id uuid.UUID) int {
		for _, tp := range sellerToppings(t, s) {
			if tp.ID == id.String() {
				return tp.ProductCount
			}
		}
		t.Fatalf("không thấy topping %s", id)
		return 0
	}
	assert.Equal(t, 2, count(pearl))
	assert.Equal(t, 1, count(aloe))
	assert.Equal(t, 1, count(jelly))

	// Món đã lưu trữ không tính vào số món của topping.
	r = s.do(http.MethodDelete, "/api/seller/products/"+milk.ID, nil, nil)
	require.Equal(t, http.StatusNoContent, r.Code, string(r.Body))
	assert.Equal(t, 1, count(pearl))
	assert.Equal(t, 0, count(jelly))

	r = s.put(teaPath, teaBody([]uuid.UUID{}))
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	assert.Equal(t, []string{}, productToppingIDs(t, s, f.Tea), "[] là bỏ hết")
	assert.Equal(t, 0, count(pearl))
}

func TestCustomerMenuToppings(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()
	pearl := testdb.SeedTopping(t, h.DB, testdb.ToppingOpts{Name: "Trân châu đen", Price: 7000, Sort: 2})
	aloe := testdb.SeedTopping(t, h.DB, testdb.ToppingOpts{Name: "Nha đam", Price: 5000, Sort: 1})
	off := testdb.SeedTopping(t, h.DB, testdb.ToppingOpts{Name: "Trân châu trắng", Price: 7000, Sort: 3, Inactive: true})
	hidden := testdb.SeedTopping(t, h.DB, testdb.ToppingOpts{Name: "Lạc rang", Price: 3000, Sort: 4})
	testdb.SeedTopping(t, h.DB, testdb.ToppingOpts{Name: "Chưa gắn món nào", Price: 1000})
	testdb.LinkTopping(t, h.DB, f.Tea, pearl)
	testdb.LinkTopping(t, h.DB, f.Tea, aloe)
	testdb.LinkTopping(t, h.DB, f.Tea, off)
	testdb.LinkTopping(t, h.DB, f.Water, pearl)
	testdb.LinkTopping(t, h.DB, f.OffMenu, hidden)
	cust, cid := h.customer()

	m := customerToppings(t, cust, f.Token)
	assert.Equal(t, []menuTopping{
		{ID: aloe.String(), Name: "Nha đam", Price: 5000},
		{ID: pearl.String(), Name: "Trân châu đen", Price: 7000},
	}, m.Toppings, "chỉ topping đang bán của món đang hiện, không trùng, theo sort")
	assert.Equal(t, []string{aloe.String(), pearl.String()}, m.of(f.Tea))
	assert.Equal(t, []string{pearl.String()}, m.of(f.Water))

	menuWS := h.client(nil).ws("/ws/customer?client_id=" + cid + "&token=" + f.Token)
	h.waitSubscribed(realtime.TopicMenu(f.Token), 1)
	toggle := func(id uuid.UUID, active bool) toppingMenu {
		t.Helper()
		r := s.do(http.MethodPatch, "/api/seller/toppings/"+id.String()+"/active", map[string]any{"active": active}, nil)
		require.Equal(t, http.StatusOK, r.Code, string(r.Body))
		var pushed toppingMenu
		require.NoError(t, json.Unmarshal(next(t, menuWS, realtime.TypeMenuUpdated).Data, &pushed))
		return pushed
	}

	pushed := toggle(pearl, false)
	assert.Equal(t, []string{"Nha đam"}, pushed.names(), "tắt là mất khỏi mọi món")
	assert.Equal(t, []string{aloe.String()}, pushed.of(f.Tea))
	assert.Equal(t, []string{}, pushed.of(f.Water), "món hết topping vẫn trả mảng rỗng")
	assert.Equal(t, pushed, customerToppings(t, cust, f.Token), "tin đẩy và GET cùng một dạng")

	pushed = toggle(pearl, true)
	assert.Equal(t, []string{"Nha đam", "Trân châu đen"}, pushed.names(), "bật lại là hiện lại")
	pushed = toggle(off, true)
	assert.Equal(t, []string{"Nha đam", "Trân châu đen", "Trân châu trắng"}, pushed.names())
	assert.Equal(t, []string{aloe.String(), pearl.String(), off.String()}, pushed.of(f.Tea))

	// Sửa giá topping đẩy giá mới tới menu đang mở.
	r := s.put("/api/seller/toppings/"+aloe.String(), map[string]any{"name": "Nha đam", "price": 6000, "sort": 1})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	require.NoError(t, json.Unmarshal(next(t, menuWS, realtime.TypeMenuUpdated).Data, &pushed))
	assert.Equal(t, int64(6000), pushed.Toppings[0].Price)
}

func TestOrderWithToppings(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()
	milk := testdb.SeedProduct(t, h.DB, testdb.ProductOpts{Name: "Trà sữa", Sort: 4,
		Variants: []testdb.VariantOpts{{Price: 25000}}})
	testdb.ShowProduct(t, h.DB, f.PartnerID, milk)
	pearl := testdb.SeedTopping(t, h.DB, testdb.ToppingOpts{Name: "Trân châu đen", Price: 7000, Sort: 1})
	aloe := testdb.SeedTopping(t, h.DB, testdb.ToppingOpts{Name: "Nha đam", Price: 5000, Sort: 2})
	jelly := testdb.SeedTopping(t, h.DB, testdb.ToppingOpts{Name: "Hạt nổ củ năng", Price: 10000, Sort: 3})
	testdb.LinkTopping(t, h.DB, milk, pearl)
	testdb.LinkTopping(t, h.DB, milk, aloe)
	testdb.LinkTopping(t, h.DB, f.Tea, jelly)
	cust, _ := h.customer()

	type itemView struct {
		Name      string `json:"name"`
		UnitPrice int64  `json:"unit_price"`
		Qty       int    `json:"qty"`
		LineTotal int64  `json:"line_total"`
		Discount  int64  `json:"discount"`
		Toppings  []struct {
			ID    string `json:"id"`
			Name  string `json:"name"`
			Price int64  `json:"price"`
			Qty   int    `json:"qty"`
		} `json:"toppings"`
	}
	type view struct {
		ID            string     `json:"id"`
		Total         int64      `json:"total"`
		Subtotal      int64      `json:"subtotal"`
		DiscountTotal int64      `json:"discount_total"`
		Items         []itemView `json:"items"`
	}
	milkLine := func(qty int, tops ...map[string]any) map[string]any {
		return withToppings(map[string]any{"product_id": milk, "temperature": "cold", "qty": qty}, tops...)
	}

	// Hai dòng cùng bộ topping (gửi khác thứ tự) gộp thành 2 ly; dòng khác số lượng topping đứng riêng.
	r, orderID := cust.placeOrder(f.Token, orderBody(
		milkLine(1, topping(aloe, 1), topping(pearl, 2)),
		milkLine(1, topping(pearl, 2), topping(aloe, 1)),
		milkLine(1, topping(pearl, 1)),
		line(f.Water, 1),
	))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	check := func(name string, r resp) {
		t.Helper()
		require.Contains(t, []int{http.StatusOK, http.StatusCreated}, r.Code, name+": "+string(r.Body))
		var o view
		r.JSON(t, &o)
		assert.Equal(t, int64(88000+32000+10000), o.Total, name)
		assert.Equal(t, o.Total, o.Subtotal, name)
		require.Len(t, o.Items, 3, name)
		first := o.Items[0]
		assert.Equal(t, int64(25000), first.UnitPrice, name+": giá món không gồm topping")
		assert.Equal(t, 2, first.Qty, name)
		assert.Equal(t, int64(88000), first.LineTotal, name)
		require.Len(t, first.Toppings, 2, name)
		assert.Equal(t, pearl.String(), first.Toppings[0].ID, name+": theo thứ tự menu")
		assert.Equal(t, "Trân châu đen", first.Toppings[0].Name, name)
		assert.Equal(t, int64(7000), first.Toppings[0].Price, name)
		assert.Equal(t, 2, first.Toppings[0].Qty, name)
		assert.Equal(t, "Nha đam", first.Toppings[1].Name, name)
		assert.Equal(t, 1, first.Toppings[1].Qty, name)
		assert.Equal(t, int64(32000), o.Items[1].LineTotal, name)
		assert.Empty(t, o.Items[2].Toppings, name)
	}
	check("tạo đơn", r)
	assert.NotContains(t, string(r.Body), `"toppings":null`, "dòng không topping không có khoá toppings")
	check("khách xem", cust.get("/api/orders/"+orderID))
	check("người bán xem", s.get("/api/seller/orders/"+orderID))

	// Giá trong đơn là giá lúc đặt: đổi giá topping không đổi đơn cũ.
	r = s.put("/api/seller/toppings/"+pearl.String(), map[string]any{"name": "Trân châu đen", "price": 9000, "sort": 1})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	check("sau khi đổi giá", cust.get("/api/orders/"+orderID))
	r, _ = cust.placeOrder(f.Token, orderBody(milkLine(1, topping(pearl, 1))))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var repriced view
	r.JSON(t, &repriced)
	assert.Equal(t, int64(34000), repriced.Total, "đơn mới dùng giá server vừa đổi")

	before := countOrders(t, h)
	// Khách khác, để các request bị từ chối không ăn hạn mức đặt đơn của khách đang thử.
	other, _ := h.customer()
	rejected := func(name string, wantItems []map[string]any, wantIDs []string, items ...map[string]any) {
		t.Helper()
		for _, path := range []string{"/orders", "/quote"} {
			body := orderBody(items...)
			if path == "/quote" {
				body = map[string]any{"items": items}
			}
			r := other.do(http.MethodPost, "/api/t/"+f.Token+path, body, map[string]string{"Idempotency-Key": uuid.NewString()})
			require.Equal(t, http.StatusConflict, r.Code, name+path+": "+string(r.Body))
			assert.Equal(t, "TOPPING_UNAVAILABLE", r.ErrCode(t), name+path)
			var e struct {
				Error struct {
					Message string `json:"message"`
					Details struct {
						ToppingIDs []string         `json:"topping_ids"`
						Items      []map[string]any `json:"items"`
					} `json:"details"`
				} `json:"error"`
			}
			r.JSON(t, &e)
			assert.Equal(t, "Có topping vừa hết, vui lòng xem lại giỏ", e.Error.Message, name+path)
			assert.Equal(t, wantIDs, e.Error.Details.ToppingIDs, name+path)
			assert.Equal(t, wantItems, e.Error.Details.Items, name+path)
		}
	}

	// Topping có thật nhưng không gắn với món này: Hạt nổ chỉ gắn Trà đá, Trân châu đen chỉ gắn Trà sữa.
	rejected("không gắn với món",
		[]map[string]any{
			{"product_id": milk.String(), "temperature": "cold", "topping_id": jelly.String()},
			{"product_id": f.Tea.String(), "temperature": nil, "topping_id": pearl.String()},
		},
		[]string{jelly.String(), pearl.String()},
		milkLine(1, topping(pearl, 1), topping(jelly, 1)),
		withToppings(line(f.Tea, 1), topping(jelly, 1), topping(pearl, 1)),
	)

	// Topping vừa tắt.
	r = s.do(http.MethodPatch, "/api/seller/toppings/"+aloe.String()+"/active", map[string]any{"active": false}, nil)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	rejected("vừa tắt",
		[]map[string]any{{"product_id": milk.String(), "temperature": "cold", "topping_id": aloe.String()}},
		[]string{aloe.String()},
		milkLine(2, topping(pearl, 1), topping(aloe, 1)),
	)
	gone := uuid.New()
	rejected("mã không tồn tại",
		[]map[string]any{{"product_id": milk.String(), "temperature": "cold", "topping_id": gone.String()}},
		[]string{gone.String()},
		milkLine(1, topping(gone, 1)),
	)

	// Quá 10 phần một topping trên một món: binder chặn từng phần tử, MergeLines chặn tổng của mã trùng.
	r, _ = cust.placeOrder(f.Token, orderBody(milkLine(1, topping(pearl, 11))))
	assert.Equal(t, "Phải nhỏ hơn hoặc bằng 10", fieldErrors(t, r)["items[0].toppings[0].qty"])
	r, _ = cust.placeOrder(f.Token, orderBody(milkLine(1, topping(pearl, 0))))
	assert.Contains(t, fieldErrors(t, r), "items[0].toppings[0].qty")
	r, _ = cust.placeOrder(f.Token, orderBody(milkLine(1, topping(pearl, 6), topping(pearl, 5))))
	assert.Equal(t, "Mỗi topping tối đa 10 phần cho một món", fieldErrors(t, r)["items[0].toppings[0].qty"])
	assert.Equal(t, before, countOrders(t, h), "request bị từ chối không tạo đơn")

	r, _ = cust.placeOrder(f.Token, orderBody(milkLine(1, topping(pearl, 10))))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
}

// Ưu đãi chỉ tính trên giá món: báo giá, đặt đơn và đơn lưu lại đều thu đủ tiền topping.
func TestCampaignLeavesToppingMoney(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()
	milk := testdb.SeedProduct(t, h.DB, testdb.ProductOpts{Name: "Trà sữa", Sort: 4,
		Variants: []testdb.VariantOpts{{Price: 25000}}})
	testdb.ShowProduct(t, h.DB, f.PartnerID, milk)
	pearl := testdb.SeedTopping(t, h.DB, testdb.ToppingOpts{Name: "Trân châu đen", Price: 7000, Sort: 1})
	aloe := testdb.SeedTopping(t, h.DB, testdb.ToppingOpts{Name: "Nha đam", Price: 5000, Sort: 2})
	testdb.LinkTopping(t, h.DB, milk, pearl)
	testdb.LinkTopping(t, h.DB, milk, aloe)
	cust, _ := h.customer()

	free := createCampaign(t, s, f, "item_discount", map[string]any{
		"group": map[string]any{"all": true}, "adjustment": map[string]any{"type": "free"},
	}, nil)
	minBody := campaignBody("order_discount", amount5k, f.PartnerID)
	minBody["conditions"] = []any{map[string]any{"kind": "min_subtotal", "amount": 60000}}
	r := s.post("/api/seller/campaigns", minBody)
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var min campaignView
	r.JSON(t, &min)

	// 2 Trà sữa 25.000đ, mỗi ly 19.000đ topping: tiền món 50.000đ, tiền topping 38.000đ.
	cartLine := withToppings(map[string]any{"product_id": milk, "qty": 2}, topping(pearl, 2), topping(aloe, 1))
	r = cust.post("/api/t/"+f.Token+"/quote", map[string]any{"items": []any{cartLine}})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	var q quoteView
	r.JSON(t, &q)
	assert.Equal(t, int64(88000), q.Subtotal, "tạm tính gồm cả topping")
	require.Len(t, q.Offers, 2)
	byID := map[string]int{}
	for i, o := range q.Offers {
		byID[o.ID] = i
	}
	of, om := q.Offers[byID[free]], q.Offers[byID[min.ID]]
	require.True(t, of.Eligible, of.Reason)
	assert.Equal(t, int64(40000), of.Discount, "giảm hết tiền món, giữ mức trả tối thiểu; không đụng tới topping")
	assert.Equal(t, q.Subtotal-of.Discount, of.Total)
	assert.GreaterOrEqual(t, of.Total, int64(38000))
	assert.False(t, om.Eligible, "tiền món 50.000đ chưa tới 60.000đ dù cả đơn 88.000đ")
	assert.Equal(t, "Mua thêm 10.000đ để dùng ưu đãi", om.Hint)
	assert.Equal(t, q.Subtotal, om.Total)

	r = campaignOrder(cust, f, uuid.NewString(), free, of.Total, cartLine)
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var o discountedView
	r.JSON(t, &o)
	assert.Equal(t, int64(88000), o.Subtotal)
	assert.Equal(t, int64(40000), o.DiscountTotal)
	assert.Equal(t, int64(48000), o.Total)
	require.Len(t, o.Items, 1)
	assert.Equal(t, int64(40000), o.Items[0].Discount)

	r = campaignOrder(cust, f, uuid.NewString(), min.ID, 83000, cartLine)
	reason, hint := unavailable(t, r)
	assert.Equal(t, "not_eligible", reason)
	assert.Equal(t, "Mua thêm 10.000đ để dùng ưu đãi", hint)
}
