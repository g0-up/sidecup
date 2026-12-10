//go:build integration

package app_test

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"sidecup/api/internal/platform/db/testdb"
	"sidecup/api/internal/platform/realtime"
)

type menuItem struct {
	ProductID string `json:"product_id"`
	ColdPrice *int64 `json:"cold_price"`
	HotPrice  *int64 `json:"hot_price"`
	Price     *int64 `json:"price"`
}

type menuDetail struct {
	ID       string     `json:"id"`
	Name     string     `json:"name"`
	Items    []menuItem `json:"items"`
	Partners []struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	} `json:"partners"`
}

func price(v int64) *int64 { return &v }

// item là một món trong menu chỉ với giá riêng của loại lạnh.
func item(id uuid.UUID, cold *int64) map[string]any { return itemBoth(id, cold, nil) }

func itemBoth(id uuid.UUID, cold, hot *int64) map[string]any {
	return map[string]any{"product_id": id, "cold_price": cold, "hot_price": hot}
}

func (c *client) put(path string, body any) resp { return c.do(http.MethodPut, path, body, nil) }

func fieldErr(t *testing.T, r resp) map[string]string {
	t.Helper()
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

func TestMenusCRUD(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()

	r := s.post("/api/seller/menus", map[string]any{
		"name":  "  Menu trưa  ",
		"items": []any{item(f.Tea, price(20000)), item(f.Water, nil), item(f.Tea, price(18000))},
	})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var d menuDetail
	r.JSON(t, &d)
	assert.Equal(t, "Menu trưa", d.Name)
	assert.Equal(t, []menuItem{{f.Tea.String(), price(18000), nil, nil}, {f.Water.String(), nil, nil, nil}}, d.Items, "món trùng giữ dòng sau cùng")
	assert.Empty(t, d.Partners)

	r = s.get("/api/seller/menus/" + d.ID)
	require.Equal(t, http.StatusOK, r.Code)
	var got menuDetail
	r.JSON(t, &got)
	assert.Equal(t, d.Items, got.Items)

	r = s.get("/api/seller/menus")
	require.Equal(t, http.StatusOK, r.Code)
	var list struct {
		Menus []struct {
			ID           string `json:"id"`
			Name         string `json:"name"`
			ItemCount    int    `json:"item_count"`
			PartnerCount int    `json:"partner_count"`
		} `json:"menus"`
	}
	r.JSON(t, &list)
	require.Len(t, list.Menus, 2)
	counts := map[string][2]int{}
	for _, m := range list.Menus {
		counts[m.ID] = [2]int{m.ItemCount, m.PartnerCount}
	}
	assert.Equal(t, [2]int{2, 0}, counts[d.ID])
	assert.Equal(t, [2]int{2, 1}, counts[f.MenuID.String()])

	// Đổi tên trùng (khác hoa thường) với menu của quán.
	var fixtureName string
	require.NoError(t, h.DB.Raw("SELECT name FROM menus WHERE id = ?", f.MenuID).Row().Scan(&fixtureName))
	r = s.put("/api/seller/menus/"+d.ID, map[string]any{"name": " " + strings.ToUpper(fixtureName), "items": []any{}})
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Equal(t, "Đã có menu tên này", fieldErr(t, r)["name"])

	r = s.put("/api/seller/menus/"+d.ID, map[string]any{"name": "   ", "items": []any{}})
	assert.Equal(t, "Không được để trống", fieldErr(t, r)["name"])

	r = s.put("/api/seller/menus/"+d.ID, map[string]any{"name": "Menu trưa", "items": []any{item(uuid.New(), nil)}})
	assert.Equal(t, "Có món không tồn tại", fieldErr(t, r)["items"])

	r = s.put("/api/seller/menus/"+d.ID, map[string]any{"name": "Menu trưa", "items": []any{item(f.Tea, price(-1))}})
	assert.Equal(t, "Giá phải từ 0 đến 10.000.000", fieldErr(t, r)["items"])
	r = s.put("/api/seller/menus/"+d.ID, map[string]any{"name": "Menu trưa", "items": []any{item(f.Tea, price(10_000_001))}})
	assert.Equal(t, "Giá phải từ 0 đến 10.000.000", fieldErr(t, r)["items"])
	r = s.put("/api/seller/menus/"+d.ID, map[string]any{"name": "Menu trưa", "items": []any{itemBoth(f.Tea, nil, price(-5))}})
	assert.Equal(t, "Giá phải từ 0 đến 10.000.000", fieldErr(t, r)["items"])

	r = s.get("/api/seller/menus/" + d.ID)
	r.JSON(t, &got)
	assert.Equal(t, d.Items, got.Items, "lỗi thì không đổi món")

	r = s.put("/api/seller/menus/"+d.ID, map[string]any{"name": "Menu Trưa mới", "items": []any{item(f.OffMenu, price(0))}})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &got)
	assert.Equal(t, "Menu Trưa mới", got.Name)
	assert.Equal(t, []menuItem{{f.OffMenu.String(), price(0), nil, nil}}, got.Items)

	r = s.do(http.MethodDelete, "/api/seller/menus/"+f.MenuID.String(), nil, nil)
	assert.Equal(t, http.StatusConflict, r.Code)
	assert.Equal(t, "MENU_IN_USE", r.ErrCode(t))

	assert.Equal(t, http.StatusNoContent, s.do(http.MethodDelete, "/api/seller/menus/"+d.ID, nil, nil).Code)
	var items int64
	h.DB.Table("menu_items").Where("menu_id = ?", d.ID).Count(&items)
	assert.Zero(t, items, "xoá menu xoá luôn món của menu")

	for _, path := range []string{"/api/seller/menus/" + d.ID, "/api/seller/menus/not-a-uuid"} {
		r = s.get(path)
		assert.Equal(t, http.StatusNotFound, r.Code, path)
		assert.Equal(t, "MENU_NOT_FOUND", r.ErrCode(t), path)
	}
	assert.Equal(t, http.StatusNotFound, s.do(http.MethodDelete, "/api/seller/menus/"+d.ID, nil, nil).Code)
	assert.Equal(t, http.StatusNotFound, s.put("/api/seller/menus/"+d.ID, map[string]any{"name": "x"}).Code)

	assert.Equal(t, http.StatusUnauthorized, h.client(nil).get("/api/seller/menus").Code)
}

func TestMenuDuplicate(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()
	testdb.SetMenuPrice(t, h.DB, f.MenuID, f.Tea, "cold", 20000)

	r := s.post("/api/seller/menus/"+f.MenuID.String()+"/duplicate", map[string]any{"name": "Menu tối"})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var cp menuDetail
	r.JSON(t, &cp)
	assert.Equal(t, "Menu tối", cp.Name)
	assert.Equal(t, []menuItem{{f.Tea.String(), price(20000), nil, nil}, {f.Water.String(), nil, nil, nil}}, cp.Items)
	assert.Empty(t, cp.Partners, "bản sao không mang theo quán")

	r = s.put("/api/seller/menus/"+cp.ID, map[string]any{"name": "Menu tối", "items": []any{item(f.OffMenu, nil)}})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	var src menuDetail
	s.get("/api/seller/menus/"+f.MenuID.String()).JSON(t, &src)
	assert.Equal(t, []menuItem{{f.Tea.String(), price(20000), nil, nil}, {f.Water.String(), nil, nil, nil}}, src.Items, "sửa bản sao không đụng menu gốc")
	require.Len(t, src.Partners, 1)
	assert.Equal(t, f.PartnerID.String(), src.Partners[0].ID)

	var before int64
	h.DB.Table("menus").Count(&before)
	r = s.post("/api/seller/menus/"+f.MenuID.String()+"/duplicate", map[string]any{"name": "MENU TỐI"})
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Equal(t, "Đã có menu tên này", fieldErr(t, r)["name"])
	r = s.post("/api/seller/menus/"+f.MenuID.String()+"/duplicate", map[string]any{"name": "  "})
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	var after int64
	h.DB.Table("menus").Count(&after)
	assert.Equal(t, before, after, "lỗi thì không tạo menu")

	empty := testdb.SeedMenu(t, h.DB, "Menu rỗng")
	r = s.post("/api/seller/menus/"+empty.String()+"/duplicate", map[string]any{"name": "Menu rỗng (bản sao)"})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	r.JSON(t, &cp)
	assert.Empty(t, cp.Items)

	r = s.post("/api/seller/menus/"+uuid.NewString()+"/duplicate", map[string]any{"name": "Menu ma"})
	assert.Equal(t, http.StatusNotFound, r.Code)
	assert.Equal(t, "MENU_NOT_FOUND", r.ErrCode(t))
}

func TestPartnerMenuSwitchAndMenuSavePushToCustomer(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()
	other := testdb.SeedMenu(t, h.DB, "Menu bia")
	testdb.SetMenuPrice(t, h.DB, other, f.OffMenu, "cold", 25000)

	_, cid := h.customer()
	menuWS := h.client(nil).ws("/ws/customer?client_id=" + cid + "&token=" + f.Token)
	h.waitSubscribed(realtime.TopicMenu(f.Token), 1)

	body := map[string]any{
		"name": "Quán test", "commission_rate": 0.15, "payout_period": "week", "menu_id": other,
		"open_hours": []map[string]any{{"days": []int{1, 2, 3, 4, 5, 6, 7}, "from": "00:00", "to": "23:59"}},
	}
	r := s.put("/api/seller/partners/"+f.PartnerID.String(), body)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))

	m := next(t, menuWS, realtime.TypeMenuUpdated)
	var mu struct {
		Products []struct {
			ID       string        `json:"id"`
			Variants []variantView `json:"variants"`
		} `json:"products"`
	}
	require.NoError(t, json.Unmarshal(m.Data, &mu))
	require.Len(t, mu.Products, 1, "đổi menu cho quán thì trang khách đổi ngay")
	assert.Equal(t, f.OffMenu.String(), mu.Products[0].ID)
	assert.Equal(t, int64(25000), mu.Products[0].Variants[0].Price)

	cust, _ := h.customer()
	var page struct {
		Products []struct {
			ID string `json:"id"`
		} `json:"products"`
	}
	cust.get("/api/t/"+f.Token).JSON(t, &page)
	require.Len(t, page.Products, 1)
	assert.Equal(t, f.OffMenu.String(), page.Products[0].ID)

	r = s.put("/api/seller/menus/"+other.String(), map[string]any{"name": "Menu bia", "items": []any{item(f.OffMenu, nil), item(f.Water, nil)}})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	m = next(t, menuWS, realtime.TypeMenuUpdated)
	require.NoError(t, json.Unmarshal(m.Data, &mu))
	assert.Len(t, mu.Products, 2, "lưu menu thì trang khách đổi ngay")
}

func TestProductMenuIDs(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()
	other := testdb.SeedMenu(t, h.DB, "Menu khác")

	r := s.post("/api/seller/products", map[string]any{"name": "Cà phê", "menu_ids": []any{f.MenuID, other, other}})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var p struct {
		ID      string   `json:"id"`
		MenuIDs []string `json:"menu_ids"`
	}
	r.JSON(t, &p)
	assert.ElementsMatch(t, []string{f.MenuID.String(), other.String()}, p.MenuIDs)

	r = s.post("/api/seller/products", map[string]any{"name": "Trà sữa"})
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	assert.Contains(t, string(r.Body), `"menu_ids":[]`, "món mới không tự vào menu nào")

	r = s.post("/api/seller/products", map[string]any{"name": "Nước cam", "menu_ids": []string{uuid.NewString()}})
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Equal(t, "Có menu không tồn tại", fieldErr(t, r)["menu_ids"])
	var n int64
	h.DB.Table("products").Where("name = ?", "Nước cam").Count(&n)
	assert.Zero(t, n, "lỗi menu thì không tạo món")

	pid := uuid.MustParse(p.ID)
	testdb.SetMenuPrice(t, h.DB, f.MenuID, pid, "cold", 22000)
	r = s.put("/api/seller/products/"+p.ID, map[string]any{"name": "Cà phê đen"})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &p)
	assert.ElementsMatch(t, []string{f.MenuID.String(), other.String()}, p.MenuIDs, "không gửi menu_ids thì giữ nguyên")

	updatedAt := func(id uuid.UUID) (at time.Time) {
		require.NoError(t, h.DB.Raw("SELECT updated_at FROM menus WHERE id = ?", id).Row().Scan(&at))
		return at
	}
	keptBefore, otherBefore := updatedAt(f.MenuID), updatedAt(other)
	r = s.put("/api/seller/products/"+p.ID, map[string]any{"name": "Cà phê đen", "menu_ids": []any{f.MenuID}})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &p)
	assert.Equal(t, []string{f.MenuID.String()}, p.MenuIDs)
	assert.True(t, updatedAt(other).After(otherBefore), "menu bị bỏ món đổi updated_at để trang sửa menu đang mở dựng lại")
	assert.True(t, keptBefore.Equal(updatedAt(f.MenuID)), "menu không đổi món giữ nguyên updated_at")
	var kept *int64
	require.NoError(t, h.DB.Raw("SELECT cold_price FROM menu_items WHERE menu_id = ? AND product_id = ?", f.MenuID, pid).Row().Scan(&kept))
	assert.Equal(t, price(22000), kept, "menu giữ lại giữ giá riêng")

	r = s.get("/api/seller/products")
	require.Equal(t, http.StatusOK, r.Code)
	var list struct {
		Products []struct {
			ID      string   `json:"id"`
			MenuIDs []string `json:"menu_ids"`
		} `json:"products"`
	}
	r.JSON(t, &list)
	byID := map[string][]string{}
	for _, it := range list.Products {
		byID[it.ID] = it.MenuIDs
	}
	assert.Equal(t, []string{f.MenuID.String()}, byID[p.ID])
	assert.Equal(t, []string{}, byID[f.OffMenu.String()])

	r = s.put("/api/seller/products/"+p.ID, map[string]any{"name": "Cà phê đen", "menu_ids": []any{}})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &p)
	assert.Empty(t, p.MenuIDs)

	r = s.do(http.MethodPatch, "/api/seller/products/"+f.Tea.String()+"/variants/cold/availability", map[string]bool{"available": false}, nil)
	require.Equal(t, http.StatusOK, r.Code)
	assert.Contains(t, string(r.Body), f.MenuID.String(), "view sau khi đổi hết món vẫn có menu_ids")
}

func TestCustomerPaysMenuPrice(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()
	cust, _ := h.customer()
	testdb.SetMenuPrice(t, h.DB, f.MenuID, f.Tea, "cold", 20000)

	teaPrice := func() int64 {
		t.Helper()
		var page struct {
			Products []struct {
				ID       string        `json:"id"`
				Variants []variantView `json:"variants"`
			} `json:"products"`
		}
		cust.get("/api/t/"+f.Token).JSON(t, &page)
		for _, p := range page.Products {
			if p.ID == f.Tea.String() {
				return p.Variants[0].Price
			}
		}
		t.Fatal("không thấy Trà đá trên trang khách")
		return 0
	}
	assert.Equal(t, int64(20000), teaPrice())

	r, id := cust.placeOrder(f.Token, orderBody(line(f.Tea, 2), line(f.Water, 1)))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var o struct {
		Total int64 `json:"total"`
		Items []struct {
			ProductID string `json:"product_id"`
			UnitPrice int64  `json:"unit_price"`
		} `json:"items"`
	}
	r.JSON(t, &o)
	assert.Equal(t, int64(50000), o.Total)
	for _, it := range o.Items {
		if it.ProductID == f.Tea.String() {
			assert.Equal(t, int64(20000), it.UnitPrice)
		}
	}
	var stored int64
	require.NoError(t, h.DB.Raw(`SELECT (it->>'unit_price')::bigint FROM orders, jsonb_array_elements(items) it
		WHERE id = ? AND it->>'product_id' = ?`, id, f.Tea.String()).Row().Scan(&stored))
	assert.Equal(t, int64(20000), stored)

	r = s.put("/api/seller/products/"+f.Tea.String()+"/variants/cold", map[string]any{"volume_ml": 500, "price": 16000, "has_ice": true})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	assert.Equal(t, int64(20000), teaPrice(), "đổi giá gốc không đè giá riêng của menu")

	r = s.put("/api/seller/menus/"+f.MenuID.String(), map[string]any{"name": "Menu chính", "items": []any{item(f.Tea, nil), item(f.Water, nil)}})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	assert.Equal(t, int64(16000), teaPrice(), "bỏ giá riêng thì dùng giá gốc")
}
